const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const base = 'https://xi-test.invalid/ALBION-QUIZ/';
const assets = path.resolve(__dirname, '..');
const state = new Map(), pages = [];
const read = p => {
 if (state.has(p)) return structuredClone(state.get(p));
 const v = [...state.keys()].filter(k=>p.startsWith(k+'/')).sort((a,b)=>b.length-a.length)[0];
 return structuredClone(v ? p.slice(v.length+1).split('/').reduce((o,k)=>o?.[k], state.get(v)) ?? null : null);
};
const write = (p,v) => {
 const root = p.split('/').slice(0,2).join('/');
 if (p===root) state.set(root,v);
 else {
  let obj=state.get(root); const ks=p.slice(root.length+1).split('/');
  for(const k of ks.slice(0,-1)) obj=obj[k] ||= {};
  obj[ks.at(-1)]=v;
 }
 const current=read(root);
 return Promise.all(pages.map(page=>page.evaluate(([root,current])=>window.updateFake?.(root,current),[root,current]).catch(()=>{})));
};
const sdk = {
 'firebase-app.js': 'export const initializeApp = config => config;',
 'firebase-auth.js': `export const getAuth=()=>({authStateReady:()=>Promise.resolve()}); export const signInAnonymously=async () => ({user:{uid:await window.fakeUid()}});`,
 'firebase-database.js': `const ls=new Map();const snap=v=>({val:()=>v});export const getDatabase=()=>({}),ref=(_,p)=>p;
 window.updateFake=(path,value)=>{for(const cb of ls.get(path)||[])cb(snap(value));};
 export const get=async p=>snap(await window.fakeGet(p));export const set=(p,v)=>window.fakeWrite(p,v);
 export const runTransaction=async (p,change)=>{const prev=await window.fakeGet(p);const next=change(prev);const result=next===undefined?{committed:false,value:prev}:await window.fakeCAS(p,prev,next); return {committed:result.committed,snapshot:snap(result.value)}};
 export const serverTimestamp=()=>Date.now();
 export const onValue=(p,cb)=>{const cs=ls.get(p)||new Set();ls.set(p,cs);cs.add(cb);(p==='.info/serverTimeOffset'?Promise.resolve(0):p==='.info/connected'?Promise.resolve(true):window.fakeGet(p)).then(v=>{if(cs.has(cb))cb(snap(v));});return()=>cs.delete(cb);};`
};
(async ()=>{
 const browser=await chromium.launch({executablePath: process.env.CHROMIUM, args:['--no-sandbox']});
 try{
 for (const [device,uid] of [['Pixel 7','host'],['iPhone 13','guest']]) {
  const page=await(await browser.newContext(devices[device])).newPage();
  pages.push(page);
  page.on('pageerror', e=>console.error(e));
  page.on('dialog',d=>d.accept());
  await page.exposeFunction('fakeUid',()=>uid);
  await page.exposeFunction('fakeGet',read);
  await page.exposeFunction('fakeWrite',write);
  await page.exposeFunction('fakeCAS',async(p,prev,next)=>{
   if(JSON.stringify(read(p))!==JSON.stringify(prev))return {committed:false,value:read(p)};
   await write(p,next);return {committed:true,value:read(p)};
  });
  await page.route('https://www.gstatic.com/**',r=>r.fulfill({contentType:'text/javascript',body:sdk[new URL(r.request().url()).pathname.split('/').pop()]||'',headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.route(base+'**',async r=>{
   const name=path.basename(new URL(r.request().url()).pathname);
   const mime=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript';
   await r.fulfill({contentType:mime,body:await fs.readFile(path.join(assets,name))});
  });
 }
 const [host,guest]=pages;
 await host.goto(base+'starting-xi-together.html?v=5');
 const toggle=host.getByRole('button',{name:'Sound: Off'});
 await toggle.click();
 assert.equal(await host.getByRole('button',{name:'Sound: On'}).getAttribute('aria-pressed'),'true');
 await host.getByRole('button',{name:'Sound: On'}).click();
 await host.locator('#match').selectOption({label:'2023-10-26 · Ajax'});
 await host.locator('#create').click();
 await host.locator('#room-title').waitFor();
 const code=(await host.locator('#room-title').innerText()).split(' ')[1]; assert.match(code,/^[A-HJ-NP-Z2-9]{10}$/);
 await host.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t;}}}));
 await host.locator('#copy').click();
 const invite=await host.evaluate(()=>window.copied);
 assert.equal(invite,base+'starting-xi-together.html?v=5&room='+code);
 await guest.goto(invite); assert.equal(await guest.locator('#code').inputValue(),code);
 await guest.locator('#join').click(); await host.getByText('1 player has joined.').waitFor();
 await guest.getByText('Waiting for the host to start',{exact:true}).waitFor(); assert.equal(await guest.locator('#start').isVisible(),false);
 // Host refreshes while waiting, keeps control and same room.
 await host.reload(); await host.getByRole('heading',{name:'Room '+code}).waitFor();
 await host.locator('#start').click(); await guest.locator('#guess').waitFor();
 for(const [page,value] of [[host,'Pascal Grob'],[guest,'Jan Paul van Hecke']]) {
  await page.locator('#guess').fill(value);
  await page.locator('#submit').click();
 }
 await Promise.all(pages.map(p=>p.getByText('Team score: 2/11',{exact:true}).waitFor()));
 await guest.locator('#guess').fill('Pascal Gross'); await guest.locator('#submit').click();
 await guest.getByText('Already on the pitch.',{exact:true}).waitFor();
 await guest.reload(); await guest.getByText('Team score: 2/11',{exact:true}).waitFor();
 assert.equal(await guest.locator('#end').isVisible(),false);
 await host.locator('#end').click();
 await Promise.all(pages.map(p=>p.getByText('Final team score: 2/11',{exact:true}).waitFor()));
 assert.equal(await guest.locator('#guess-form').isVisible(),false);
 assert.equal(await guest.locator('.position').count(),11);
 assert.equal(await guest.locator('.position').filter({hasText:'Adingra'}).count(),1);
 await guest.locator('#leave').click();
 assert.equal(new URL(guest.url()).searchParams.has('room'),false);
 await guest.reload(); await guest.locator('#entry').waitFor(); assert.equal(await guest.locator('#room').isVisible(),false);
 await guest.locator('#code').fill(code.toLowerCase());await guest.locator('#join').click();
 await guest.getByText('Final team score: 2/11',{exact:true}).waitFor();

 // New match: simultaneous guesses for one slot commit once; time expires on both.
 await host.locator('#leave').click();
 await guest.locator('#leave').click();
 await host.locator('#match').selectOption({label:'2023-10-26 · Ajax'});
 await host.locator('#create').click();
 await host.locator('#room-title').waitFor();
 const code2=(await host.locator('#room-title').innerText()).split(' ')[1];
 await guest.locator('#code').fill(code2);
 await guest.locator('#join').click();
 await host.getByText('1 player has joined.').waitFor();
 await host.locator('#start').click();
 await guest.locator('#guess').waitFor();
 await Promise.all(pages.map(async p => { await p.locator('#guess').fill('Pascal Gross'); await p.locator('#submit').click(); }));
 await Promise.all(pages.map(p=>p.getByText('Team score: 1/11',{exact:true}).waitFor()));
 await Promise.all(pages.map(p=>p.evaluate(()=>window.updateFake('.info/serverTimeOffset',181000))));
 await Promise.all(pages.map(p=>p.getByText('Final team score: 1/11',{exact:true}).waitFor()));
 for(const p of pages)assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS: copied invite, 10-character manual code, independent host/guest phone viewports, shared guesses and tally, duplicate suppression, host and guest reload, host-only end, final reveal, explicit leave, rejoin, simultaneous duplicate, shared timeout, sound toggle and mobile overflow (stubbed Firebase).');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
