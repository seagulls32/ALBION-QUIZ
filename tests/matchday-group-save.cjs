// Regression tests: no network or Firebase access. Run: node tests/matchday-group-save.cjs
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const source = readFileSync(join(__dirname,'../matchday-votes.js'),'utf8');
(async()=>{
const assert=(b,m)=>{if(!b)throw Error(m)};
const tests=[];
const rows = [{id:'future',home:'Spurs',away:'Albion',competition:'Premier League',kickoff:'2099-12-29T19:30:00Z',source:'https://example.org'}, {id:'past',home:'Fulham',away:'Albion',competition:'Premier League',kickoff:'2026-12-01T15:00:00Z',source:'https://example.org',result:[0,4],firstAlbionScorer:'Jack Hinshelwood',firstAlbionScorerAliases:['Hinshelwood'],starters:['Jack Hinshelwood'],substitutes:[]}];
const prefix='albion-matchday-v1:';
let storage={};
const dom=()=>{
 class Element {
   constructor(id){this.id=id;this._text='';this.hidden=false;this.disabled=false;this.value='';this.children=[];this.listeners={};this.elements=[]}
   set textContent(v){this._text=v}get textContent(){return this._text}
   replaceChildren(...els){this.children=els}
   add(el){this.children.push(el)}
   append(...els){this.children.push(...els)}
   select(){}
   addEventListener(name,f){this.listeners[name]=f}
 }
 const els=new Map;
 const document={getElementById(id){if(!els.has(id))els.set(id,new Element(id));return els.get(id)},createElement:()=>new Element('new'),addEventListener(){}};
 const form=document.getElementById('prediction');
 const control=()=>({value:'',get valueAsNumber(){return this.value===''?NaN:Number(this.value)},disabled:false});
 form.elements=Object.assign([control(),control(),control()],{});
 [form.elements.home,form.elements.away,form.elements.scorer]=form.elements;
 return {document,els,form,Option:class { constructor(text,value){Object.assign(this,{text,value})} }};
}
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
const app=async({identity='G:U',readMode='deny',server={},saveMode='ok',fixture='future'}={})=>{
 const {document,form,Option}=dom();let groupId=identity,callback,saveCalls=0,readCalls=0,waiters=[];
 const location={href:'https://example.org/matchday?fixture='+fixture};
 const localStorage={getItem:key=>storage[key]||null,setItem:(key,value)=>{storage[key]=value}};
 const group={watchFixture(){},active:()=>!!groupId,predictionIdentity:()=>groupId,
  readOwnPrediction:async(item)=>{readCalls++;if(readMode==='deny')throw Error('permission_denied');return {group:groupId,pick:server[groupId+item.id]||null}},
  savePrediction:async(item,pick,scorer)=>{saveCalls++;const key=groupId;if(saveMode==='reject')throw Error('permission_denied');if(saveMode==='defer')await new Promise((resolve,reject)=>waiters.push({resolve,reject}));server[key+item.id]={home:pick[0],away:pick[1],scorer};return key}
 };
 const code=source.replace("import('./matchday-shared.js?v=6')","Promise.resolve({ matchdayGroup })");
 const URL=class {constructor(href){this.searchParams={get:key=>key==='fixture'?href.split('fixture=')[1]:null,set(){}}}};
 const run=new Function('URL','document','localStorage','location','history','fetch','Option','navigator','setTimeout','clearTimeout','matchdayGroup',code);
 run(URL,document,localStorage,location,{replaceState(){}},async()=>({ok:true,json:async()=>rows}),Option,{},()=>0,()=>{},opts=>{callback=opts.onGroupChanged;return group});
 await flush();
 const status=()=>document.getElementById('prediction-status').textContent;
 const submit=(home,away,scorer)=>{form.elements.home.value=String(home);form.elements.away.value=String(away);form.elements.scorer.value=scorer;return form.listeners.submit({preventDefault(){}})};
 const change=async(id)=>{const f=document.getElementById('fixture');f.value=id;f.listeners.change();await flush()};
 return {status,submit,change,server,saveCalls:()=>saveCalls,readCalls:()=>readCalls,waiters,form,setMode:m=>saveMode=m,setGroup:async(id)=>{groupId=id;callback();await flush()}};
};
const rec=()=>JSON.parse(storage[prefix+'future']||'{}').predictionReceipt;
// Successful acknowledgement persists across fresh JS instance.
let A=await app();await A.submit(0,3,'Jack Hinshelwood');assert(A.status().includes('Saved to your group'),'successful status');assert(rec().group==='G:U','receipt');let B=await app();assert(B.status().includes('Saved to your group'),'reload receipt');tests.push('success and reload');
// A changed rejected pick loses prior receipt and stays local after reopening; can retry.
A.setMode('reject');await A.submit(0,2,'Other');assert(!A.status().includes('Saved to your group')&&A.status().includes('Group save not confirmed'),'failed save status');assert(!rec(),'cleared stale receipt');B=await app();assert(B.status().includes('Tap Save prediction again'),'retry after reload');await B.submit(0,2,'Other');assert(B.status().includes('Saved to your group'),'retry success');tests.push('failure, reload, retry');
await B.setGroup('H:U');assert(!B.status().includes('Saved to your group'),'wrong group not confirmed');await B.setGroup('G:U');assert(B.status().includes('Saved to your group'),'switch back');await B.setGroup('G:OTHER');assert(!B.status().includes('Saved to your group'),'wrong member not confirmed');tests.push('group and member isolation');
// Legacy local save matching a readable group record is recognized; mismatching one isn't.
storage={[prefix+'future']:JSON.stringify({pick:[0,3],scorer:'Jack Hinshelwood'})};A=await app({readMode:'ok',server:{'G:Ufuture':{home:0,away:3,scorer:'Jack Hinshelwood'}}});assert(A.status().includes('Saved to your group'),'legacy recovered');A=await app({readMode:'ok',server:{'G:Ufuture':{home:0,away:4,scorer:'Jack Hinshelwood'}}});assert(!A.status().includes('Saved to your group')&&!rec(),'stale server mismatch');tests.push('legacy current record and stale remote mismatch');
// Solo local pick can be moved to group pre-kickoff only by explicit user action.
storage={};A=await app({identity:''});await A.submit(1,2,'Jack');assert(A.status().includes('Saved on this device')&&A.saveCalls()===0,'solo local only');await A.setGroup('G:U');assert(A.status().includes('Tap Save prediction again'),'join retry prompt');await A.submit(1,2,'Jack');assert(A.status().includes('Saved to your group'),'explicit group retry');tests.push('solo join retry');
// Async completion on another fixture persists for original fixture, no status leak.
storage={};A=await app({saveMode:'defer'});const pending=A.submit(0,2,'Jack');await flush();await A.change('past');assert(A.status().includes('Predictions closed'),'closed status');A.waiters[0].resolve();await pending;assert(rec().group==='G:U'&&!A.status().includes('Saved to your group'),'ack correct fixture');await A.change('future');assert(A.status().includes('Saved to your group'),'return to acknowledged fixture');tests.push('async switch fixture');
// Race: old acknowledgement must not certify a newer failed pick.
storage={};A=await app({saveMode:'defer'});const newerOld=A.submit(0,1,'A');await flush();const newPick=A.submit(0,2,'B');await flush();A.waiters[0].resolve();await newerOld;A.waiters[1].reject(Error('permission_denied'));await newPick;assert(!rec()&&!A.status().includes('Saved to your group'),'old ack cannot certify new pick');tests.push('out-of-order response protection');
// Closed fixture local points remain, but cannot send a late prediction.
storage={[prefix+'past']:JSON.stringify({pick:[0,3],scorer:'Hinshelwood'})};A=await app({fixture:'past'});assert(A.status().includes('4 points')&&A.status().includes('Group save not confirmed'),'local points + unconfirmed');await A.submit(0,4,'Hinshelwood');assert(A.saveCalls()===0,'no late submission');tests.push('deadline and local points');
console.log(tests.join('\n'));
})().catch(error=>{ console.error(error); process.exitCode=1; });
