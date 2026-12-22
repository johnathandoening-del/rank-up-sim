'use strict';
// Constructed real-engine regressions, not natural-match evidence.
// A win queued in the Battle Phase (a side at 15 Casualties) is settled when the turn ends, after the End Phase's
// committed effects: Recover (E1) used this turn returns a Deadzone card in the End Phase, so that side ends at 14.
const assert=require('node:assert/strict');
const {newMatch}=require('./match');
function endTurnAt15(X,recover){
  const Y=X==='ai'?'player':'ai';
  const m=newMatch({seed:31,mode:'standard',classes:{[X]:'inferno',[Y]:'temporal'}}),e=m.eng;
  require('./nopaint').install(e);require('./brain').install(e);
  e.run(`closeModal();document.getElementById('picker-modal').classList.remove('open');SF=null;
    ruSettleReset();G.turn='${X}';G.phase='battle';G.mode='normal';
    G._turnNo=9;G.exchange=5;G.firstTurn=false;G._turnsCompletedBy={player:4,ai:4};
    for(const s of ['player','ai']){G[s].hand=[];G[s].bank=[];G[s].leftFlank=null;G[s].rightFlank=null;G[s].discard=[];G[s].mp=30;
      G[s].rankZone=mkNum(CLASSLESS[3],'classless');G[s].deck=Array.from({length:20},()=>mkNum(CLASSLESS[1],'classless'));
      G[s].deadzone=[];G[s].cas=0;}
    for(let i=0;i<14;i++)dzAdd(G['${Y}'],mkNum(CLASSLESS[2],'classless'));`);
  e.dropTimeouts();
  if(recover)e.run(`queueRecoverEndPhase('${Y}','deadzone','Recover');`);
  e.run(`dzAdd(G['${Y}'],mkNum(CLASSLESS[4],'classless'));checkWin();`);
  assert.equal(e.run(`G['${Y}'].cas`),15);
  assert.equal(e.run('!!G._queuedPhaseWin'),true,'the casualty win is queued, not applied mid-phase');
  m.apply({t:'end',s:X});e.settle(5000);
  for(let i=0;i<6;i++){const d=e.run('__M.decider()');if(d.kind!=='pick'||d.seat!==Y)break;m.apply({t:'pick',s:Y,ix:[0]});e.settle(5000);}
  return {over:e.run('G.gameOver'),win:e.run('JSON.stringify(G._lastWinResult||null)'),cas:e.run(`G['${Y}'].cas`),turn:e.run('G.turn'),
    log:e.run('__logRing.join("\\n")')};
}
for(const X of ['player','ai']){
  const Y=X==='ai'?'player':'ai';
  const r=endTurnAt15(X,true);
  assert.match(r.log,/Recover: End Phase added .* from Deadzone to hand/);
  assert.equal(r.over,false,X+': Recover resolves in the End Phase before the queued casualty win is settled');
  assert.equal(r.cas,14);
  assert.equal(r.turn,Y,'the turn passes normally');
  const c=endTurnAt15(X,false);
  assert.equal(c.over,true,X+': without Recover the queued casualty win is settled when the turn ends');
  assert.match(c.log,/15 Casualties|Casualt/);
}
console.log('PASS a Battle Phase win is settled after the End Phase\'s Recover recovery, both seats');
