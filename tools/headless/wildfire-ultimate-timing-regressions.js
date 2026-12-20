'use strict';
/* Wildfire's Ultimate timing (user rulings 2026-12-20), on controlled positions, through the same inputs a player or bot sends:
 *  - it is usable only during its owner's OWN turn: never offered by the opponent-turn Area window, and the areaFx input
 *    is refused on another player's turn (1v1 and 1v1v1, every phase);
 *  - it cannot follow an attack: once its owner has declared an attack this turn (resolved, or stopped by Cease) it is
 *    neither offered (the bots' legal move list) nor accepted (the areaFx input);
 *  - before any attack it still works in its owner's Main and Battle Phase, and afterwards no attack can be declared;
 *  - the rule is generic: every Area effect whose price is "you cannot attack the turn you use this" (forfeitsAttack)
 *    obeys it, while Area effects meant for the opponent's turn (Frozen Tundra, Shining Justice's negation) are still
 *    offered off-turn.
 *   node tools/headless/wildfire-ultimate-timing-regressions.js */
const assert = require('node:assert/strict');
const { createEngine } = require('./engine');
const { newMatch } = require('./match');
const nopaint = require('./nopaint');
const moves = require('./moves');

function setup(opts) {
  const eng = createEngine({ seed: 7 }); nopaint.install(eng);
  const m = newMatch(Object.assign({ engine: eng, seed: 7, firstSeat: 0 }, opts));
  moves.install(eng);
  return { eng, m, run: (c) => eng.run(c) };
}
const ULT = "ADEFS.Wildfire.effects.findIndex(function(e){ return /Incinerate/.test(e.label); })";
// owner holds Wildfire in its Deadzone and 3 hand cards; every seat has a Rank Zone that can attack and two Flanks;
// whose turn it is and the phase are set; no attack declared yet this turn
function place(t, owner, turn, phase) {
  t.run(`(function(){
    closeModal(); var pk = document.getElementById('picker-modal'); if (pk) pk.classList.remove('open'); SF = null;
    (G.sideOrder || ['player','ai']).forEach(function(s){
      var p = G[s]; p.hand = []; p.bank = []; p.discard = []; p.deadzone = []; p.delta = []; p.cas = 0; p.mp = 30;
      p.deck = Array.from({ length: 40 }, function(){ return mkNum({ n:1, r:0, A:1, M:0, S:null, ca:true, st:'Basic' }, 'classless'); });
      p.rankZone = mkNum({ n:5, r:2, A:3, M:0, S:null, ca:true, st:'Basic' }, 'classless'); p.rankZone.attacksLeft = 3; p.rankZone.id = s + '-rz';
      p.leftFlank = mkNum({ n:2, r:1, A:1, M:0, S:null, ca:true, st:'Basic' }, 'classless'); p.leftFlank.id = s + '-lf';
      p.rightFlank = mkNum({ n:3, r:1, A:1, M:0, S:null, ca:true, st:'Basic' }, 'classless'); p.rightFlank.id = s + '-rf';
      p.rearFlank = null; p.attacksUsed = {}; p._wfUltUsed = false; p.actUsed = 0;
    });
    var o = G['${owner}'], wf = mkArea('inferno'); wf.id = 'wildfire'; o.deadzone.push(wf); o.cas = 1;
    o.areaTimers = o.areaTimers || {}; o.areaTimers.Wildfire = 0;
    for (var i = 0; i < 3; i++) o.hand.push(mkNum({ n:4, r:1, A:1, M:0, S:null, ca:true, st:'Basic' }, 'classless'));
    G.turn = '${turn}'; G.phase = '${phase}'; G.mode = 'normal'; G.exchange = 3; G._turnNo = (G._turnNo || 0) + 1;
    G._turnsCompletedBy = {}; (G.sideOrder || ['player','ai']).forEach(function(s){ G._turnsCompletedBy[s] = true; });
    G._attackDeclarations = []; G._pendingAttackDeclaration = null; G._noAttack = {}; G._areaNoAttack = {}; G._noAttackTurns = 0;
    G._ruAreaOpponentPassKey = null; G._offTurnAt = null;
    ruFieldWatch();
  })()`);
  t.eng.dropTimeouts();
}
const fired = (t, owner) => t.run(`!!G['${owner}']._wfUltUsed`);
const snapshot = (t, owner, opp) => t.run(`JSON.stringify([G['${owner}'].hand.length, G['${owner}'].mp, G['${opp}'].mp, G['${opp}'].rankZone && G['${opp}'].rankZone.id, G['${opp}'].leftFlank && G['${opp}'].leftFlank.id, !!G['${owner}']._wfUltUsed, !!(G._noAttack || {})['${owner}']])`);
function useUlt(t, owner) { t.m.apply({ t: 'areaFx', id: 'wildfire', i: t.run(ULT), s: owner }); }
const offeredOffTurn = (t) => t.run(`(window.areaOpponentTurnEntries() || []).map(function(e){ return e.card.name + ': ' + e.eff.label; }).join(' | ')`);
const inLegal = (t, owner) => t.run(`__M.legal('${owner}').some(function(a){ return a.t === 'areaFx' && a.id === 'wildfire' && a.i === ${t.run(ULT)}; })`);
function settle(t) {
  for (let i = 0; i < 60; i++) {
    const d = t.m.pending(); if (d.kind !== 'modal') return;
    const label = d.labels.find((x) => x.startsWith('Pass') || ['Decline', 'Continue', 'Skip Effect', 'Cancel', 'No'].includes(x));
    assert.ok(label, JSON.stringify(d)); t.m.apply({ t: 'modal', s: d.owner, i: d.labels.indexOf(label) });
  }
  throw Error('unsettled');
}
function attack(t, w, other) {
  t.m.apply({ t: 'atkMode', s: w }); t.m.apply({ t: 'zone', s: w, o: w, z: 'rank' }); t.m.apply({ t: 'zone', s: w, o: other, z: 'rank' });
  settle(t);
  if (t.run('G.mode') !== 'normal') t.m.apply({ t: 'cancel', s: w });   // leave attack mode, as a player does
}

