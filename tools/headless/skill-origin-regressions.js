'use strict';
// Constructed real-engine regressions, not natural-match evidence.
// A skill whose definition may be used from anywhere ('any') is used from the Drop or the Deadzone only when its cost
// names that zone as where THIS card is ("from your Battlefield or Deadzone", "from your hand or Drop"). A zone the
// card is sent TO ("Send this card to the Deadzone"), or the verb "Drop this card", does not make the card usable from
// there: a card already in the Deadzone cannot pay "send this card to the Deadzone".
const assert=require('node:assert/strict');
const {newMatch}=require('./match');
function setup(cls,name){
  const m=newMatch({seed:7,mode:'standard',classes:{player:cls,ai:'classless'}}),e=m.eng;
  require('./nopaint').install(e);require('./brain').install(e);
  e.run(`closeModal();document.getElementById('picker-modal').classList.remove('open');SF=null;
    ruSettleReset();G.turn='player';G.phase='main';G.mode='normal';G._turnNo=9;G.exchange=5;G.firstTurn=false;
    for(const s of ['player','ai']){G[s].bank=[];G[s].leftFlank=null;G[s].rightFlank=null;G[s].deadzone=[];G[s].discard=[];
      G[s].mp=30;G[s].cas=0;G[s].hand=[];G[s].deck=Array.from({length:20},()=>mkNum(CLASSLESS[1],'classless'));}
    G.player.rankZone=mkNum(CLASSLESS[5],'classless');G.ai.rankZone=mkNum(CLASSLESS[5],'classless');
    window.sk=mkNum(ND['${cls}'].find(d=>d&&mkNum(d,'${cls}').name==='${name}'),'${cls}');`);
  e.dropTimeouts();
  return {m,e};
}
// The zones a card's own skill cost names as where this card is (read from the real card text).
function origins(cls,name){
  const {e}=setup(cls,name);
  return e.run('(function(){var o=ruSkillCostOrigins(sk.skillCost);return ["hand","bank","drop","deadzone"].filter(function(k){return o[k];}).join();})()');
}
// Inferno 3 in the Deadzone or the Drop: no skill, no MP loss, and it is not offered as a legal input.
for(const z of ['deadzone','discard']){
  const {e}=setup('inferno','Inferno 3');
  const arr=z==='deadzone'?'deadzone':'discard';
  e.run(`G.player.${arr}=[sk];`);
  const legal=e.run(`__M.legal('player').filter(a=>a.t==='startSkill'&&a.id===sk.id)`);
  assert.equal(legal.length,0,'Inferno 3 in the '+z+' is not a legal skill source: '+JSON.stringify(legal));
  const mp0=e.run('G.ai.mp');
  e.run(`__logRing.length=0;startSkill('player','${z}',sk);`);e.settle(3000);
  const d=e.run('__M.decider()');
  assert.ok(!(d.kind==='modal'&&/Inferno 3/.test(d.title||'')),'no Inferno 3 skill prompt from the '+z+': '+JSON.stringify(d));
  assert.equal(e.run('G.ai.mp'),mp0,'the opponent loses nothing');
  assert.match(e.run('__logRing.join("\\n")'),/cannot be used from the/);
}
// Inferno 3 on the Battlefield still burns: it is sent to the Deadzone and every opponent loses 3.
{
  const {m,e}=setup('inferno','Inferno 3');
  e.run('G.player.leftFlank=sk;');
  const mp0=e.run('G.ai.mp');
  e.run(`startSkill('player','left-flank',sk);`);e.settle(3000);
  const d=e.run('__M.decider()');assert.equal(d.kind,'modal',JSON.stringify(d));
  m.apply({t:'modal',s:'player',i:d.labels.indexOf('Activate Skill')});e.settle(3000);
  assert.equal(mp0-e.run('G.ai.mp'),3,'Inferno 3 from a Flank: opponent -3 MP');
  assert.equal(e.run('G.player.deadzone.map(c=>c.name).join()'),'Inferno 3');
}
// Costs that send the card TO the Drop/Deadzone, or "Drop this card", name neither zone as a source.
for(const [cls,name] of [['inferno','Inferno 1'],['inferno','Inferno 3'],['maximum','Maximum 1'],['negative','Negative 1'],['restorative','Restorative 1'],
  ['astute','Astute 1'],['astute','Astute 3'],['astute','Astute 5'],['zero','Zero 1'],['phantom','Phantom 3']]){
  const o=origins(cls,name);
  assert.ok(!/drop|deadzone/.test(o),name+' is not usable from the Drop or Deadzone (origins: '+o+')');
}
// Costs that name the Bank, Drop or Deadzone as where this card is keep exactly those zones.
assert.equal(origins('inferno','Inferno 4'),'hand,bank','Inferno 4: "from hand or Bank to Deadzone"');
assert.equal(origins('phantom','Phantom 1'),'deadzone','Phantom 1: "from your Battlefield or Deadzone to the Drop"');
assert.equal(origins('haste','Haste 1'),'hand,drop','Haste 1: "from your hand or Drop back into the Deck"');
assert.equal(origins('fission','Fission 3'),'bank,drop','Fission 3: "cede this card from Drop, Bank, or Battlefield"');
assert.equal(origins('haste','Haste 7'),'bank','Haste 7: "while in your Rank Zone or Bank"');
console.log('skill-origin-regressions: ok');
