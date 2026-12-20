'use strict';
// Big-Hand Switchdraw: during a player's own turn, the moment their hand holds 7+ cards while their Rank Zone is still
// Rank 0, they are offered to switchdraw the whole hand (once per game) — whatever put the cards there; any turn of the
// game; Action Cards in hand or not. A hand that reached 7+ on another player's turn is offered as its owner's turn begins.
// Constructed positions on the real engine, played on TWO screens (seat 1 and seat 2 of an online game) through the
// same relayed inputs; the screens must agree after every input. A third engine is the bot driver: the offer and its
// answers must be among the legal moves the bots choose from.
const assert = require('node:assert/strict');
const { createEngine } = require('./engine');
const { MATCH_CODE } = require('../../ai/match');
const moves = require('./moves');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));   // values from the engine's realm
const eq = (a, b, m) => { assert.deepEqual(plain(a), plain(b), m); checks++; };

// seat: the Phantom seat ('player' or 'ai'). hand / deck: card makers (engine code) for that seat, the Deck's top first.
function fixture(localSeat, seat, o) {
  const other = seat === 'player' ? 'ai' : 'player';
  const e = createEngine({ seed: 4417 });
  e.run(MATCH_CODE);
  e.run(`__H.start({seed:4417,mySeat:${localSeat === null ? 'null' : localSeat},spectator:${localSeat === null},
    seat0Class:'${seat === 'player' ? 'phantom' : 'deckstructive'}',seat1Class:'${seat === 'ai' ? 'phantom' : 'deckstructive'}',
    firstSeat:0,name0:'P1',name1:'P2',allowEvolutions:false,deltaDecks:{player:[],ai:[]}})`);
  e.settle(1000);
  e.run(`
    closeModal(); document.getElementById('picker-modal').classList.remove('open'); _modalQueue.length=0; SF=null; ruSettleReset();
    window._RUcq.length=0; window._RUcbusy=false;
    G.turn='${o.turn || other}'; G.phase='${o.phase || 'main'}'; G.mode='normal'; G.firstTurn=false;
    G.exchange=${o.exchange || 2}; G._turnNo=${o.turnNo || 3}; G._turnsCompletedBy={player:1,ai:1};
    ['player','ai'].forEach(function(w){
      var p=G[w]; p.hand=[]; p.bank=[]; p.discard=[]; p.deadzone=[]; p.cas=0; p.mp=30; p.actUsed=0; p._firstDrawDone=true;
      p.leftFlank=null; p.rightFlank=null; p.rearFlank=null;
      p.rankZone=mkNum({n:5,r:2,A:2,M:0,S:null,ca:true,st:'Basic'},p.class);
      p.deck=[]; for(var i=0;i<30;i++) p.deck.push(mkNum(CLASSLESS[1+(i%6)],'classless'));
    });
    var me=G['${seat}'], foe=G['${other}'];
    me.rankZone=${o.rank || "mkNum(ND.phantom[0],'phantom')"};
    me.hand=[${o.hand}];
    me.deck=[${o.deck || ''}].concat(me.deck);
    ${o.extra || ''}
    G._bigHandTestIds=me.hand.map(function(c){return c.id;});
    ruFieldWatch(); renderAll();`);
  e.settle(1000);
  return e;
}