for (const [owner, opp] of [['ai', 'player'], ['player', 'ai']]) {
  const t = setup({ cls0: 'inferno', cls1: 'inferno' });
  // 1. never during another player's turn: not offered by the opponent-turn Area window, the input is refused
  for (const phase of ['draw', 'promotion', 'rally', 'main', 'standby', 'battle', 'end']) {
    place(t, owner, opp, phase);
    assert.doesNotMatch(offeredOffTurn(t), /Incinerate/, `${owner} ${phase}: the opponent-turn Area window does not offer the Ultimate`);
    t.run(`window.ruOfferOffTurnWindowsFor && ruOfferOffTurnWindowsFor('${phase}')`); t.eng.dropTimeouts();
    const d = t.m.pending();
    assert.ok(!(d.kind === 'modal' && d.labels.some((l) => /Incinerate/.test(l))), `${owner} ${phase}: no window shows the Ultimate (${JSON.stringify(d)})`);
    place(t, owner, opp, phase);
    const before = snapshot(t, owner, opp); useUlt(t, owner);
    assert.equal(snapshot(t, owner, opp), before, `${owner} ${phase}: the areaFx input is refused on the opponent's turn`);
    assert.match(t.run(`ruAreaEffectBlock('${owner}', ADEFS.Wildfire.effects[${t.run(ULT)}])`), /own turn/);
  }
  // 2. its owner's Main Phase, before any attack: offered to the bot, works, then no attack can be declared
  place(t, owner, owner, 'main');
  assert.equal(inLegal(t, owner), true, `${owner}: the bots' legal moves offer the Ultimate in Main before any attack`);
  useUlt(t, owner); settle(t);
  assert.equal(fired(t, owner), true, `${owner}: the Ultimate resolves in its owner's Main Phase`);
  assert.equal(t.run(`G['${opp}'].leftFlank`), null, 'opponent Flanks sent to the Deadzone');
  assert.notEqual(t.run(`G['${opp}'].rankZone && G['${opp}'].rankZone.id`), `${opp}-rz`, 'opponent Rank Zone card sent to the Deadzone');
  assert.equal(t.run(`G['${owner}'].hand.length`), 0, 'hand dropped');
  assert.equal(t.run(`!!G._noAttack['${owner}']`), true, 'using it locks the turn\'s attacks');
  assert.ok(t.run(`ruAttackBlock('${owner}')`), 'ruAttackBlock refuses an attack after the Ultimate');
  assert.equal(t.run(`hasLegalAttack('${owner}')`), false);
  t.run(`G['${opp}'].rankZone = mkNum({ n:2, r:1, A:1, M:0, S:null, ca:true, st:'Basic' }, 'classless'); G['${opp}'].rankZone.id = 'new-rz'; G.phase = 'battle';`);
  attack(t, owner, opp);
  assert.equal(t.run(`ruDeclaredAttackThisTurn('${owner}')`), false, `${owner}: no attack can be declared after using the Ultimate`);
  assert.equal(t.run(`G['${opp}'].rankZone.id`), 'new-rz');
  // 3. Battle Phase, before any attack: still works
  place(t, owner, owner, 'battle');
  assert.equal(inLegal(t, owner), true, `${owner}: offered in Battle before any attack`);
  useUlt(t, owner); settle(t);
  assert.equal(fired(t, owner), true, `${owner}: the Ultimate resolves in its owner's Battle Phase before an attack`);
  // 4. after its owner declared an attack this turn: neither offered nor accepted
  place(t, owner, owner, 'battle');
  attack(t, owner, opp);
  assert.equal(t.run(`ruDeclaredAttackThisTurn('${owner}')`), true, 'the attack was declared');
  assert.equal(inLegal(t, owner), false, `${owner}: the bots' legal moves drop the Ultimate after an attack`);
  assert.equal(t.run(`__M.candidates('${owner}').some(function(a){ return a.t === 'areaFx' && a.id === 'wildfire'; })`), true, '(the raw candidate exists: the engine refuses it)');
  let before = snapshot(t, owner, opp); useUlt(t, owner);
  assert.equal(snapshot(t, owner, opp), before, `${owner}: the areaFx input is refused after an attack`);
  assert.match(t.run(`ruAreaEffectBlock('${owner}', ADEFS.Wildfire.effects[${t.run(ULT)}])`), /already attacked/);
  // ... still refused in a later phase of the same turn
  t.run(`G.phase = 'end';`); before = snapshot(t, owner, opp); useUlt(t, owner);
  assert.equal(snapshot(t, owner, opp), before, `${owner}: refused in End Phase after an attack`);
  // ... and an attack that a Safeguard stopped still counts (the declaration is what matters)
  place(t, owner, owner, 'battle');
  t.run(`G['${opp}'].hand = [mkAct('Cease')];`);
  t.m.apply({ t: 'atkMode', s: owner }); t.m.apply({ t: 'zone', s: owner, o: owner, z: 'rank' }); t.m.apply({ t: 'zone', s: owner, o: opp, z: 'rank' });
  const d = t.m.pending();
  assert.ok(d.kind === 'modal' && d.labels.includes('Use Cease'), `${opp} is offered Cease (${JSON.stringify(d)})`);
  t.m.apply({ t: 'modal', s: d.owner, i: d.labels.indexOf('Use Cease') }); settle(t);
  if (t.run('G.mode') !== 'normal') t.m.apply({ t: 'cancel', s: owner });
  assert.equal(t.run('G._lastAttackDeclaration.status'), 'negated', 'Cease stopped the attack');
  assert.equal(t.run(`ruDeclaredAttackThisTurn('${owner}')`), true);
  before = snapshot(t, owner, opp); useUlt(t, owner);
  assert.equal(snapshot(t, owner, opp), before, `${owner}: refused after a declared attack that Cease stopped`);
  // 5. the next turn of its owner it is available again (once per game still holds via its own check)
  t.run(`G._turnNo++;`);
  assert.equal(t.run(`ruAreaEffectReady('${owner}', ADEFS.Wildfire.effects[${t.run(ULT)}])`), true, 'a declaration of an earlier turn does not count');
  // the printed card text carries the rulings: every player loses the 10 MP, and the turn's attack is its price
  assert.match(t.run(`AREA_TEXT.inferno`), /on your turn before you attack[^]*all players lose 10 MP; you cannot attack this turn/);
  assert.deepEqual(t.eng.errors, [], `no engine errors (${owner})`);
}

