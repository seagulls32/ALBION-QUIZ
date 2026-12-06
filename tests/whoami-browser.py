"""Mobile Who Am I? integration smoke tests. Run with a local static server.
Usage: ALBION_TEST_URL=http://127.0.0.1:8765 python tests/whoami-browser.py
Firebase modules are stubbed; no request touches the production database.
"""
import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

repo = Path(__file__).resolve().parents[1]
url = os.environ.get("ALBION_TEST_URL", "http://127.0.0.1:8765").rstrip("/")
assert url.startswith(('http://localhost:', 'http://127.0.0.1:')), "This test needs a local server"
source = [(repo / f).read_text() for f in ("index.html", "multiplayer.html")]
banks = [json.loads(re.search(r"const people=(\[.*\]);", html).group(1)) for html in source]
assert banks[0] == banks[1]
assert len(banks[0]) == len({row['name'] for row in banks[0]}) == 100
for player in banks[0]:
    assert len(set(player['clues'])) == 5
    assert player['answers']

firebase_app = 'export const initializeApp = () => ({})'
firebase_auth = """export const getAuth=()=>({authStateReady:()=>Promise.resolve()});
export const signInAnonymously=async()=>({user:{uid:window.name}});"""
firebase_db = """
const key = 'albion-mock-db-test';
const readDB=()=>JSON.parse(localStorage.getItem(key)||'{}');
const read=path=>path ? path.split('/').reduce((value,k)=>value?.[k],readDB()) : readDB();
const snapshot=path=>({val:()=>read(path)??null});
const events=new EventTarget();
function write(path,value){
  let db=readDB(),parts=path.split('/'),parent=db;
  for(let i=0;i<parts.length-1;i++) parent=parent[parts[i]]||={};
  parent[parts.at(-1)]=value;
  localStorage.setItem(key,JSON.stringify(db));
  events.dispatchEvent(new Event('write'));
}
export const getDatabase=()=>({});
export const ref=(_,path)=>path;
export const get=async path=>snapshot(path);
export const set=async(path,value)=>write(path,value);
export const update=async(path,value)=>write(path,{...read(path),...value});
export const serverTimestamp=()=>Date.now();
export const runTransaction=async(path,updater)=>{
 const value=updater(read(path)??null);
 if(value===undefined)return {committed:false,snapshot:snapshot(path)};
 write(path,value);
 return {committed:true,snapshot:snapshot(path)};
};
export const onValue=(path,callback)=>{
 const run=()=>callback(snapshot(path));
 const later=()=>queueMicrotask(run);
 events.addEventListener('write',later);
 window.addEventListener('storage',later);
 later();
 return ()=>{events.removeEventListener('write',later);window.removeEventListener('storage',later)};
};
"""
modules = {"firebase-app.js": firebase_app, "firebase-auth.js": firebase_auth, "firebase-database.js": firebase_db}
init = """
Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});
const rng=crypto.getRandomValues.bind(crypto);
let deckSeed=0;
crypto.getRandomValues=array=>{
 // Leave shuffling in production code; make test's selected deck deterministic.
 if(array instanceof Uint32Array&&array.length===1){ array[0]=99-(deckSeed++%99);return array }
 if(array instanceof Uint8Array&&array.length===6){array.fill(5);return array}
 return rng(array)
};
"""

def handle(route):
    address = route.request.url
    if address.startswith(url + '/'):
        return route.continue_()
    module = address.split('/')[-1]
    if address.startswith('https://www.gstatic.com/firebasejs/') and module in modules:
        return route.fulfill(status=200, content_type='application/javascript', body=modules[module],
                             headers={'Access-Control-Allow-Origin': '*'})
    return route.abort()

