'use strict';
// Constructed real-engine regressions, not natural-match evidence.
// Inferno 0 (Bank; drop one card: negate all Morale Damage from Wildfire's first effect; S -1) is used as Wildfire's
// first effect hits. Using it is optional and is a skill use: its owner gains its S value (-1 MP) and drops a hand card.
const assert=require('node:assert/strict');
const {newMatch}=require('./match');
function wildfire(W,choice){
  const O=W==='ai'?'player':'ai';
  const m=newMatch({seed:31,mode:'standard',classes:{[W]:'inferno',[O]:'temporal'}}),e=m.eng;
  require('./nopaint').install(e);require('./brain').install(e);
  e.run(`closeModal();document.getElementById('picker-modal').classList.remove('open');SF=null;
    ruSettleReset();G.turn='${O}';G.phase='main';G.mode='normal';
    G._turnNo=9;G.exchange=5;G.firstTurn=false;G._turnsCompletedBy={player:4,ai:4};
    for(const s of ['player','ai']){G[s].bank=[];G[s].leftFlank=null;G[s].rightFlank=null;G[s].deadzone=[];G[s].discard=[];G[s].mp=30;G[s].cas=0;
      G[s].deck=Array.from({length:20},()=>mkNum(CLASSLESS[1],'classless'));}
    G['${W}'].rankZone=mkNum(ND.inferno[7],'inferno');G['${W}'].rightFlank=mkNum(ND.inferno[6],'inferno');   // RP 3 + 2
    window.inf0=mkNum(ND.inferno[0],'inferno');G['${W}'].bank=[inf0];
    G['${W}'].hand=[mkNum(CLASSLESS[2],'classless'),mkNum(CLASSLESS[1],'classless')];
    G['${O}'].rankZone=mkNum(CLASSLESS[7],'classless');G['${O}'].hand=[];`);
  e.run(`G['${W}'].deadzone=[mkArea('inferno')];G['${W}'].cas=1;G._wfVisits={player:0,ai:0};G._wfVisits['${W}']=3;G._wfTurnTok={player:null,ai:null};`);
  e.dropTimeouts();
  const mp0={w:e.run(`G['${W}'].mp`),o:e.run(`G['${O}'].mp`)},dmg={w:e.run(`wildfireDamageFor('${W}')`),o:e.run(`wildfireDamageFor('${O}')`)};
  e.run('wildfireMainPhase()');e.settle(5000);
  const d=e.run('__M.decider()');
  assert.equal(d.seat,W);assert.match(d.title,/Inferno 0/,JSON.stringify(d));
  if(choice==='use'){
    m.apply({t:'modal',s:W,i:d.labels.indexOf('Use Inferno 0')});
    const p=e.run('__M.decider()');assert.equal(p.kind,'pick');m.apply({t:'pick',s:W,ix:[0]});
  }else m.apply({t:'modal',s:W,i:d.labels.findIndex(x=>/^Take 5 Morale Damage/.test(x))});
  e.settle(5000);
  return {dmg,dW:mp0.w-e.run(`G['${W}'].mp`),dO:mp0.o-e.run(`G['${O}'].mp`),hand:e.run(`G['${W}'].hand.length`),
    bank:e.run(`G['${W}'].bank.map(c=>c.name).join()`),log:e.run('__logRing.join("\\n")'),e};
}
for(const W of ['ai','player']){
  const u=wildfire(W,'use');
  assert.equal(u.dmg.w,5);assert.ok(u.dmg.o>0);
  assert.equal(u.dO,u.dmg.o,W+': the opponent loses its Battlefield RP total');
  assert.equal(u.dW,1,W+': using Inferno 0 costs its S value (1 MP), not the Wildfire damage');
  assert.equal(u.hand,1,W+': one hand card is dropped');
  assert.equal(u.bank,'Inferno 0','Inferno 0 stays in the Bank');
  assert.match(u.log,/Inferno 0: -1 MP\./);
  assert.match(u.log,/Wildfire Morale Damage to .* is negated/);
  const t=wildfire(W,'take');
  assert.equal(t.dW,5,W+': declining takes the RP total (3 + 2)');
  assert.equal(t.hand,2,W+': declining drops nothing');
  // Inferno 0 is not activated on its own
  const before=t.e.run(`G['${W}'].mp`);
  t.e.run(`G.turn='${W}';G.phase='main';startSkill('${W}','bank',inf0);`);
  assert.equal(t.e.run(`G['${W}'].mp`),before,'manual activation does nothing');
  assert.match(t.e.run('__logRing.slice(-1)[0]'),/reactive skill/);
}
console.log('PASS Inferno 0: optional at the Wildfire hit, costs its S value and a hand card; never activated on its own');