// 6. the rule is generic: every attack-forfeiting Area effect is own-turn only and never after an attack; Area effects
//    meant for the opponent's turn are still offered off-turn
{
  const t = setup({ cls0: 'blizzard', cls1: 'light' });
  const tagged = t.run(`Object.keys(ADEFS).reduce(function(n, k){ return n + (ADEFS[k].effects || []).filter(function(e){ return e.forfeitsAttack; }).length; }, 0)`);
  assert.ok(tagged >= 9, `attack-forfeiting Area effects are declared (${tagged})`);
  place(t, 'ai', 'player', 'main');
  const offTurn = t.run(`Object.keys(ADEFS).flatMap(function(k){ return (ADEFS[k].effects || []).filter(function(e){ return e.forfeitsAttack; }).map(function(e){ return k + ': ' + ruAreaEffectBlock('ai', e); }); })`);
  offTurn.forEach((r) => assert.match(r, /own turn/, r));
  place(t, 'ai', 'ai', 'battle'); attack(t, 'ai', 'player');
  const after = t.run(`Object.keys(ADEFS).flatMap(function(k){ return (ADEFS[k].effects || []).filter(function(e){ return e.forfeitsAttack; }).map(function(e){ return k + ': ' + ruAreaEffectBlock('ai', e); }); })`);
  after.forEach((r) => assert.match(r, /already attacked/, r));
  // Frozen Tundra's negation (player, Blizzard) and Shining Justice's Malevolent negation (ai, Light) on the other's turn
  place(t, 'ai', 'ai', 'main');
  t.run(`(function(){
    var b = G.player; b.deadzone = [Object.assign(mkArea('blizzard'), { id: 'tundra' })];
    b.rankZone = mkNum(ND.blizzard.find(function(c){ return c.n === 3; }), 'blizzard'); b.leftFlank = mkNum(ND.blizzard.find(function(c){ return c.n === 2; }), 'blizzard');
    b.hand = [mkNum(ND.blizzard.find(function(c){ return c.n === 1; }), 'blizzard')];
    ruFieldWatch();
  })()`);
  assert.match(offeredOffTurn(t), /Frozen Tundra: Negate next opponent attack/, 'Frozen Tundra is still offered on the opponent\'s turn');
  place(t, 'player', 'player', 'main');
  t.run(`(function(){ var l = G.ai; l.deadzone = [Object.assign(mkArea('light'), { id: 'sj' })]; l.hand = [mkNum(CLASSLESS[1], 'classless'), mkNum(CLASSLESS[2], 'classless')]; })()`);
  const sj = offeredOffTurn(t);
  assert.match(sj, /Shining Justice: Arm Malevolent Skill Negation/, 'Shining Justice\'s negation is still offered on the opponent\'s turn');
  assert.doesNotMatch(sj, /Shining Justice: Ultimate/, 'Shining Justice\'s attack-forfeiting Ultimate is not');
  assert.deepEqual(t.eng.errors, [], 'no engine errors (generic)');
}

