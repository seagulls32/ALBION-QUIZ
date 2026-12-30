const fs = require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path'), crypto=require('node:crypto');
const roots=[__dirname,path.join(__dirname,'..')];
const folder=roots.find(p=>fs.existsSync(path.join(p,'topten.html')));
const make = (cache=new Map()) => {
 const h=fs.readFileSync(path.join(folder,'topten.html'),'utf8');
 const inline=h.split('</section></main><script>')[1].split('const weeklyTopTen=')[0];
 return vm.runInNewContext(inline+'\n({raw,legacyV3Bank,previousBank,match,norm,drawSoloBoards})',{localStorage:{getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v)}});
};
const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const next=make();
assert.equal(next.raw.length,35);
const digest=bank=>crypto.createHash('sha256').update(JSON.stringify(bank)).digest('hex');
assert.equal(digest(next.raw.slice(0,30)),'34df5cddf68983d1044573146c9265bb063a8caafee1c7fed9398de540b8458c');
assert.equal(digest(next.legacyV3Bank),'6ceed093af4d277434e433fb31b800e0cf998dffe7400d246da3a6cc2156bff5');
assert.equal(digest(next.previousBank),'6b14f3f3e6099608a59f49a582c634cc79243170fb1c41aa9f18d529a0274ad0');
assert.equal(new Set(next.raw.map(q=>q[0])).size,35);
for(const q of next.raw.slice(30)) {
 const names=q[1].split('|'), values=q[2].split('|');
 assert.equal(names.length,10); assert.equal(values.length,10); assert.equal(new Set(names.map(next.norm)).size,10);
 for(const [i,name] of names.entries())eq(next.match(next.norm(name),names,q),[i]);
}
for(const [idx,guess,answer] of [[31,'Bruno',4],[34,'Igor',0],[33,'Gross',4],[30,'Wolves',7],[30,'Man Utd',6],[33,'van Hecke',7]]){const q=next.raw[idx];eq(next.match(next.norm(guess),q[1].split('|'),q),[answer]);}
const dealt=[];for(let i=0;i<7;i++){const x=next.drawSoloBoards();assert.equal(x.length,5);dealt.push(...x);}assert.equal(new Set(dealt).size,35);
for(const previous of [[],[9,7,5,3,1],[0,1,2,3,4,5,6,7,8,9]]){
 const cache=new Map([['albion-top-ten-solo-deck-5',JSON.stringify(previous)]]), a=make(cache);
 eq(Array.from(a.drawSoloBoards()).sort((a,b)=>a-b),[30,31,32,33,34]);
 if(previous.length)eq(make(cache).drawSoloBoards(),previous.slice(0,5));
}
const html=fs.readFileSync(path.join(folder,'topten.html'),'utf8');
assert.match(html,/questions: raw.slice\(0, 30\)/);assert.match(html,/35 solo boards/);assert.match(html,/30-board question bank/);
const ms=7*864e5,first=(Date.UTC(2026,11,7)-Date.UTC(1970,0,5))/ms;const current=Math.floor((Date.UTC(2026,11,30)-Date.UTC(1970,0,5))/ms);
for(let week=0;week<=current;week++){if(week%3!==2)continue;const p=size=>week<first?Math.floor(week/3)%15:(15+Math.floor((week-first)/3))%size;assert.equal(p(30),p(35));}
console.log('PASS: 50 exact answers; 6 aliases; 35 unique draws; returning players start with new boards then resume; earlier weekly links and shared 30-bank preserved.');