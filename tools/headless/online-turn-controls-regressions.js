'use strict';
/* Online: the action bar (Next Phase / End Turn / Declare Attack / Stand Down / Relieve / Cancel) and the hint line around
 * a window another seat owns during your turn. Two screens (Seat 1 and Seat 2) are built exactly as a browser builds
 * them — net.js with the room's 'start', every input applied by its sender and relayed to the other screen as the room's
 * 'action' — and a reload is the room's 'resume' (the same start, then the whole input log replayed by net.js).
 * Windows: an opponent's counterattack in your Battle Phase (Counterstrike's retaliation), in your Main Phase
 * (Counterattack's Casualty Draw), your own counterattack answering theirs, and an opponent's card pick on your turn
 * (Petrify's Casualty Draw) — each with the turn seat at Seat 1 and at Seat 2. Each screen draws only its own bar:
 * during the window the owner's (Cancel and the pick's wording) and a waiting line everywhere else; after it, the turn
 * player's controls and wording come back from the game state (they used to stay hidden, with "… is selecting a
 * counterattack." as the hint), also on a screen rebuilt by a reload, and the turn player can go on with them.
 *   node tools/headless/online-turn-controls-regressions.js */
const assert = require('node:assert/strict');
const { createEngine } = require('./engine');
const { MATCH_CODE } = require('../../ai/match');

const ROOM = ['player1', 'player2'], SEATS = ['player', 'ai'], NAMES = ['P1', 'P2'];
const START = { type: 'start', seed: 912, mode: null, size: 2, classes: ['light', 'light'], names: NAMES, deltaDecks: [[], []], areaSupports: [null, null],
  actionSupports: [null, null], bots: [null, null], botHost: null, seat0Class: 'light', seat1Class: 'light', name0: NAMES[0], name1: NAMES[1],
  seat0DeltaDeck: [], seat1DeltaDeck: [], allowEvolutions: false, firstSeat: 0, seq: 0 };
// the room's socket, as net.js sees it
const FAKE_WS = 'window.__ws=null;window.WebSocket=function(url){var s=this;s.url=url;s.readyState=1;s.sent=[];s.send=function(m){s.sent.push(m);};s.close=function(){s.readyState=3;};window.__ws=s;};';
// This screen's bar: the visible buttons (adv end atk sd rv can), the hint line, the zones marked as eligible attackers.
const BAR = `(function(){
  var out=[];['btn-adv','btn-end','btn-atk','btn-sd','btn-rv','btn-can'].forEach(function(id){var e=document.getElementById(id);if(e&&e.style.display!=='none')out.push(id.slice(4));});
  var glow=[];[].slice.call(document.querySelectorAll('.zone')).forEach(function(z){if(z.classList.contains('hs'))glow.push(z.id);});
  return JSON.stringify({btns:out,hint:document.getElementById('hint').textContent,glow:glow});
})()`;
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

// The position every screen builds right after the room's start: the turn seat T, its opponent O, then `rest`.
function fixture(T, phase, rest) {
  return `
    closeModal(); document.getElementById('picker-modal').classList.remove('open'); PCK=null; _modalQueue.length=0; SF=null; ruSettleReset();
    window._RUcq.length=0; window._RUcbusy=false;
    G.turn='${T}'; G.phase='main'; G.mode='normal'; G._turnNo=4; G.exchange=3; G.firstTurn=false; G._turnsCompletedBy={player:1,ai:1};
    ['player','ai'].forEach(function(w){
      var p=G[w]; p.hand=[]; p.bank=[]; p.discard=[]; p.deadzone=[]; p.cas=0; p.mp=30; p.actUsed=0;
      p.leftFlank=null; p.rightFlank=null; p.rankZone=mkNum(CLASSLESS[7],'classless');
      p.deck=Array.from({length:20},function(){return mkNum(CLASSLESS[1],'classless');});
    });
    ${rest.before || ''}
    ruFieldWatch(); beginPhase('${phase}');
    ${rest.after || ''}`;
}

