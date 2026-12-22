'use strict';
// Constructed real-engine regressions, not natural-match evidence.
// Neo Multi Star (E2): its user takes no more Casualty Draws this turn. A Casualty Draw that Reverse (E2) redirects to
// that player does not happen either; Reverse still redirects to a player nothing protects.
const assert=require('node:assert/strict');
const {newMatch}=require('./match');
function line(X,protect){
  const Y=X==='ai'?'player':'ai';
  const m=newMatch({seed:31,mode:'standard',classes:{[X]:'temporal',[Y]:'inferno'}}),e=m.eng;
  require('./nopaint').install(e);require('./brain').install(e);
  e.run(`closeModal();document.getElementById('picker-modal').classList.remove('open');SF=null;
    ruSettleReset();G.turn='${X}';G.phase='battle';G.mode='normal';
    G._turnNo=5;G.exchange=3;G.firstTurn=false;G._turnsCompletedBy={player:2,ai:2};
    for(const s of ['player','ai']){G[s].hand=[];G[s].bank=[];G[s].leftFlank=null;G[s].rightFlank=null;G[s].discard=[];G[s].mp=30;
      G[s].rankZone=mkNum(CLASSLESS[3],'classless');G[s].deck=Array.from({length:30},()=>mkNum(CLASSLESS[1],'classless'));}
    G['${Y}'].deadzone=[mkNum(CLASSLESS[2],'classless')];G['${Y}'].cas=1;G['${X}'].deadzone=[];G['${X}'].cas=0;
    G['${Y}'].deck.unshift(mkAct('Reverse'));`);
  e.dropTimeouts();
  if(protect){
    // X's Neo Multi Star (E2): Y had 1 Casualty, so Y takes 4 Casualty Draws; X takes no more this turn
    e.run(`window.nms=mkAct('Neo Multi Star');G['${X}'].deadzone.push(nms);G['${X}'].cas=1;ruOwnPrompt('${X}');applyE2('${X}',nms);`);
  }else{
    e.run(`for(let i=0;i<4;i++)casDraw('${Y}');`);
  }
  e.settle(10000);
  const xDeck=e.run(`G['${X}'].deck.length`);
  let d=e.run('__M.decider()');
  assert.equal(d.seat,Y);assert.match(d.title,/Casualty Draw: Reverse/);
  m.apply({t:'modal',s:Y,i:d.labels.indexOf('Activate E2 Effect')});
  for(let i=0;i<20;i++){e.settle(10000);d=e.run('__M.decider()');if(d.kind!=='modal'||!/Casualty Draw/.test(d.title||''))break;
    m.apply({t:'modal',s:d.seat,i:d.labels.findIndex(x=>/^(Skip|Continue)/.test(x))});}
  e.settle(10000);
  return {xDeckDrawn:xDeck-e.run(`G['${X}'].deck.length`),log:e.run('__logRing.join("\\n")'),
    queue:e.run('window._RUcq.length'),busy:e.run('!!window._RUcbusy')};
}
for(const X of ['player','ai']){
  const p=line(X,true);
  assert.match(p.log,/Neo Multi Star \(E2\)/);
  assert.match(p.log,/Reverse \(E2\): Casualty Draws after this redirect/);
  assert.equal(p.xDeckDrawn,0,X+': no redirected Casualty Draw reaches the Neo Multi Star player');
  assert.doesNotMatch(p.log,/Reverse: this Casualty Draw is redirected/);
  assert.equal((p.log.match(/Neo Multi Star: .* Casualty Draw does not happen/g)||[]).length,3,X+': the three redirected draws do not happen');
  assert.equal(p.queue,0);assert.equal(p.busy,false,'the Casualty line finishes');
  const c=line(X,false);
  assert.equal(c.xDeckDrawn,3,X+': without the protection, Reverse redirects the three remaining draws');
  assert.equal((c.log.match(/Reverse: this Casualty Draw is redirected/g)||[]).length,3);
}
console.log('PASS Reverse cannot redirect Casualty Draws to a player Neo Multi Star protects, both seats');