function table(seat, o) {
  const engines = [fixture(0, seat, o), fixture(1, seat, o)];
  const driver = fixture(null, seat, o);
  moves.install(driver);
  const all = engines.concat([driver]);
  const t = {
    seat, other: seat === 'player' ? 'ai' : 'player', engines, driver,
    run(code) { const out = all.map((e) => e.run(code)); all.forEach((e) => e.settle(1000)); return out[0]; },
    pending() { return engines[0].run('__H.pending()'); },
    same(label) {
      const sigs = all.map((e) => e.run('ruStateSig()'));
      eq(sigs[1], sigs[0], label + ': seat-2 screen = seat-1 screen');
      eq(sigs[2], sigs[0], label + ': bot driver = seat-1 screen');
      const p = all.map((e) => JSON.stringify(e.run('__H.pending()')));
      eq(p[1], p[0], label + ': same pending decision on both screens'); eq(p[2], p[0], label + ': same pending decision for the driver');
      all.forEach((e) => eq(e.errors, [], label + ': no engine errors'));
    },
    apply(a, label) {
      all.forEach((e) => { e.run(`__H.apply(${JSON.stringify(a)})`); e.settle(1000); });
      t.same(label || JSON.stringify(a));
    },
    legal() { return driver.run(`__M.legal(${JSON.stringify(seat)})`); },
    hand() { return engines[0].run(`G['${seat}'].hand.map(function(c){return c.id;})`); },
  };
  t.same('fixture');
  return t;
}

// The offer is open, owned by the seat whose hand grew, on every screen: answered by that seat's own screen,
// mirrored on the other one, and offered to the bots as the legal inputs {modal,i}.
function expectOffer(t, n, label) {
  const d = t.pending();
  eq(d.kind, 'modal', label + ': a prompt is open ' + JSON.stringify(d));
  eq(d.title, 'Big-Hand Switchdraw', label + ': it is the Big-Hand Switchdraw offer');
  eq(d.owner, t.seat, label + ': it is the decision of the seat whose hand grew');
  eq(d.labels, ['Switchdraw Whole Hand (' + n + ')', 'Pass'], label + ': switch the whole hand, or pass');
  const ownIx = t.seat === 'player' ? 0 : 1;
  eq(t.engines[ownIx].run('!!document.getElementById("modal")._ruMirror'), false, label + ': the owner answers it on their own screen');
  eq(t.engines[1 - ownIx].run('!!document.getElementById("modal")._ruMirror'), true, label + ': the other screen mirrors it');
  const legal = t.legal().filter((a) => a.t === 'modal').map((a) => a.i).sort();
  eq(legal, [0, 1], label + ': both answers are legal bot moves');
  return d;
}
function noOffer(t, label) {
  const d = t.pending();
  ok(!(d.kind === 'modal' && d.title === 'Big-Hand Switchdraw'), label + ': no Big-Hand Switchdraw offer ' + JSON.stringify(d));
}
function endTurn(t) { t.apply({ t: 'end', s: t.other }, 'End Turn'); }

const NUMS = "mkNum(CLASSLESS[2],'classless'),mkNum(CLASSLESS[3],'classless'),mkNum(CLASSLESS[4],'classless'),mkNum(CLASSLESS[5],'classless')";

