'use strict';
/* Online lockstep through the Casualty Draw line: a screen whose timers are held back (a hidden or busy browser tab) still
 * applies every relayed input at exactly the point its sender made it.
 * The line used to go on by each screen's own setTimeout: waiting for an idle table (step / waitIdle) and continuing after
 * a Casualty Draw prompt was answered (Activate E2 / Skip / Continue). A screen whose timers had not fired yet applied the
 * next relayed input to an earlier state — the Cease E2 pick -> Cancel -> End Turn desync (7of7, 2026-12-21: one screen
 * opened the other player's Area window after Cancel and refused End Turn, the other ended the turn).
 * Two screens are built as a browser builds them (net.js, the room's start, inputs relayed as the room's 'action'); the
 * receiving screen gets each input WITHOUT running any timer, and must still be in its sender's state after every input
 * — with the sender's fingerprint on the input (a browser) and without one (an older headless client), and after a
 * reload (the room's resume) built the same way.
 *   node tools/headless/casualty-lockstep-regressions.js */
const assert = require('node:assert/strict');
const { createEngine } = require('./engine');
const { MATCH_CODE } = require('../../ai/match');

const ROOM = ['player1', 'player2'], SEATS = ['player', 'ai'], NAMES = ['P1', 'P2'];
const START = { type: 'start', seed: 4242, mode: null, size: 2, classes: ['light', 'light'], names: NAMES, deltaDecks: [[], []], areaSupports: [null, null],
  actionSupports: [null, null], bots: [null, null], botHost: null, seat0Class: 'light', seat1Class: 'light', name0: NAMES[0], name1: NAMES[1],
  seat0DeltaDeck: [], seat1DeltaDeck: [], allowEvolutions: false, firstSeat: 0, seq: 0 };
const FAKE_WS = 'window.__ws=null;window.WebSocket=function(url){var s=this;s.url=url;s.readyState=1;s.sent=[];s.send=function(m){s.sent.push(m);};s.close=function(){s.readyState=3;};window.__ws=s;};';
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

// T's Battle Phase; T has an attack left and takes two Casualty Draws, the first a Cease (its E2 costs a Deadzone card
// or a Shell, then negates the rest of the line).
function setupFor(T) {
  return `
    closeModal(); document.getElementById('picker-modal').classList.remove('open'); PCK=null; _modalQueue.length=0; SF=null; ruSettleReset();
    window._RUcq.length=0; window._RUcbusy=false;
    G.turn='${T}'; G.phase='main'; G.mode='normal'; G._turnNo=4; G.exchange=3; G.firstTurn=false; G._turnsCompletedBy={player:1,ai:1};
    ['player','ai'].forEach(function(w){
      var p=G[w]; p.hand=[]; p.bank=[]; p.discard=[]; p.deadzone=[]; p.cas=0; p.mp=30; p.actUsed=0;
      p.leftFlank=null; p.rightFlank=null; p.rankZone=mkNum(CLASSLESS[7],'classless');
      p.deck=Array.from({length:20},function(){return mkNum(CLASSLESS[1],'classless');});
    });
    ruFieldWatch(); beginPhase('battle');
    G['${T}'].deck.unshift(mkAct('Cease')); casDraw('${T}'); casDraw('${T}');`;
}

// One screen: a fresh page connected to the room through net.js; `first` is the room's start or resume message.
function screen(i, setup, first, lagging) {
  const e = createEngine({ seed: 7 });
  e.ctx.__dropTimeouts = () => e.dropTimeouts();
  e.run(MATCH_CODE); e.run(FAKE_WS);
  e.run(`(function(){ var sg=window.startGame; window.startGame=function(){ var r=sg.apply(this,arguments); if(G&&G._netMode){ __dropTimeouts(); ${setup} } return r; }; })()`);
  e.run(`RUNet.connect('ws://room','CASLOCK',${JSON.stringify(NAMES[i])},{cls:'light'}); __ws.onopen();`);
  // a lagging screen: a message is handled (net.js applies what it can) but none of the page's timers runs
  e.deliver = (m) => { e.run('__ws.onmessage({data:' + JSON.stringify(JSON.stringify(m)) + '})'); if (!e.lagging) e.settle(10000); };
  e.lagging = false;
  e.deliver({ type: 'joined', room: 'CASLOCK', seat: ROOM[i], seatIdx: i, mode: null, size: 2 });
  e.deliver(Object.assign({}, first, { mySeat: i }));
  e.lagging = !!lagging;
  assert.deepEqual(e.errors, [], 'screen ' + (i + 1) + ' built without errors');
  return e;
}