// 7. 1v1v1: no other player's turn is the owner's turn (not only the next seat's)
{
  const t = setup({ cls0: 'inferno', cls1: 'inferno', mode: '1v1v1', order: ['player', 'ai', 'ai2'], classes: { player: 'inferno', ai: 'inferno', ai2: 'light' } });
  for (const turn of ['player', 'ai2']) {
    place(t, 'ai', turn, 'main');
    assert.doesNotMatch(offeredOffTurn(t), /Incinerate/, `1v1v1: not offered on ${turn}'s turn`);
    const before = snapshot(t, 'ai', turn); useUlt(t, 'ai');
    assert.equal(snapshot(t, 'ai', turn), before, `1v1v1: refused on ${turn}'s turn`);
  }
  place(t, 'ai', 'ai', 'main'); useUlt(t, 'ai'); settle(t);
  assert.equal(fired(t, 'ai'), true, '1v1v1: works on its owner\'s own turn');
  assert.equal(t.run(`G.player.leftFlank === null && G.ai2.leftFlank === null`), true, '1v1v1: every opponent\'s Flanks are sent');
  assert.deepEqual(t.eng.errors, [], 'no engine errors (1v1v1)');
}

// 8. Numeral skills whose price is "you cannot attack this turn" follow the same rule (user answer 2026-12-20): read from
//    the printed text — the player's price only, per skill of a multi-skill card — and refused after a declared attack
{
  const t = setup({ cls0: 'fission', cls1: 'light' });
  const priced = JSON.parse(t.run(`(function(){ var r = []; Object.keys(ND).forEach(function(cls){ (ND[cls] || []).forEach(function(d){ var c = mkNum(d, cls);
    if (ruSkillForfeitsAttack(c)) r.push(c.name); else if (ruSkillForfeitsAttack(c, 2)) r.push(c.name + ' (Skill 2)'); }); }); return JSON.stringify(r.sort()); })()`));
  assert.deepEqual(priced, ['Astute 8', 'Astute 9', 'Celestial 7', 'Celestial 9', 'Deckstructive 7', 'Extension 7', 'Fission 4', 'Fission 7', 'Fission 9',
    'Inferno 9', 'Light 7', 'Light 8', 'Maximum 11 (Skill 2)', 'Restorative 7', 'Shadow 7'].sort(),
    'the attack price is read from the skill text (not "This card / That Numeral / with this card / on your next turn")');
  for (const owner of ['player', 'ai']) {
    const opp = owner === 'player' ? 'ai' : 'player';
    place(t, owner, owner, 'battle');
    t.run(`(function(){ var p = G['${owner}'];
      p.leftFlank = mkNum(ND.fission.find(function(c){ return c.n === 4; }), 'fission'); p.leftFlank.id = 'f4';
      p.rightFlank = mkNum(ND.maximum.find(function(c){ return c.n === 11; }), 'maximum'); p.rightFlank.id = 'm11';
      p.bank = [mkNum(ND.maximum.find(function(c){ return c.n === 7; }), 'maximum')];
      p.hand = [mkNum({ n:9, r:3, A:1, M:0, S:null, ca:true, st:'Basic' }, 'classless'), mkNum({ n:8, r:3, A:1, M:0, S:null, ca:true, st:'Basic' }, 'classless')];
      ruFieldWatch(); })()`);
    const f4 = (who) => t.run(`ruSkillLocked('${who}', G['${owner}'].leftFlank)`);
    assert.equal(f4(owner), null, `${owner}: Fission 4 usable in Battle before an attack`);
    assert.equal(t.run(`__M.legal('${owner}').some(function(a){ return a.t === 'startSkill' && a.id === 'f4'; })`), true, `${owner}: the bots' legal moves offer Fission 4 before an attack`);
    attack(t, owner, opp);
    assert.match(f4(owner) || '', /already attacked/, `${owner}: Fission 4 locked after an attack`);
    assert.equal(t.run(`__M.legal('${owner}').some(function(a){ return a.t === 'startSkill' && a.id === 'f4'; })`), false, `${owner}: the bots' legal moves drop Fission 4 after an attack`);
    t.m.apply({ t: 'startSkill', source: 'left-flank', id: 'f4', s: owner });
    assert.equal(t.m.pending().kind, 'turn', `${owner}: pressing Fission 4 after an attack opens nothing`);
    assert.equal(t.run(`G['${owner}'].leftFlank.usedSkill`), false);
    // Maximum 11: its Skill 1 has no attack price, its Skill 2 does
    assert.equal(t.run(`ruSkillLocked('${owner}', G['${owner}'].rightFlank)`), null, 'Maximum 11 as a card is not locked');
    assert.equal(t.run(`ruSkillLocked('${owner}', G['${owner}'].rightFlank, 1)`), null, 'Maximum 11 Skill 1 stays usable');
    assert.match(t.run(`ruSkillLocked('${owner}', G['${owner}'].rightFlank, 2)`) || '', /already attacked/, 'Maximum 11 Skill 2 locked after an attack');
    t.m.apply({ t: 'startSkill', source: 'right-flank', id: 'm11', s: owner });
    const d = t.m.pending();
    assert.ok(d.kind === 'modal' && d.labels.some((l) => /Skill 2/.test(l)), `Maximum 11 opens its skill choice (${JSON.stringify(d)})`);
    t.m.apply({ t: 'modal', s: d.owner, i: d.labels.findIndex((l) => /Skill 2/.test(l)) });
    assert.equal(t.run(`G['${owner}'].rightFlank.usedSkill`), false, `${owner}: Maximum 11 Skill 2 refused after an attack`);
    assert.equal(t.run(`G['${owner}'].hand.length`), 2, 'no cost paid');
    settle(t);
    // a skill with no attack price is untouched by the rule; the next turn the price skill is free again
    t.run(`G._turnNo++;`); assert.equal(f4(owner), null, `${owner}: a declaration of an earlier turn does not lock the skill`);
  }
  assert.deepEqual(t.eng.errors, [], 'no engine errors (skills)');
}

