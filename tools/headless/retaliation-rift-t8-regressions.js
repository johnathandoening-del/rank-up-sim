'use strict';
// Controlled two-human-seat lockstep fixtures, not natural-play matches.
// 1. A Retaliatory card that grants a counterattack (Burning Star) ends its own activation first — its resolution, then
//    the responses to it — and only then is the counterattack declared. Retrograde Rift's "pay 5 MP: it resolves next
//    turn" is offered before the counterattack; taken, the effect is put off and there is no counterattack now.
// 2. Redoing the Main Phase is a use of Temporal 8's skill: it gains Temporal 8's S value before the Battle Phase ends,
//    so a morale-zero win queued during that Battle Phase reads the MP after it.
const assert=require('node:assert/strict');
const {pair}=require('./kismet-online');
const NUM=`function num(n,r,cls){return mkNum({n:n,r:r==null?1:r,A:2,M:0,S:null,ca:true,st:'Basic'},cls||'classless');}`;
function clearTo(p,stop){
  for(let i=0;i<40;i++){
    const d=p.pending();if(d.kind!=='modal'||stop(d))return d;
    const n=d.labels.findIndex(s=>/^(Continue|Pass|Skip|Decline)/.test(s));assert.ok(n>=0,'unexpected prompt '+JSON.stringify(d));
    p.apply({t:'modal',s:d.owner,i:n});
  }
  throw Error('Repeated prompts');
}
function burningStar(temporal,take){
  const inferno=temporal==='player'?'ai':'player';
  const p=pair(inferno,{[temporal]:'temporal',[inferno]:'inferno'});
  p.run(`${NUM}
    var T=G.${temporal},D=G.${inferno};
    ['player','ai'].forEach(function(s){var q=G[s];q.hand=[];q.bank=[];q.discard=[];q.deadzone=[];q.cas=0;q.mp=30;q.actUsed=0;
      q.leftFlank=null;q.rightFlank=null;q._firstDrawDone=true;q.deck=Array.from({length:30},()=>num(1,0));});
    T.rankZone=num(5,2);D.rankZone=num(3,2);
    var rift=mkArea('temporal');T.deadzone=[rift];T.cas=1;
    var bs=mkAct('Burning Star');D.hand=[bs];
    G.turn='${temporal}';G.phase='battle';G.mode='normal';ruFieldWatch();`);
  p.apply({t:'atkMode',s:temporal});p.apply({t:'zone',s:temporal,o:temporal,z:'rank'});p.apply({t:'zone',s:temporal,o:inferno,z:'rank'});
  let d=clearTo(p,x=>/Retaliate/.test(x.title||''));
  assert.equal(d.owner,inferno,'the attacked seat is offered its Retaliatory card');
  const mp0=p.run(`[G.${temporal}.mp,G.${inferno}.mp]`);
  p.button('Use Burning Star');
  d=p.pending();
  assert.equal(d.kind,'modal','a response window, not the counterattack, comes next: '+JSON.stringify(d));
  assert.equal(d.owner,temporal);
  assert.ok(d.labels.some(s=>/Retrograde Rift — pay 5 MP: Burning Star resolves next turn/.test(s)),JSON.stringify(d));
  assert.notEqual(p.run('G.mode'),'oppzonepick','the counterattack has not been declared yet');
  assert.equal(p.run(`G.${temporal}.mp`),mp0[0]-5,'Burning Star resolved: the attacker lost its highest Numeral (5)');
  if(take){
    p.button('Retrograde Rift');
    d=clearTo(p,()=>false);
    assert.notEqual(p.run('G.mode'),'oppzonepick','a Burning Star put off grants no counterattack now');
    assert.equal(p.run(`G.${temporal}.mp`),mp0[0]-5,'its MP loss was rewound; the Rift cost 5');
    assert.equal(p.run(`G.${inferno}.rankZone.currentNP`),3,'its NP gain was rewound');
    assert.equal(p.run(`(G._timeQ||[]).filter(e=>e.kind==='replay'&&e.data.name==='Burning Star'&&e.w==='${temporal}').length`),1,
      'Burning Star is put off to the same phase of the next turn');
  }else{
    p.button('Decline');
    d=p.pending();
    assert.equal(d.kind,'turn',JSON.stringify(d));assert.equal(p.run('G.mode'),'oppzonepick','then the counterattack is declared');
    assert.equal(d.owner,inferno);
    p.apply({t:'zone',s:inferno,o:inferno,z:'rank'});p.apply({t:'zone',s:inferno,o:temporal,z:'rank'});
    clearTo(p,()=>false);
    assert.equal(p.run(`G.${temporal}.mp`),mp0[0]-5-3,'Burning Star -5, then the counterattack (NP 8 vs 5) -3');
  }
  assert.equal(p.run('ruSettlePending()'),0,'everything settles');
  console.log(`PASS ${temporal} Temporal / ${inferno} Burning Star: Rift ${take?'taken — effect put off, no counterattack':'declined — then the counterattack'}`);
}
function t8Redo(temporal,o){
  o=o||{};
  const other=temporal==='player'?'ai':'player';
  const p=pair(other,{[temporal]:'temporal',[other]:'inferno'});
  p.run(`${NUM}
    ['player','ai'].forEach(function(s){var q=G[s];q.hand=[];q.bank=[];q.discard=[];q.deadzone=[];q.cas=0;q.mp=30;q.actUsed=0;
      q.leftFlank=null;q.rightFlank=null;q._firstDrawDone=true;q.deck=Array.from({length:30},()=>num(1,0));});
    var T=G.${temporal};window.t8=mkNum(ND.temporal.find(c=>c.n===8),'temporal');T.rankZone=t8;G.${other}.rankZone=num(1,0);
    G.turn='${temporal}';G.phase='battle';G.mode='normal';
    t8._t8={turn:G._turnNo,rp:1,redone:false};t8.attacksLeft=2;t8.canAttack=true;
    T.mp=0;checkWin();ruFieldWatch();
    ${o.wildfire?`var wf=mkArea('inferno');G.${other}.deadzone=[wf];G.${other}.cas=1;G.${other}.areaTimers={Wildfire:1};G._wfVisits={${other}:3,${temporal}:0};G._wfTurnTok={};`:''}`);
  assert.equal(p.run('!!G.gameOver'),false,'a morale-zero win waits for the end of the phase');
  assert.ok(p.run('!!G._queuedPhaseWin'),'and is queued');
  p.apply({t:'atkMode',s:temporal});p.apply({t:'zone',s:temporal,o:temporal,z:'rank'});p.apply({t:'zone',s:temporal,o:other,z:'rank'});
  const d=clearTo(p,x=>/redo your Main Phase/.test(x.title||''));
  assert.equal(d.owner,temporal,JSON.stringify(d));
  // what the Battle Phase holds before the redo, and every time it is ended
  p.run(`window.__au=JSON.stringify(G.${temporal}.attacksUsed||{});G._defState=Object.assign(G._defState||{},{__mark:1});
    window.__be=0;if(!window.__beWrapped){var o0=window.ruPhaseEnding;window.ruPhaseEnding=function(ph){if(ph==='battle')window.__be++;return o0.apply(this,arguments);};window.__beWrapped=true;}`);
  p.button('Redo Main Phase');
  assert.equal(p.run('!!G.gameOver'),false,'the redo does not end the Battle Phase');
  assert.equal(p.run('window.__be'),0,'stepping out for the redo does not end the Battle Phase');
  assert.equal(p.run(`G.${temporal}.mp`),5,'Temporal 8 S5');
  assert.equal(p.run('G.phase'),'main');
  console.log(`PASS ${temporal} Temporal 8: redoing the Main Phase gains S5`);
  return p;
}
// The Battle Phase a Temporal 8 redo interrupts is put off, not ended: the redone Main and Standby boundaries and the
// return to Battle settle nothing; the game is settled when the resumed Battle Phase is left — a loss only if the
// player is still past the line then.
function t8Interrupted(temporal,recover){
  const other=temporal==='player'?'ai':'player',p=t8Redo(temporal);
  p.run(`G.${temporal}.mp=-2;checkWin();`);
  assert.equal(p.run('!!G.gameOver'),false,'a loss in the redone Main Phase waits');
  p.apply({t:'adv',s:temporal});assert.equal(p.run('G.phase'),'standby');
  assert.equal(p.run('!!G.gameOver'),false,'the redone Main Phase ending is not the end of the Battle Phase');
  p.apply({t:'adv',s:temporal});clearTo(p,()=>false);assert.equal(p.run('G.phase'),'battle');
  assert.equal(p.run('!!G.gameOver'),false,'nor is returning to it');
  assert.equal(p.run(`JSON.stringify(G.${temporal}.attacksUsed||{})`),p.run('window.__au'),'the resumed Battle Phase keeps the attacks already made');
  assert.equal(p.run('(G._defState||{}).__mark'),1,'and the defending seat\'s state: for it the Battle Phase never stopped');
  assert.equal(p.run('window.__be'),0,'returning to the Battle Phase does not end it either');
  if(recover)p.run(`G.${temporal}.mp=4;`);
  p.apply({t:'end',s:temporal});clearTo(p,()=>false);
  assert.equal(p.run('window.__be'),1,'the Battle Phase ends once: when the resumed Battle Phase is left');
  if(recover){
    assert.equal(p.run('!!G.gameOver'),false,'back above 0 when the resumed Battle Phase ends: no loss');
    assert.equal(p.run('G.turn'),other,'the turn passes');
  }else{
    assert.equal(p.run('!!G.gameOver'),true,'still past the line when the resumed Battle Phase ends: the loss');
    assert.equal(p.run(`!!(G.eliminated||{})['${temporal}']&&!(G.eliminated||{})['${other}']`),true,'the Temporal seat is the one that lost');
  }
  console.log(`PASS ${temporal} Temporal 8: the interrupted Battle Phase settles when the resumed one ends (${recover?'recovered — no loss':'still at -2 — loss'})`);
}
// The redone Main Phase is the Temporal player's alone: for the opponent the Battle Phase goes on, so the opponent's
// Wildfire ("during an opponent's Main Phase") does not fire in it.
function t8RedoNoWildfire(temporal){
  const p=t8Redo(temporal,{wildfire:true});
  assert.equal(p.run(`G.${temporal}.mp`),5,'no Wildfire in the redone Main Phase (Temporal 8 R3 would have cost 3)');
  console.log(`PASS ${temporal} Temporal 8: the opponent's Wildfire does not fire in the redone Main Phase`);
}
// A loss the new phase's own setup forces (Wildfire at the start of an opponent's Main Phase) is queued like any other
// and settles at the end of that Main Phase: its player still has the phase to answer it.
function wildfireMainStart(inferno,recover){
  const other=inferno==='player'?'ai':'player';
  const p=pair(inferno,{[inferno]:'inferno',[other]:'temporal'});
  p.run(`${NUM}
    ['player','ai'].forEach(function(s){var q=G[s];q.hand=[];q.bank=[];q.discard=[];q.deadzone=[];q.cas=0;q.mp=30;q.actUsed=0;
      q.leftFlank=null;q.rightFlank=null;q._firstDrawDone=true;q.deck=Array.from({length:30},()=>num(1,0));});
    G.${inferno}.rankZone=num(1,0);G.${other}.rankZone=num(7,3);G.${other}.mp=2;
    var wf=mkArea('inferno');G.${inferno}.deadzone=[wf];G.${inferno}.cas=1;G.${inferno}.areaTimers={Wildfire:1};
    G._wfVisits={${inferno}:3,${other}:0};G._wfTurnTok={};
    G.turn='${other}';G.phase='rally';G.mode='normal';ruFieldWatch();beginPhase('main');`);
  assert.equal(p.run(`G.${other}.mp`),-1,'Wildfire fired at the start of the Main Phase: 2 - RP 3');
  assert.equal(p.run('!!G.gameOver'),false,'the Main Phase is still to be played');
  assert.equal(p.run('G.phase'),'main');
  if(recover)p.run(`G.${other}.mp=3;`);
  p.apply({t:'adv',s:other});
  if(recover)assert.equal(p.run('!!G.gameOver'),false,'answered within the phase: no loss');
  else{ assert.equal(p.run('!!G.gameOver'),true,'still past the line when the Main Phase ends: the loss');
    assert.equal(p.run(`!!(G.eliminated||{})['${other}']&&!(G.eliminated||{})['${inferno}']`),true,'the seat Wildfire put past the line is the one that lost'); }
  console.log(`PASS ${inferno} Wildfire at ${other}'s Main start: settles at the end of the Main Phase (${recover?'recovered — no loss':'still at -1 — loss'})`);
}
for(const t of ['player','ai']){burningStar(t,false);burningStar(t,true);t8Interrupted(t,true);t8Interrupted(t,false);t8RedoNoWildfire(t);}
for(const i of ['player','ai']){wildfireMainStart(i,true);wildfireMainStart(i,false);}
