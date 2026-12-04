/* Albion Top Ten animated reveal. Load after the existing inline game script. */
(() => {
  'use strict';
  const original = window.renderBoard;
  if (typeof original !== 'function') return;
  const states = new WeakMap();
  const active = new Set();
  const style = document.createElement('style');
  style.textContent = '.topten .slot.tt-scan{background:#d89a16!important;color:#071d49!important;box-shadow:0 0 12px #ffcc55}.topten .slot.tt-miss{background:#c62828!important;color:white!important}.topten .slot.tt-win{box-shadow:0 0 14px #69ffac}.topten .slot{transition:background-color .12s,box-shadow .12s}';
  document.head.append(style);
  let audio;
  function tone(freq,duration,type='sine',volume=.07){
    if(document.querySelector('[data-sound-toggle]')?.getAttribute('aria-pressed')!=='true')return;
    try{audio ||= new (window.AudioContext||window.webkitAudioContext)(); if(audio.state!=='running')return;const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration);}catch{}
  }
  document.addEventListener('pointerdown',()=>{try{audio ||= new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{});}catch{}}, {passive:true});
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const copy=(names,values,found,ended)=>({names:[...names],values:[...values],found:new Set(found),ended});
  function draw(board,s){original(board,s.names,s.values,s.found,s.ended);}
  function section(board){return board.closest('section');}
  function lock(board,on){const s=section(board);if(!s)return;if(on)active.add(s);else active.delete(s);s.setAttribute('aria-busy',String(on));}
  for(const event of ['submit','click'])document.addEventListener(event,e=>{const s=e.target.closest?.('section');if(active.has(s)&&e.target.closest('form,button')&&!e.target.closest('#team-leave')){e.preventDefault();e.stopImmediatePropagation();}},true);
  async function animate(board,state,old,next,rank){
    const token=++state.token;lock(board,true);draw(board,old);
    const valid=()=>state.token===token;
    for(let i=9;i>=(rank<0?0:rank);i--){
      if(!valid())return;
      if(old.found.has(i))continue;
      const slot=board.children[i];slot?.classList.add('tt-scan');tone(360+(9-i)*45,.075);
      await wait(115+(9-i)*14);if(!valid())return;slot?.classList.remove('tt-scan');
    }
    if(rank<0){board.children[0]?.classList.add('tt-miss');tone(105,.55,'sawtooth',.09);await wait(550);}
    if(!valid())return;
    draw(board,next);if(rank>=0){board.children[rank]?.classList.add('tt-win');tone(740,.17);await wait(100);if(!valid())return;tone(990,.25);}
    if(!valid())return;lock(board,false);state.running=false;
    if(state.pending){const p=state.pending;state.pending=null;apply(board,state,p);}
  }
  function apply(board,state,next){
    const old=state.last;state.last=next;
    if(!old||old.names.join('|')!==next.names.join('|')||old.ended){draw(board,next);return;}
    const added=[...next.found].filter(i=>!old.found.has(i));
    const stats=section(board)?.querySelector('.score-strip')?.textContent||'';
    const lives=Number(stats.match(/Lives: (\d+)/)?.[1]);
    const feedback=section(board)?.querySelector('#message,#team-feedback')?.textContent||'';
    const miss=Number.isFinite(lives)&&Number.isFinite(state.lives)&&lives<state.lives || next.ended&&/No lives left/.test(feedback);
    state.lives=lives;
    if(added.length||miss){state.running=true;animate(board,state,old,next,added.length?added[0]:-1).catch(()=>{state.running=false;lock(board,false);draw(board,state.last);});}else draw(board,next);
  }
  window.renderBoard=function(board,names,values,found,ended){
    const next=copy(names,values,found,ended);let state=states.get(board);
    if(!state){state={token:0,lives:Number(section(board)?.querySelector('.score-strip')?.textContent.match(/Lives: (\d+)/)?.[1])};states.set(board,state);}
    if(state.running){if(state.last.names.join('|')===next.names.join('|')&&state.last.ended===next.ended&&state.last.found.size===next.found.size&&[...next.found].every(i=>state.last.found.has(i)))return;state.pending=next;return;}
    apply(board,state,next);
  };
  // The first solo board was drawn before this enhancement loaded.
  if(typeof names!=='undefined'&&typeof found!=='undefined')window.renderBoard(document.getElementById('board'),names,values,found,ended);
})();
