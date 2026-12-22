'use strict';
// Constructed real-engine regressions, not natural-match evidence.
// An attack's Addons are cards: when the defender's Safeguard (Normalize) negates an Action Card's NP change on an
// Addon after the attack is declared, Damage Calculation uses the Addon's NP as it is then, not the declared sum.
const assert=require('node:assert/strict');
const {newMatch}=require('./match');
function battle(A,useNormalize){
  const D=A==='ai'?'player':'ai';
  const m=newMatch({seed:31,mode:'standard',classes:{[A]:'inferno',[D]:'kismet'}}),e=m.eng;
  require('./nopaint').install(e);require('./brain').install(e);
  e.run(`closeModal();document.getElementById('picker-modal').classList.remove('open');SF=null;
    ruSettleReset();G.turn='${A}';G.phase='main';G.mode='normal';
    G._turnNo=5;G.exchange=3;G.firstTurn=false;G._turnsCompletedBy={player:2,ai:2};
    for(const s of ['player','ai']){G[s].hand=[];G[s].bank=[];G[s].leftFlank=null;G[s].rightFlank=null;G[s].actUsed=0;G[s].attacksUsed={};
      G[s].deadzone=[mkNum(CLASSLESS[1],'classless'),mkNum(CLASSLESS[1],'classless')];G[s].discard=[];G[s].mp=30;G[s].cas=2;
      G[s].deck=Array.from({length:24},()=>mkNum(CLASSLESS[1],'classless'));}
    G['${A}'].rankZone=mkNum(CLASSLESS[6],'classless');G['${A}'].leftFlank=mkNum(CLASSLESS[2],'classless');
    G['${D}'].rankZone=mkNum(CLASSLESS[9],'classless');
    window.nrs=mkAct('Neo Rank Star');G['${A}'].hand=[nrs];
    G['${D}'].hand=[mkAct('Normalize'),mkNum(CLASSLESS[1],'classless')];`);
  e.dropTimeouts();
  const dec=()=>e.run('__M.decider()');
  m.apply({t:'playAction',id:e.run('nrs.id'),s:A});m.apply({t:'modal',s:A,i:0});
  assert.equal(dec().kind,'pick');m.apply({t:'pick',s:A,ix:[0,1]});
  assert.equal(e.run(`npOf(G['${A}'].rankZone)`),7,'Neo Rank Star raises the Rank Zone card to 7 NP');
  for(let i=0;i<4&&e.run('G.phase')!=='battle';i++)m.apply({t:'adv',s:A});
  assert.equal(e.run('G.phase'),'battle');
  // Numeral 2 leads; the boosted Rank Zone card is its Addon (declared sum 2 + 7)
  m.apply({t:'atkMode',s:A});m.apply({t:'zone',s:A,o:A,z:'left-flank'});m.apply({t:'zone',s:A,o:A,z:'rank'});
  m.apply({t:'zone',s:A,o:D,z:'rank'});
  let d=dec();assert.equal(d.seat,D);assert.match(d.title,/Safeguard/);
  if(useNormalize){
    m.apply({t:'modal',s:D,i:d.labels.indexOf('Use Normalize')});
    m.apply({t:'zone',s:D,o:A,z:'rank'});
    assert.equal(dec().kind,'pick');m.apply({t:'pick',s:D,ix:[0]});
  }else m.apply({t:'modal',s:D,i:d.labels.findIndex(x=>/^Pass/.test(x))});
  for(let i=0;i<20;i++){d=dec();if(d.kind!=='modal')break;
    const ix=d.labels.findIndex(x=>/^(Pass|Skip|Continue|Decline)/.test(x));assert.ok(ix>=0,JSON.stringify(d));m.apply({t:'modal',s:d.seat,i:ix});}
  return {r:e.run('G._battleResult'),log:e.run('__logRing.join("\\n")')};
}
for(const A of ['ai','player']){
  const n=battle(A,true);
  assert.match(n.log,/Normalize: the NP change of .*Numeral 6 \(\+1\) is negated/);
  assert.equal(n.r.addonNP,6,A+': the Addon fights at its Normalized NP');
  assert.equal(n.r.aNP,8,A+': Damage Calculation uses 2 + 6, not the declared 2 + 7');
  assert.equal(n.r.winner,'defender',A+': 8 against 9 loses');
  assert.match(n.log,/Numeral 2 \+6 Addon \(NP:8\) vs .*Numeral 9 \(NP:9\)/);
  const p=battle(A,false);
  assert.equal(p.r.addonNP,7,A+': without Normalize the boost stands');
  assert.equal(p.r.aNP,9,A+': 2 + 7');
  assert.equal(p.r.winner,'tie',A+': 9 against 9 ties');
}
console.log('PASS Normalize on an Addon changes the NP used in Damage Calculation, both seats');