function table(label, T, withSig) {
  const setup = setupFor(T), ti = SEATS.indexOf(T), oi = 1 - ti;
  const t = { label, log: [], screens: [] };
  t.screens[ti] = screen(ti, setup, START, false);   // the turn player's screen: up to date
  t.screens[oi] = screen(oi, setup, START, true);    // the other screen: its timers never run
  t.sender = t.screens[ti]; t.receiver = t.screens[oi];
  t.pending = () => t.sender.run('__H.pending()');
  // T makes an input on its own screen (its timers run), the room relays it, the lagging screen applies it at once
  t.input = (a) => {
    const e = t.sender;
    e.run('ruCanApplyNow({})');
    const action = Object.assign({}, a, withSig ? { sig: e.run('ruStateSig()') } : {});
    e.run('ruApplyAction(' + JSON.stringify(action) + ')'); e.settle(10000);
    const msg = { type: 'action', from: ROOM[ti], seat: ROOM[ti], seq: t.log.length + 1, action };
    t.log.push(msg);
    t.receiver.deliver(msg);
    t.receiver.run('ruCanApplyNow({})');   // what the receiving screen settles before its next input — no timer
    eq(t.receiver.run('ruStateSig()'), e.run('ruStateSig()'), label + ': the lagging screen is in its sender\u2019s state after ' + JSON.stringify(a));
    eq(t.receiver.run('RUNet.state&&RUNet.state().desync||false'), false, label + ': no desync reported after ' + JSON.stringify(a));
    t.screens.forEach((o, j) => assert.deepEqual(o.errors, [], label + ': screen ' + (j + 1) + ' errors after ' + JSON.stringify(a)));
  };
  t.modal = (re) => {
    const d = t.pending(); assert.equal(d.kind, 'modal', label + ': a prompt is waiting, not ' + JSON.stringify(d));
    const i = d.labels.findIndex((l) => re.test(l)); assert.ok(i >= 0, label + ': ' + re + ' in ' + JSON.stringify(d));
    t.input({ t: 'modal', s: d.owner, i });
  };
  return t;
}

for (const T of SEATS) {
  for (const withSig of [true, false]) {
    const O = T === 'player' ? 'ai' : 'player';
    const label = `Cease E2 pick then Cancel/End Turn (turn: ${T}, ${withSig ? 'browser input with fingerprint' : 'input without fingerprint'})`;
    const t = table(label, T, withSig);
    const d0 = t.pending();
    eq([d0.kind, d0.owner, d0.title], ['modal', T, 'Casualty Draw: Cease'], label + ': the turn player\u2019s Casualty Draw prompt is open');
    t.modal(/^Activate E2/);                                   // continues at the end of this answer on every screen
    const d1 = t.pending();
    eq([d1.kind, d1.owner], ['pick', T], label + ': Cease\u2019s E2 cost pick is open on the lagging screen too');
    t.input({ t: 'pick', s: T, ix: [0], ids: [] });            // the line resumes when the table is idle — a settled point
    eq(t.sender.run('window._RUcq.length'), 0, label + ': the negated second draw left the line');
    eq(t.receiver.run('window._RUcq.length'), 0, label + ': on the lagging screen too');
    eq(t.receiver.run('G.mode+"/"+G.phase+"/"+G.turn'), 'normal/battle/' + T, label + ': both screens are back in the Battle Phase');
    t.input({ t: 'end', s: T });                                 // the next input lands on the same state everywhere
    eq(t.receiver.run('G.turn'), O, label + ': End Turn passed the turn on the lagging screen');
    eq(t.sender.run('G.turn'), O, label + ': and on the sender');
    // a reload of the lagging screen rebuilds the same game from the log, its timers again held back
    const re = screen(SEATS.indexOf(O), setupFor(T), Object.assign({}, START, { type: 'resume', log: t.log.map((m) => ({ seq: m.seq, from: m.from, action: m.action })) }), true);
    re.run('ruCanApplyNow({})');
    eq(re.run('ruStateSig()'), t.sender.run('ruStateSig()'), label + ': a reloaded screen replays the log into the live state');
  }
}
console.log('casualty-lockstep-regressions: ' + checks + ' checks passed');