for (const seat of ['player', 'ai']) {
  // 1) The reported game: Phantom 0 in the Rank Zone, 5 cards (one an Action Card), Exchange 2, the Draw Phase's 2 cards
  //    make 7. The offer comes first; the optional Action switchdraw goes on afterwards with the NEW hand.
  {
    const t = table(seat, { hand: NUMS + ",mkAct('Plus')", deck: "mkNum(CLASSLESS[6],'classless'),mkNum(CLASSLESS[6],'classless'),mkNum(CLASSLESS[2],'classless'),mkNum(CLASSLESS[3],'classless'),mkAct('Plus')" });
    endTurn(t);
    eq(t.engines[0].run('[G.turn,G.phase]'), [seat, 'draw'], 'case 1: the Phantom seat is in its Draw Phase');
    eq(t.hand().length, 7, 'case 1: 5 + 2 = 7 cards');
    expectOffer(t, 7, 'case 1 (Draw Phase, Exchange 2, Action Card in hand)');
    const before = t.hand();
    t.apply({ t: 'modal', s: seat, i: 0 }, 'case 1 accept');
    const after = t.hand();
    eq(after.length, 7, 'case 1: 7 cards back');
    ok(after.every((id) => !before.includes(id)), 'case 1: every card is new');
    ok(t.engines[0].run(`G['${seat}'].deck.filter(function(c){return ${JSON.stringify(before)}.indexOf(c.id)>=0;}).length`) === 7, 'case 1: the old hand is in the Deck');
    eq(t.engines[0].run(`G['${seat}'].bigHandSwitchdrawUsed`), true, 'case 1: used');
    const d = t.pending();
    eq([d.kind, d.phase, d.mode], ['turn', 'draw', 'switchdraw'], 'case 1: the Draw Phase goes on to the optional switchdraw of the new hand');
    const act = t.engines[0].run(`G['${seat}'].hand.find(function(c){return c.type==='action';}).id`);
    t.apply({ t: 'sd', id: act, first: false, s: seat }, 'case 1 switch the new Action Card');
    eq(t.hand().length, 7, 'case 1: a switch keeps 7 cards');
    noOffer(t, 'case 1 (a 7-card hand that stays 7+ is not offered again)');
    t.apply({ t: 'sdDone', first: false, s: seat }, 'case 1 done');
    eq(t.engines[0].run('G.phase'), 'promotion', 'case 1: Promotion Phase');
    console.log(`PASS ${seat}: Phantom 0, 5 cards + Draw Phase 2 = 7 at Exchange 2 -> offer first, switch all 7, then the Action switchdraw`);
  }
  // 1b) The player's FIRST turn (5 cards before it): the offer, then the first-turn switchdraw of the NEW hand, whose
  //     Action Card must be switchdrawn.
  {
    const t = table(seat, { hand: NUMS + ",mkNum(CLASSLESS[6],'classless')", extra: 'me._firstDrawDone=false;',
      deck: "mkNum(CLASSLESS[6],'classless'),mkNum(CLASSLESS[6],'classless'),mkNum(CLASSLESS[2],'classless'),mkNum(CLASSLESS[3],'classless'),mkAct('Plus')" });
    endTurn(t);
    expectOffer(t, 7, 'case 1b (first turn)');
    t.apply({ t: 'modal', s: seat, i: 0 }, 'case 1b accept');
    const d = t.pending();
    eq([d.kind, d.phase, d.mode], ['turn', 'draw', 'switchdraw'], 'case 1b: the first-turn switchdraw of the new hand');
    eq(t.engines[0].run('!!G._sdFirst'), true, 'case 1b: first-turn rules');
    t.apply({ t: 'sdDone', first: true, s: seat }, 'case 1b Done refused while an Action Card must go');
    eq(t.engines[0].run('G.phase'), 'draw', 'case 1b: the new hand\'s Action Card must be switchdrawn first');
    const act = t.engines[0].run(`G['${seat}'].hand.find(function(c){return c.type==='action';}).id`);
    t.apply({ t: 'sd', id: act, first: true, s: seat }, 'case 1b switch the Action Card');
    if (t.engines[0].run('G.phase') === 'draw') t.apply({ t: 'sdDone', first: true, s: seat }, 'case 1b done');
    eq(t.engines[0].run('G.phase'), 'promotion', 'case 1b: Promotion Phase');
    console.log(`PASS ${seat}: first turn -> offer, then the mandatory first-turn switchdraw of the new hand`);
  }
  // 2) Pass keeps the hand; the Draw Phase's own switchdraw still follows.
  {
    const t = table(seat, { hand: NUMS + ",mkAct('Plus')" });
    endTurn(t);
    expectOffer(t, 7, 'case 2');
    const before = t.hand();
    t.apply({ t: 'modal', s: seat, i: 1 }, 'case 2 pass');
    eq(t.hand(), before, 'case 2: Pass keeps the hand');
    eq(t.engines[0].run(`!!G['${seat}'].bigHandSwitchdrawUsed`), false, 'case 2: not used');
    const d = t.pending();
    eq([d.kind, d.mode], ['turn', 'switchdraw'], 'case 2: the optional Action switchdraw follows');
    console.log(`PASS ${seat}: Pass keeps the hand and the Draw Phase switchdraw follows`);
  }
  // 3) No Action Card: the Draw Phase ends in the plain Draw Phase after the answer (and the offer still comes).
  {
    const t = table(seat, { hand: NUMS + ",mkNum(CLASSLESS[6],'classless')" });
    endTurn(t);
    expectOffer(t, 7, 'case 3');
    t.apply({ t: 'modal', s: seat, i: 0 }, 'case 3 accept');
    const d = t.pending();
    eq([d.kind, d.phase, d.mode], ['turn', 'draw', 'normal'], 'case 3: Draw Phase, ready to advance');
    t.apply({ t: 'adv', s: seat }, 'case 3 advance');
    eq(t.engines[0].run('G.phase'), 'promotion', 'case 3: Promotion Phase');
    console.log(`PASS ${seat}: no Action Card -> offer, then the Draw Phase completes normally`);
  }
  // 4) Not Rank 0: a Rank 2 Rank Zone gets no offer.
  {
    const t = table(seat, { hand: NUMS + ",mkNum(CLASSLESS[6],'classless')", rank: "mkNum({n:5,r:2,A:2,M:0,S:null,ca:true,st:'Basic'},'phantom')" });
    endTurn(t);
    eq(t.hand().length, 7, 'case 4: 7 cards');
    noOffer(t, 'case 4 (Rank 2)');
    console.log(`PASS ${seat}: a Rank Zone past Rank 0 gets no offer`);
  }
  // 5) An effect draw on the player's own turn (Draw Star: drop it and one card, draw 3): 6 -> 4 -> 7.
  //    The offer waits for the effect's own choice to be made, then opens.
  {
    const t = table(seat, { turn: seat, hand: NUMS + ",mkNum(CLASSLESS[6],'classless'),mkAct('Draw Star')" });
    eq(t.hand().length, 6, 'case 5: 6 cards');
    const ds = t.engines[0].run(`G['${seat}'].hand.find(function(c){return c.name==='Draw Star';}).id`);
    t.apply({ t: 'playAction', id: ds, s: seat }, 'case 5 play Draw Star');
    for (let k = 0; k < 6; k++) {
      const d = t.pending();
      if (d.kind === 'modal' && d.title === 'Big-Hand Switchdraw') break;
      if (d.kind === 'modal') { const i = d.labels.findIndex((x) => /Confirm|Activate|Use|Yes/.test(x)); t.apply({ t: 'modal', s: d.owner, i: i < 0 ? 0 : i }, 'case 5 Draw Star prompt'); continue; }
      if (d.kind === 'pick') { t.apply({ t: 'pick', s: d.owner, ix: [0], ids: [] }, 'case 5 Draw Star pick'); continue; }
      break;
    }
    eq(t.hand().length, 7, 'case 5: 4 + 3 = 7 cards');
    expectOffer(t, 7, 'case 5 (own-turn effect draw)');
    t.apply({ t: 'modal', s: seat, i: 0 }, 'case 5 accept');
    eq(t.engines[0].run(`G['${seat}'].bigHandSwitchdrawUsed`), true, 'case 5: used');
    console.log(`PASS ${seat}: an own-turn effect draw (Draw Star) to 7 -> offer once the effect has resolved`);
  }
  // 6) The OPPONENT's effect on the opponent's turn (Deckstructive 4: all players draw 3): 4 -> 7. No offer on the
  //    opponent's turn; it comes the moment this seat's own turn begins (after its Draw Phase's 2 cards: 9).
  {
    const t = table(seat, { hand: "mkNum(CLASSLESS[2],'classless'),mkNum(CLASSLESS[3],'classless'),mkNum(CLASSLESS[4],'classless'),mkNum(CLASSLESS[5],'classless')",
      extra: "foe.hand=[mkNum(ND.deckstructive.find(function(c){return c.n===4;}),'deckstructive'),mkNum({n:6,r:2,A:2,M:0,S:null,ca:true,st:'Basic'},'deckstructive')];" });
    const d4 = t.engines[0].run(`G['${t.other}'].hand[0].id`);
    t.apply({ t: 'startSkill', source: 'hand', id: d4, s: t.other }, 'case 6 Deckstructive 4');
    for (let k = 0; k < 8; k++) {
      const d = t.pending();
      if (d.kind === 'modal' && d.title === 'Big-Hand Switchdraw') break;
      if (d.kind === 'modal') { const i = d.labels.findIndex((x) => /Confirm|Activate|Use|Yes|Pay|Skill/.test(x)); t.apply({ t: 'modal', s: d.owner, i: i < 0 ? 0 : i }, 'case 6 skill prompt'); continue; }
      if (d.kind === 'pick') { t.apply({ t: 'pick', s: d.owner, ix: [0], ids: [] }, 'case 6 skill pick'); continue; }
      break;
    }
    eq(t.engines[0].run('G.turn'), t.other, 'case 6: still the opponent\'s turn');
    eq(t.hand().length, 7, 'case 6: 4 + 3 = 7 cards');
    noOffer(t, 'case 6 (7 cards on the opponent\'s turn: not offered there)');
    t.apply({ t: 'end', s: t.other }, 'case 6 the opponent ends its turn');
    eq(t.engines[0].run('[G.turn,G.phase]'), [seat, 'draw'], 'case 6: this seat\'s Draw Phase');
    eq(t.hand().length, 9, 'case 6: 7 + 2 = 9 cards');
    expectOffer(t, 9, 'case 6 (offered as the own turn begins)');
    t.apply({ t: 'modal', s: seat, i: 1 }, 'case 6 pass');
    // a Pass stands for the rest of the turn while the hand only grows
    t.run(`draw('${seat}',1); renderAll();`);
    noOffer(t, 'case 6 (Pass stands for this turn: 9 -> 10)');
    // back to 6 and past 6 again in the same turn: a new offer
    t.run(`for(var i=0;i<4;i++)G['${seat}'].discard.push(G['${seat}'].hand.pop()); window.ruBigHandWatch();`);
    eq(t.hand().length, 6, 'case 6: back to 6');
    t.run(`draw('${seat}',1);`);
    expectOffer(t, 7, 'case 6 (6 -> 7 again in the same turn)');
    t.apply({ t: 'modal', s: seat, i: 0 }, 'case 6 accept');
    eq(t.engines[0].run(`G['${seat}'].bigHandSwitchdrawUsed`), true, 'case 6: used');
    // used: once per game
    t.run(`G['${seat}'].discard.push(G['${seat}'].hand.pop()); window.ruBigHandWatch(); draw('${seat}',1);`);
    noOffer(t, 'case 6 (once per game)');
    console.log(`PASS ${seat}: 7 cards from the opponent's effect (Deckstructive 4) -> no offer on their turn, offered as this seat's turn begins; Pass stands for the turn; 6 -> 7 again is a new offer; once per game`);
  }
  // 7) Pass with 7+ in hand: at the player's NEXT turn it is offered again (it is once per game, not once per hand).
  {
    const t = table(seat, { hand: NUMS + ",mkNum(CLASSLESS[6],'classless')" });
    endTurn(t);
    expectOffer(t, 7, 'case 7');
    t.apply({ t: 'modal', s: seat, i: 1 }, 'case 7 pass');
    t.apply({ t: 'adv', s: seat }, 'case 7 to Promotion');
    t.apply({ t: 'end', s: seat }, 'case 7 end own turn');
    noOffer(t, 'case 7 (the opponent\'s turn)');
    t.apply({ t: 'adv', s: t.other }, 'case 7 opponent to Promotion');
    t.apply({ t: 'end', s: t.other }, 'case 7 opponent ends its turn');
    eq(t.engines[0].run('[G.turn,G.phase]'), [seat, 'draw'], 'case 7: own turn again');
    expectOffer(t, 9, 'case 7 (next own turn, still 7+ at Rank 0)');
    console.log(`PASS ${seat}: a passed offer comes back at the player's next turn while the hand is still 7+ at Rank 0`);
  }
}
// 8) Every seat of every multi-seat table (1v1v1, Royale, Tag, Team): a draw on another seat's turn takes a seat's hand
//    6 -> 7: no offer then; that seat's own offer comes as its turn begins. Seats past Rank 0 at the table get none.
{
  const { newMatch } = require('./match');
  const TABLES = { '1v1v1': ['player', 'ai', 'ai2'], royale4: ['player', 'ai2', 'ai3', 'ai'], tag2v2: ['player', 'ai2', 'ai3', 'ai'], team2v2: ['player', 'ai2', 'ai3', 'ai'] };
  let n = 0;
  for (const mode of Object.keys(TABLES)) {
    for (const w of TABLES[mode]) {
      const classes = {}; TABLES[mode].forEach((s) => { classes[s] = 'phantom'; });
      const m = newMatch({ seed: 91, mode, order: TABLES[mode], classes }), e = m.eng;
      moves.install(e);
      e.run(`closeModal();document.getElementById('picker-modal').classList.remove('open');SF=null;ruSettleReset();
        G.phase='main';G.mode='normal';G._turnNo=5;G.firstTurn=false;G.exchange=2;
        for(const s of G.sideOrder){const p=G[s];p.hand=[];p.bank=[];p.leftFlank=null;p.rightFlank=null;p.deadzone=[];p.discard=[];p.cas=0;p.mp=50;p.actUsed=0;p._firstDrawDone=true;
          p.rankZone=mkNum({n:5,r:2,A:2,M:0,S:null,ca:true,st:'Basic'},'phantom');
          p.deck=Array.from({length:24},()=>mkNum(CLASSLESS[1],'classless'));
          p.hand=Array.from({length:6},()=>mkNum(CLASSLESS[2],'classless'));}
        window.bw=${JSON.stringify(w)};G.turn=G.sideOrder.find(s=>s!==bw);
        G[bw].rankZone=mkNum(ND.phantom[0],'phantom');
        ruFieldWatch();renderAll();`);
      e.settle(10000);
      e.run(`G.sideOrder.forEach(function(s){draw(s,1);});renderAll();`);
      e.settle(10000);
      let d = e.run('__M.decider()');
      ok(d.kind !== 'modal', `${mode} ${w}: no offer on ${e.run('G.turn')}'s turn ` + JSON.stringify(d));
      for (let k = 0; k < 20 && !(d.kind === 'modal' || e.run('G.turn') === w && e.run('G.phase') !== 'draw'); k++) {
        const tn = e.run('G.turn');
        m.apply(e.run('G.phase') === 'draw' ? { t: 'adv', s: tn } : { t: 'end', s: tn });
        d = e.run('__M.decider()');
      }
      eq([d.kind, d.seat, d.title, e.run('G.turn'), e.run('G.phase')], ['modal', w, 'Big-Hand Switchdraw', w, 'draw'], `${mode} ${w}: ${w}'s own offer as its turn begins`);
      eq(e.run('G[bw].hand.length'), 9, `${mode} ${w}: 6 + 1 + 2 cards`);
      m.apply({ t: 'modal', s: w, i: 0 });
      eq(e.run('G[bw].bigHandSwitchdrawUsed'), true, `${mode} ${w}: switched`);
      const after = e.run('__M.decider()');
      ok(!(after.kind === 'modal' && after.title === 'Big-Hand Switchdraw'), `${mode} ${w}: no further offer ` + JSON.stringify(after));
      eq(e.errors, [], `${mode} ${w}: no engine errors`);
      n++;
    }
  }
  console.log(`PASS 1v1v1 / Royale / Tag / Team: no offer on another seat's turn, each seat's own offer as its turn begins (${n} seat cases)`);
}
console.log(`PASS big-hand switchdraw: ${checks} checks`);