// One screen: a fresh page, connected to the room through net.js; `first` is the room's start or resume message.
function screen(i, setup, first) {
  const e = createEngine({ seed: 7 });
  e.ctx.__dropTimeouts = () => e.dropTimeouts();
  e.run(MATCH_CODE); e.run(FAKE_WS);
  // the match's position: built inside the room's start (also when a resume rebuilds it), before any input
  e.run(`(function(){ var sg=window.startGame; window.startGame=function(){ var r=sg.apply(this,arguments); if(G&&G._netMode){ __dropTimeouts(); ${setup} } return r; }; })()`);
  e.run(`RUNet.connect('ws://room','TURNBAR',${JSON.stringify(NAMES[i])},{cls:'light'}); __ws.onopen();`);
  e.deliver = (m) => { e.run('__ws.onmessage({data:' + JSON.stringify(JSON.stringify(m)) + '})'); e.settle(10000); };
  e.deliver({ type: 'joined', room: 'TURNBAR', seat: ROOM[i], seatIdx: i, mode: null, size: 2 });
  e.deliver(Object.assign({}, first, { mySeat: i }));
  assert.deepEqual(e.errors, [], 'screen ' + (i + 1) + ' built without errors');
  return e;
}

function table(label, setup) {
  const t = { label, log: [], screens: [0, 1].map((i) => screen(i, setup, START)) };
  t.bar = (seat) => JSON.parse(t.screens[SEATS.indexOf(seat)].run(BAR));
  t.bh = (seat) => { const b = t.bar(seat); return { btns: b.btns, hint: b.hint }; };   // (a pick's marks are on every screen)
  t.pending = () => t.screens[0].run('__H.pending()');
  t.run = (code) => t.screens[0].run(code);
  // an input: applied by the screen of the seat that makes it, then relayed by the room to the other screen
  t.input = (a) => {
    const i = SEATS.indexOf(a.s), e = t.screens[i];
    e.run('ruCanApplyNow({})'); const action = Object.assign({}, a, { sig: e.run('ruStateSig()') });
    e.run('ruApplyAction(' + JSON.stringify(action) + ')'); e.settle(10000);
    const msg = { type: 'action', from: ROOM[i], seat: ROOM[i], seq: t.log.length + 1, action };
    t.log.push(msg);
    t.screens.forEach((o, j) => { if (j !== i) o.deliver(msg); });
    const sigs = t.screens.map((o) => o.run('ruStateSig()'));
    assert.equal(sigs[0], sigs[1], label + ': both screens in the same state after ' + JSON.stringify(a));
    t.screens.forEach((o, j) => assert.deepEqual(o.errors, [], label + ': screen ' + (j + 1) + ' errors after ' + JSON.stringify(a)));
  };
  t.modal = (re) => {
    const d = t.pending(); assert.equal(d.kind, 'modal', label + ': a prompt is waiting, not ' + JSON.stringify(d));
    const i = d.labels.findIndex((l) => re.test(l)); assert.ok(i >= 0, label + ': ' + re + ' in ' + JSON.stringify(d));
    t.input({ t: 'modal', s: d.owner, i });
  };
  t.pick = () => { const d = t.pending(); assert.equal(d.kind, 'pick', label + ': ' + JSON.stringify(d)); t.input({ t: 'pick', s: d.owner, ix: [0], ids: [] }); };
  t.zone = (s, o, z) => t.input({ t: 'zone', s, o, z });
  // answer every remaining "go on" prompt (Casualty Draws resolving)
  t.drain = () => { for (let n = 0; n < 30; n++) { const d = t.pending(); if (d.kind !== 'modal') return; t.modal(/^(Continue|Pass|Skip|Decline)/); } throw Error(label + ': prompts never end'); };
  // a reload of seat's screen: the room's resume — the same start, then the whole input log through net.js
  t.reload = (seat) => {
    const i = SEATS.indexOf(seat);
    t.screens[i] = screen(i, setup, Object.assign({}, START, { type: 'resume', log: t.log.map((m) => ({ seq: m.seq, from: m.from, action: m.action })) }));
    eq(t.screens[i].run('ruStateSig()'), t.screens[1 - i].run('ruStateSig()'), label + ': the reloaded screen caught up to the live game');
  };
  return t;
}

const BATTLE = ['end', 'atk', 'sd'], ATTACKING = ['end', 'atk', 'sd', 'can'], MAIN = ['adv', 'end', 'sd', 'rv'];
const waitTurn = (T, phase) => phase === 'battle'
  ? NAMES[SEATS.indexOf(T)] + "'s Battle Phase \u2014 you will be prompted to react when attacked."
  : NAMES[SEATS.indexOf(T)] + "'s turn \u2014 waiting for " + NAMES[SEATS.indexOf(T)] + '.';