// 9. An Area Card goes from the Drop to the Deadzone (paying its M) only when its own text says so — the areaDrop input
//    used to move ANY Area Card and pay its M again (Dark Domain: +8 MP each time it reached the Drop), and the bots were
//    offered it for every Area Card in their Drop. Only Halcyon Highlands' text says it (user, 2026-12-20: it keeps
//    the ability its Drop view always offered, now written on the card).
{
  const t = setup({ cls0: 'shadow', cls1: 'light' });
  const state = (w, id) => t.run(`JSON.stringify([G['${w}'].mp, G['${w}'].cas, G['${w}'].discard.some(function(c){ return c.id === '${id}'; }), G['${w}'].deadzone.some(function(c){ return c.id === '${id}'; })])`);
  for (const owner of ['player', 'ai']) {
    place(t, owner, owner, 'main');
    const classes = t.run(`JSON.stringify(Object.keys(CM).filter(function(k){ return CM[k].areaName; }))`);
    const fromDrop = JSON.parse(classes).filter((cls) => t.run(`(function(){ var a = mkArea('${cls}'); a.id = 'drop-area'; G['${owner}'].discard = [a]; return !ruAreaDropBlock('${owner}', a); })()`));
    assert.deepEqual(fromDrop, ['restorative'], 'only Halcyon Highlands\' own text lets it go from the Drop to the Deadzone');
    for (const cls of JSON.parse(classes).filter((c) => c !== 'restorative')) {
      t.run(`(function(){ var a = mkArea('${cls}'); a.id = 'drop-area'; G['${owner}'].discard = [a]; })()`);
      assert.match(t.run(`ruAreaDropBlock('${owner}', G['${owner}'].discard[0])`) || '', /card text/, `${cls}: its text does not send it from the Drop`);
      assert.equal(t.run(`__M.candidates('${owner}').some(function(a){ return a.t === 'areaDrop'; })`), false, `${cls}: the bots are not offered areaDrop`);
      const before = state(owner, 'drop-area');
      t.m.apply({ t: 'areaDrop', id: 'drop-area', s: owner });
      assert.equal(state(owner, 'drop-area'), before, `${owner} ${cls}: the areaDrop input is refused (no move, no M)`);
    }
    // Halcyon Highlands, whose text says so: own Main/Standby only, its M (+9) paid once
    t.run(`(function(){ var a = mkArea('restorative'); a.id = 'drop-ok'; G['${owner}'].discard = [a]; })()`);
    t.run(`G.phase = 'battle';`);
    let before = state(owner, 'drop-ok'); t.m.apply({ t: 'areaDrop', id: 'drop-ok', s: owner });
    assert.equal(state(owner, 'drop-ok'), before, `${owner}: refused outside Main/Standby`);
    t.run(`G.phase = 'main'; G.turn = '${owner === 'player' ? 'ai' : 'player'}';`);
    before = state(owner, 'drop-ok'); t.m.apply({ t: 'areaDrop', id: 'drop-ok', s: owner });
    assert.equal(state(owner, 'drop-ok'), before, `${owner}: refused on another player's turn`);
    t.run(`G.turn = '${owner}';`);
    assert.equal(t.run(`__M.candidates('${owner}').some(function(a){ return a.t === 'areaDrop' && a.id === 'drop-ok'; })`), true, `${owner}: offered to the bots when its text allows it`);
    const mp0 = t.run(`G['${owner}'].mp`), cas0 = t.run(`G['${owner}'].cas`);
    t.m.apply({ t: 'areaDrop', id: 'drop-ok', s: owner }); settle(t);
    assert.equal(state(owner, 'drop-ok'), JSON.stringify([mp0 + 9, cas0 + 1, false, true]), `${owner}: allowed in its owner's Main Phase, M paid once`);
    t.m.apply({ t: 'areaDrop', id: 'drop-ok', s: owner });
    assert.equal(t.run(`G['${owner}'].mp`), mp0 + 9, `${owner}: not again once it left the Drop`);
  }
  assert.deepEqual(t.eng.errors, [], 'no engine errors (Drop to Deadzone)');
}

console.log('PASS Wildfire Ultimate: own turn only (every phase, window + input, 1v1 and 1v1v1), never after a declared attack (resolved or Cease-stopped; bot moves + input), works before an attack in Main/Battle and locks attacks after; generic for every attack-forfeiting Area effect; off-turn Area effects still offered; attack-price Numeral skills (per skill) refused after an attack; Area Cards leave the Drop for the Deadzone only by their own text');