def use_tab(context, player):
    tab = context.new_page()
    tab.add_init_script(f'window.name={json.dumps(player)};' + init)
    tab.on('dialog', lambda dialog: dialog.accept())
    return tab

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'])
    context = browser.new_context(**p.devices["Pixel 7"], service_workers='block')
    context.route('**/*', handle)
    solo = use_tab(context, 'solo')
    solo.add_init_script("""
        localStorage.setItem('albionWho100_v1', JSON.stringify({
         deck:[...Array(100).keys()],cursor:6,round:[3,0,1,2,4,5],position:0,clue:0,
         solved:false,points:0,results:[],roundNumber:1,finished:false,cycle:1
        }));
    """)
    solo.goto(url + '/index.html#who-am-i')
    expect(solo.locator('#who-game')).to_be_visible()
    solo.locator('#who-guess').fill('Pascal Grob')
    solo.locator('#who-guess').press('Enter')
    expect(solo.locator('#who-title')).to_have_text('Pascal Groß')
    expect(solo.locator('#who-points')).to_have_text('Total: 5 / 30')
    solo.locator('#who-end-game').click()
    expect(solo.locator('#who-title')).to_have_text('Full-time whistle!')
    expect(solo.locator('#who-round')).to_contain_text('ended early')
    solo.locator('#tabxi').click()
    sofa = solo.locator('#match')
    division = solo.locator('#era')
    division.select_option('Premier League')
    gross_match = sofa.locator('option').filter(has_text='2017-09-24').get_attribute('value')
    sofa.select_option(gross_match)
    solo.locator('#guess').fill('PASCAL GROẞ')
    solo.locator('#guess').press('Enter')
    expect(solo.locator('#score')).to_contain_text('1 / 11')
    division.select_option('Withdean')
    murray_match = sofa.locator('option').filter(has_text='2010-04-01').get_attribute('value')
    sofa.select_option(murray_match)
    solo.locator('#guess').fill('Glenn Murray')
    solo.locator('#guess').press('Enter')
    expect(solo.locator('#score')).to_contain_text('1 / 11')
    solo.locator('#end-game').click()
    expect(solo.locator('#msg')).to_have_text('Final score: 1/11')
    host=use_tab(context,'host')
    guest=use_tab(context,'guest')
    host.goto(url+'/multiplayer.html')
    host.locator('#nick').fill('Host')
    host.locator('#create').click()
    expect(host.locator('#roomtitle')).to_contain_text('Room ')
    expect(host.locator('#start')).to_be_disabled()
    host.locator('#copy-invite').click()
    invite=host.evaluate('window.copied')
    assert invite.startswith(url+'/multiplayer.html?room=')
    guest.goto(invite)
    expect(guest.locator('#code')).to_have_value(invite.rpartition('=')[2])
    guest.locator('#nick').fill('Guest')
    guest.locator('#join').click()
    expect(host.locator('#scores')).to_contain_text('Guest')
    expect(host.locator('#start')).to_be_enabled()
    host.locator('#start').click()
    expect(guest.locator('#status')).to_have_text('Footballer 1 of 6')
    host.locator('#guess').fill('Wrong answer')
    host.locator('#guess').press('Enter')
    expect(host.locator('#feedback')).to_have_text('Not quite. Try again.')
    host.locator('#next').click()
    expect(host.locator('#clues li')).to_have_count(2)
    host.locator('#guess').fill('Dunk')
    host.locator('#guess').press('Enter')
    expect(host.locator('#feedback')).to_contain_text('Correct! +4 points.')
    guest.locator('#pass').click()
    expect(guest.locator('#status')).to_have_text('Footballer 2 of 6')
    expect(guest.locator('#scores')).to_contain_text('Host — 4 pts')
    guest.reload()
    guest.locator('#join').click()
    expect(guest.locator('#status')).to_have_text('Footballer 2 of 6')
    for question in range(2,7):
        expect(guest.locator('#status')).to_have_text(f'Footballer {question} of 6')
        host.locator('#pass').click()
        guest.locator('#pass').click()
    expect(guest.locator('#status')).to_have_text('Final results')
    expect(guest.locator('#scores')).to_contain_text('Host — 4 pts')
    host.locator('#start').click()
    expect(guest.locator('#status')).to_have_text('Footballer 1 of 6')
    expect(guest.locator('#scores')).to_contain_text('Host — 0 pts')
    host.locator('#end').click()
    expect(guest.locator('#status')).to_have_text('Final results')
    browser.close()
print('PASS: identical banks; mobile solo alias + end, Starting XI alias + end, mocked mobile host/guest invite/join/rejoin, scoring, full round, replay and early end')