for (const T of SEATS) {
  const O = T === 'player' ? 'ai' : 'player', nT = NAMES[SEATS.indexOf(T)], nO = NAMES[SEATS.indexOf(O)];
  const who = `(turn: ${nT})`;

  // 1. Battle Phase: T's attack defeats O's Flank; O retaliates with Counterstrike and counterattacks.
  {
    const t = table('Counterstrike counterattack ' + who, fixture(T, 'battle', {
      before: `G['${T}'].leftFlank=mkNum(CLASSLESS[3],'classless'); G['${O}'].leftFlank=mkNum(CLASSLESS[2],'classless'); G['${O}'].hand.push(mkAct('Counterstrike'));` }));
    eq(t.bar(T).btns, BATTLE, 'the turn player starts with its Battle Phase controls');
    const ownHint = t.bar(T).hint;
    t.input({ t: 'atkMode', s: T }); t.zone(T, T, 'rank'); t.zone(T, O, 'left-flank');
    t.modal(/^Continue/);                                    // O's Casualty Draw for the defeated Flank
    t.modal(/^Use Counterstrike/);                           // the retaliation: "you may counterattack"
    eq(t.run('G._counterFrame&&G._counterFrame.stage'), 'attacker', 'the counterattack waits for its attacker');
    eq(t.bh(T), { btns: [], hint: nO + ' is selecting a counterattack.' }, 'during it: the turn player has no controls and waits');
    eq(t.bar(O).btns, ['can'], 'during it: the counterattacker has Cancel');
    ok(/^Select your counterattacker/.test(t.bar(O).hint), 'during it: the counterattacker is told what to pick');
    t.reload(T);
    eq(t.bar(T).btns, [], 'a reload during the counterattack: still waiting');
    eq(t.bar(T).hint, nO + ' is selecting a counterattack.', 'a reload during the counterattack: the same waiting line');
    t.zone(O, O, 'rank');
    ok(/^Select a counterattack target/.test(t.bar(O).hint), 'the target pick has its own wording');
    t.zone(O, O === 'ai' ? 'player' : 'ai', 'rank');
    eq(t.bar(T).hint, nO + "'s counterattack is resolving.", 'while it resolves, the turn player still waits');
    t.drain();
    eq(t.run('!!G._counterFrame||G.turn'), T, 'the counterattack is over; it is still ' + nT + "'s turn");
    eq(t.run('G.mode'), 'atk', 'the turn player is back in its attack');
    const after = t.bar(T), lf = t.screens[SEATS.indexOf(T)].run(`sideZoneId('${T}','lf')`);
    eq(after.btns, ATTACKING, 'after it: End Turn, Declare Attack, Stand Down and Cancel are back (no Next Phase in the Battle Phase)');
    eq(after.hint, 'Select your attacker (green glow = eligible).', 'after it: the hint is the turn player\u2019s own again');
    eq(after.glow, [lf], 'after it: the Flank that has not attacked glows as an eligible attacker');
    eq(t.bar(O), { btns: [], hint: waitTurn(T, 'battle'), glow: [] }, 'after it: the other screen waits for the turn player');
    t.reload(T); t.reload(O);
    eq(t.bar(T).btns, ATTACKING, 'reloaded after it: the turn player\u2019s controls');
    eq(t.bar(T).hint, after.hint, 'reloaded after it: the turn player\u2019s hint');
    eq(t.bar(O), { btns: [], hint: waitTurn(T, 'battle'), glow: [] }, 'reloaded after it: the other screen still waits');
    t.input({ t: 'end', s: T });
    eq(t.run('G.turn'), O, 'End Turn works: the turn passes');
    eq(t.bar(T).btns, [], 'and the turn bar moves to the next player');
    ok(t.bar(O).btns.includes('end') && t.bar(O).btns.includes('adv'), 'the next player has its own controls');
    ok(ownHint.length > 0, 'the battle hint is shown before the attack');
  }

  // 2. Main Phase: a Casualty Draw flips O's Counterattack; O counterattacks during T's Main Phase.
  {
    const t = table('Counterattack in the Main Phase ' + who, fixture(T, 'main', {
      before: `G['${O}'].hand=[mkNum(CLASSLESS[1],'classless')];`, after: `G['${O}'].deck.unshift(mkAct('Counterattack')); casDraw('${O}');` }));
    eq(t.bar(T).btns, MAIN, 'the turn player starts with its Main Phase controls');
    const ownHint = t.bar(T).hint;
    ok(/^Advantageous cards \(\d+ slots\)/.test(ownHint), 'the Main Phase wording');
    t.modal(/^Activate E2/); t.pick();
    eq(t.bh(T), { btns: [], hint: nO + ' is selecting a counterattack.' }, 'during it: no turn controls');
    t.zone(O, O, 'rank'); t.zone(O, T, 'rank'); t.drain();
    eq(t.run('!!G._counterFrame'), false, 'the counterattack is over');
    eq(t.bar(T), { btns: MAIN, hint: ownHint, glow: [] }, 'after it: Next Phase, End Turn, Stand Down and Relieve, and the Main Phase wording');
    eq(t.bar(O), { btns: [], hint: waitTurn(T, 'main'), glow: [] }, 'after it: the other screen waits');
    t.reload(T);
    eq(t.bar(T), { btns: MAIN, hint: ownHint, glow: [] }, 'reloaded after it: the same controls and wording');
    t.input({ t: 'adv', s: T });
    eq(t.run('G.phase'), 'standby', 'Next Phase works');
    ok(/^Advantageous cards, Numeral Skills, Area Cards still usable/.test(t.bar(T).hint), 'the Standby Phase wording follows');
  }

  // 3. Battle Phase: O counterattacks T's Rank Zone; T's Casualty Draw flips T's own Counterattack and T answers.
  {
    const t = table('a counterattack answering one ' + who, fixture(T, 'battle', {
      before: `['${T}','${O}'].forEach(function(s){ G[s].hand=[mkNum(CLASSLESS[1],'classless')]; G[s].deck.unshift(mkAct('Counterattack')); }); G['${T}'].rankZone.currentNP=3;`,
      after: `casDraw('${O}');` }));
    const ownHint = t.bar(T).hint;
    t.modal(/^Activate E2/); t.pick(); t.zone(O, O, 'rank'); t.zone(O, T, 'rank');
    t.modal(/^Activate E2/); t.pick();                       // T's own Counterattack, inside O's
    eq(t.run('G._counterFrame.who+":"+G._counterFrame.stage+":"+G._counterFrame.previous.who'), T + ':attacker:' + O, 'the inner counterattack is the turn player\u2019s');
    eq(t.bar(T).btns, ['can'], 'during the inner one: the turn player has only Cancel');
    ok(/^Select your counterattacker/.test(t.bar(T).hint), 'during the inner one: the turn player\u2019s pick wording');
    eq(t.bh(O), { btns: [], hint: nT + ' is selecting a counterattack.' }, 'during the inner one: the other screen waits');
    t.reload(T);
    eq(t.bar(T).btns, ['can'], 'a reload during the inner one: Cancel is still there');
    ok(/^Select your counterattacker/.test(t.bar(T).hint), 'a reload during the inner one: the pick wording');
    t.zone(T, T, 'rank'); t.zone(T, O, 'rank'); t.drain();
    eq(t.run('!!G._counterFrame'), false, 'both counterattacks are over');
    eq(t.bar(T), { btns: BATTLE, hint: ownHint, glow: [] }, 'after both: the Battle Phase controls and wording');
    eq(t.bar(O).btns, [], 'after both: the other screen waits');
    t.reload(T);
    eq(t.bar(T), { btns: BATTLE, hint: ownHint, glow: [] }, 'reloaded after both: the same');
  }

  // 4. Main Phase: a Casualty Draw flips O's Petrify, whose effect has O pick a Numeral on T's Battlefield.
  {
    const t = table('an opponent\u2019s card pick ' + who, fixture(T, 'main', {
      before: `G['${T}'].leftFlank=mkNum(CLASSLESS[2],'classless');`, after: `G['${O}'].deck.unshift(mkAct('Petrify')); casDraw('${O}');` }));
    const ownHint = t.bar(T).hint;
    t.modal(/^Activate E2/);
    eq(t.run('G.mode+":"+ruModeOwner()'), 'oppzonepick:' + O, 'the pick is the opponent\u2019s');
    eq(t.bh(T), { btns: [], hint: nO + ' is choosing a card.' }, 'during it: no turn controls (no Cancel for someone else\u2019s pick)');
    eq(t.bar(O).btns, ['can'], 'during it: the picker has Cancel');
    ok(/^Petrify \(E2\)/.test(t.bar(O).hint), 'during it: the picker is told what to pick');
    t.reload(O);
    eq(t.bar(O).btns, ['can'], 'a reload of the picker during it: Cancel');
    ok(/^Petrify \(E2\)/.test(t.bar(O).hint), 'a reload of the picker during it: the pick wording');
    t.zone(O, T, 'rank'); t.drain();
    eq(t.run('G.mode'), 'normal', 'the pick is over');
    eq(t.bar(T), { btns: MAIN, hint: ownHint, glow: [] }, 'after it: the Main Phase controls and wording');
    eq(t.bar(O), { btns: [], hint: waitTurn(T, 'main'), glow: [] }, 'after it: the other screen waits');
  }
}
console.log(`PASS online turn controls after a window another seat owns (counterattacks, a card pick; both seats; live and reloaded) — ${checks} checks`);
