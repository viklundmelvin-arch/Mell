'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Room } = require('../game/room');

// Kortlek med bestämd ordning. Utdelning: spelare i tur, dealer öppet, spelare igen, dealer dolt.
class FixedShoe {
  constructor(s) { this.cards = s.split(' '); this.id = 1; this.shuffles = 0; this.low = false; }
  shuffle() { this.shuffles++; }
  needsShuffle() { return this.low; }
  draw() {
    assert.ok(this.cards.length, 'testkortleken tog slut');
    return { rank: this.cards.shift(), suit: 'S', id: this.id++ };
  }
}

function setup(t, cards, count = 2) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const room = new Room({ code: 'TEST', shoe: new FixedShoe(cards), stakes: { min: 10, max: 500, side: 100, buyIn: 1000 } });
  const p = ['Anna', 'Bo', 'Cia', 'Dan', 'Eva', 'Fia'].slice(0, count).map((n) => room.join(n));
  // Hoppar fram i små steg så att kedjade timers hinner med
  const tick = (ms) => { for (let i = 0; i < ms; i += 20) t.mock.timers.tick(20); };
  const until = (phase) => {
    for (let i = 0; i < 3000 && room.phase !== phase; i++) t.mock.timers.tick(20);
    assert.equal(room.phase, phase);
  };
  const act = (m, a) => {
    room.act(m.id, a, room.seq);
    while (room.busy) t.mock.timers.tick(20);
  };
  const go = (...bets) => { p.forEach((m, i) => room.bet(m.id, bets[i] ?? 100)); };
  return { room, p, tick, until, act, go };
}

test('vanlig runda med vinst och förlust', (t) => {
  const { room, p, until, act, go } = setup(t, '10 10 9 9 7 9');
  room.start(p[0].id);
  go(100, 200);
  until('playing');
  assert.equal(room.turn.playerId, p[0].id);
  assert.throws(() => act(p[1], 'stand'), /your turn/);
  act(p[0], 'stand');
  act(p[1], 'stand');
  until('results');
  assert.deepEqual(p.map((m) => m.balance), [1100, 800]);
});

test('dolda kortet lämnar aldrig servern i förväg', (t) => {
  const { room, p, until, act, go } = setup(t, '10 10 9 9 7 9');
  room.start(p[0].id);
  go();
  until('playing');
  const v = room.view(p[0].id);
  assert.deepEqual(Object.keys(v.dealer.cards[1]).sort(), ['hidden', 'id']);
  assert.equal(v.dealer.value, 9);
  assert.ok(!JSON.stringify(v).includes(p[1].token));
  act(p[0], 'stand');
  act(p[1], 'stand');
  until('results');
  assert.equal(room.view(p[0].id).dealer.cards[1].rank, '9');
});

test('dealerns blackjack avslutar rundan direkt', (t) => {
  const { room, p, until, go } = setup(t, 'A 10 A K 9 K');
  room.start(p[0].id);
  go();
  until('dealer');
  assert.equal(room.turn, null);
  until('results');
  assert.deepEqual(p.map((m) => m.balance), [1000, 900]);
});

test('spelarens blackjack hoppar över turen och ger 3:2', (t) => {
  const { room, p, until, act, go } = setup(t, 'A 10 9 K 9 9');
  room.start(p[0].id);
  go(10, 10);
  until('playing');
  assert.equal(room.turn.playerId, p[1].id);
  act(p[1], 'stand');
  until('results');
  assert.equal(p[0].balance, 1015);
});

test('dubbling ger exakt ett kort och dubbel insats', (t) => {
  const { room, p, until, act, go } = setup(t, '5 10 9 6 9 9 10');
  room.start(p[0].id);
  go();
  until('playing');
  act(p[0], 'double');
  assert.equal(p[0].hands[0].cards.length, 3);
  assert.equal(p[0].balance, 800);
  assert.equal(room.turn.playerId, p[1].id);
  act(p[1], 'stand');
  until('results');
  assert.equal(p[0].balance, 1200);
});

test('delning ger två händer, dubbling efter delning men ingen ny delning', (t) => {
  // Anna 8 8 -> delar till 8+8 och 8+3
  const { room, p, until, act, go } = setup(t, '8 10 9 8 9 9 8 3 10');
  room.start(p[0].id);
  go();
  until('playing');
  assert.ok(room.view(p[0].id).actions.includes('split'));
  act(p[0], 'split');
  assert.equal(p[0].hands.length, 2);
  assert.ok(!room.view(p[0].id).actions.includes('split'));
  assert.throws(() => act(p[0], 'split'), /not allowed/);
  act(p[0], 'stand');
  assert.equal(room.turn.handIndex, 1);
  act(p[0], 'double'); // 8+3+10 = 21
  act(p[1], 'stand');
  until('results');
  // -100 på första handen (16 mot 18), +200 på den andra
  assert.equal(p[0].balance, 1100);
});

test('delade ess får ett kort var och räknas inte som blackjack', (t) => {
  const { room, p, until, act, go } = setup(t, 'A 10 9 A 9 9 K 5');
  room.start(p[0].id);
  go();
  until('playing');
  act(p[0], 'split');
  assert.equal(room.turn.playerId, p[1].id, 'turen går vidare direkt');
  act(p[1], 'stand');
  until('results');
  assert.deepEqual(p[0].hands.map((h) => h.result.net), [100, -100]);
});

test('dealern drar inte när alla gått över', (t) => {
  const { room, p, until, act, go } = setup(t, '10 10 6 6 6 10 K K');
  room.start(p[0].id);
  go();
  until('playing');
  act(p[0], 'hit');
  act(p[1], 'hit');
  until('results');
  assert.equal(room.dealer.cards.length, 2);
  assert.deepEqual(p.map((m) => m.balance), [900, 900]);
});

test('utan val blir insatsen 10 och beslutet Stanna', (t) => {
  const { room, p, tick, until } = setup(t, '10 10 9 6 7 9');
  room.start(p[0].id);
  tick(19900);
  assert.equal(room.phase, 'betting');
  until('playing');
  assert.deepEqual(p.map((m) => m.bet), [10, 10]);
  tick(19900);
  assert.equal(room.turn.playerId, p[0].id);
  tick(200);
  assert.equal(room.turn.playerId, p[1].id);
  until('results');
  assert.equal(p[0].hands[0].cards.length, 2);
});

test('dubbelklick på samma beslut räknas en gång', (t) => {
  const { room, p, until, go } = setup(t, '2 10 9 3 9 9 4 5');
  room.start(p[0].id);
  go();
  until('playing');
  const seq = room.seq;
  room.act(p[0].id, 'hit', seq);
  room.act(p[0].id, 'hit', seq);
  assert.equal(p[0].hands[0].cards.length, 3);
});

test('korten delas alltid ut i samma ordning, från höger', (t) => {
  const { room, p, until, act, go } = setup(t, Array(4).fill('10 10 10 9 9 9 9 9').join(' '), 3);
  room.start(p[0].id);
  const starters = [];
  for (let i = 0; i < 4; i++) {
    go(10, 10, 10);
    until('playing');
    starters.push(room.get(room.turn.playerId).name);
    while (room.phase === 'playing') act(room.get(room.turn.playerId), 'stand');
    until('betting');
  }
  assert.deepEqual(starters, ['Anna', 'Anna', 'Anna', 'Anna']);
});

test('spelare utan marker åker ut och matchen slutar när alla är ute', (t) => {
  const { room, p, until, act } = setup(t, '10 10 10 7 7 10 10 10 7 10');
  room.start(p[0].id);
  p[0].balance = 100;
  p[1].balance = 200;
  room.bet(p[0].id, 100);
  room.bet(p[1].id, 100);
  until('playing');
  act(p[0], 'stand');
  act(p[1], 'stand');
  until('betting');
  assert.ok(p[0].out);
  assert.throws(() => room.bet(p[0].id, 10), /cannot bet/);
  room.bet(p[1].id, 100);
  until('playing');
  act(p[1], 'stand');
  until('finished');
  assert.equal(room.round, 2);
  assert.deepEqual(room.standings().map((s) => [s.name, s.place]), [['Bo', 1], ['Anna', 2]]);
});

test('matchen slutar efter sista rundan och kan spelas igen', (t) => {
  const { room, p, until, act, go } = setup(t, Array(5).fill('10 10 10 9 9 9').join(' '));
  room.setRounds(p[0].id, 5);
  assert.throws(() => room.setRounds(p[0].id, 7));
  assert.throws(() => room.start(p[1].id), /host/);
  room.start(p[0].id);
  const late = room.join('Cia');
  assert.equal(late.playing, false);
  for (let i = 0; i < 5; i++) {
    go(10, 10);
    until('playing');
    while (room.phase === 'playing') act(room.get(room.turn.playerId), 'stand');
    until(i < 4 ? 'betting' : 'finished');
  }
  assert.ok(room.standings().every((s) => s.place === 1), 'lika saldo delar plats');
  room.playAgain(p[0].id);
  room.start(p[0].id);
  assert.ok(late.playing, 'åskådaren är med i nästa match');
});

test('frånkopplad spelare får 10 i insats, stannar och behåller saldot', (t) => {
  const { room, p, tick, until, act } = setup(t, '10 10 9 6 7 9');
  room.start(p[0].id);
  room.disconnect(p[0].id);
  room.bet(p[1].id, 50);
  assert.equal(room.phase, 'betting', 'kort avbrott ger en chans att komma tillbaka');
  tick(4100);
  assert.equal(p[0].bet, 10);
  until('playing');
  assert.equal(room.turn.playerId, p[0].id);
  tick(1300);
  assert.equal(room.turn.playerId, p[1].id);
  room.reconnect(p[0].id);
  assert.equal(p[0].balance, 990);
  act(p[1], 'stand');
  until('results');
});

test('sidomladdning mitt i turen behåller turen och tiden', (t) => {
  const { room, p, tick, until, act, go } = setup(t, '10 10 9 6 7 9 2');
  room.start(p[0].id);
  go();
  until('playing');
  tick(5000);
  room.disconnect(p[0].id);
  tick(2000);
  room.reconnect(p[0].id);
  assert.equal(room.view(p[0].id).remaining, 13000);
  act(p[0], 'hit');
  assert.equal(p[0].hands[0].cards.length, 3);
});

test('ny värd när värden lämnar eller är borta länge', (t) => {
  const { room, p, tick } = setup(t, '', 3);
  room.leave(p[0].id);
  assert.equal(room.hostId, p[1].id);
  room.disconnect(p[1].id);
  tick(10000);
  assert.equal(room.hostId, p[1].id);
  tick(21000);
  assert.equal(room.hostId, p[2].id);
});

test('spelare som lämnar mitt i rundan stoppar inte spelet', (t) => {
  const { room, p, until } = setup(t, '10 10 9 6 7 9');
  room.start(p[0].id);
  p.forEach((m) => room.bet(m.id, 10));
  until('playing');
  room.leave(p[0].id);
  until('results');
  until('betting');
  assert.deepEqual(room.members.map((m) => m.name), ['Bo']);
  room.leave(p[1].id);
  assert.ok(room.isEmpty());
});

test('namn och antal spelare kontrolleras', (t) => {
  const { room } = setup(t, '', 2);
  for (const bad of ['', '   ', 'a'.repeat(13), null, 5]) assert.throws(() => room.join(bad));
  assert.throws(() => room.join(' anna '), /taken/);
  ['Cia', 'Dan', 'Eva', 'Åke Öberg 12'].forEach((n) => room.join(n));
  assert.throws(() => room.join('Gun'), /full/);
});

test('kortleken blandas bara om före en ny runda', (t) => {
  const { room, p } = setup(t, '');
  room.shoe.low = true;
  room.start(p[0].id);
  assert.equal(room.shoe.shuffles, 2); // vid matchstart och före rundan
  assert.ok(room.view(p[0].id).reshuffled);
});

test('1v1 tar två spelare och resten tittar på', (t) => {
  const { room, p } = setup(t, '', 3);
  assert.throws(() => room.setMode(p[1].id, 2), /host/);
  assert.throws(() => room.setMode(p[0].id, 7), /mode/);
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  assert.deepEqual(p.map((m) => m.playing), [true, true, false]);
  assert.throws(() => room.bet(p[2].id, 10), /cannot bet/);
  assert.equal(room.standings().length, 2);
});

test('1v1v1 startar bara med tre anslutna', (t) => {
  const { room, p } = setup(t, '', 3);
  room.setMode(p[0].id, 3);
  room.disconnect(p[2].id);
  assert.throws(() => room.start(p[0].id), /least 3/);
  room.reconnect(p[2].id);
  room.start(p[0].id);
  assert.ok(p.every((m) => m.playing));
});

const chips = (room) => room.members.filter((m) => m.playing).reduce((s, m) => s + m.balance, 0);

test('1v1: en är dealer, den andra spelar, och rollerna byts varje runda', (t) => {
  // Runda 1: Anna dealer, Bo får 19 mot 18. Runda 2: Bo dealer, Anna får 17 mot 20.
  const { room, p, until, act } = setup(t, '10 10 9 8 10 10 7 10');
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  assert.equal(room.bankId, p[0].id);
  assert.throws(() => room.bet(p[0].id, 10), /dealer/);
  room.bet(p[1].id, 100);
  until('playing');
  assert.equal(room.turn.playerId, p[1].id);
  act(p[1], 'stand');
  until('results');
  assert.deepEqual(p.map((m) => m.balance), [900, 1100]);
  assert.deepEqual(p.map((m) => m.roundNet), [-100, 100]);
  until('betting');
  assert.equal(room.bankId, p[1].id);
  room.bet(p[0].id, 50);
  until('playing');
  act(p[0], 'stand');
  until('results');
  assert.deepEqual(p.map((m) => m.balance), [850, 1150]);
  assert.equal(chips(room), 2000);
});

test('1v1: dealern trycker själv, andra kan inte', (t) => {
  const { room, p } = setup(t, '10 10 9 8');
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  room.bet(p[1].id, 100);
  assert.deepEqual(room.view(p[0].id).prompt, { type: 'deal', mine: true });
  assert.equal(room.view(p[1].id).prompt.mine, false);
  assert.throws(() => room.dealerAct(p[1].id), /not the dealer/);
  room.dealerAct(p[0].id);
  assert.equal(room.prompt, null);
  assert.equal(p[1].hands[0].cards.length, 1);
});

test('1v1: insatsen begränsas av dealerns marker och matchen slutar när en är slut', (t) => {
  const { room, p, until, act } = setup(t, '10 10 9 8');
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  p[0].balance = 100;
  assert.throws(() => room.bet(p[1].id, 200), /Invalid bet/);
  room.bet(p[1].id, 100);
  until('playing');
  act(p[1], 'stand');
  until('finished');
  assert.ok(p[0].out);
  assert.equal(room.standings()[0].name, 'Bo');
});

test('1v1: vinsten kan aldrig bli större än dealerns marker', (t) => {
  const { room, p, until } = setup(t, 'A 10 K 8');
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  p[0].balance = 100;
  room.bet(p[1].id, 100);
  until('results');
  assert.deepEqual(p.map((m) => m.balance), [0, 1100]);
});

test('1v1: dealern som lämnar under insatserna ger pengarna tillbaka', (t) => {
  const { room, p } = setup(t, '', 3);
  room.setMode(p[0].id, 3);
  room.start(p[0].id);
  room.bet(p[1].id, 100, 10, 0);
  room.leave(p[0].id);
  assert.equal(room.phase, 'betting');
  assert.equal(room.round, 1);
  assert.equal(room.bankId, p[1].id);
  assert.deepEqual([p[1].balance, p[2].balance], [1000, 1000]);
  room.leave(p[1].id);
  assert.equal(room.phase, 'finished');
});

test('sidospel betalas ut direkt efter utdelningen', (t) => {
  // Alla kort är spader: Anna 8 8 och dealern 8 ger perfekt par och triss i färg. Bo missar paret.
  const { room, p, until } = setup(t, '8 10 8 8 9 10');
  room.start(p[0].id);
  assert.throws(() => room.bet(p[0].id, 100, 110, 0), /side bet/);
  assert.throws(() => room.bet(p[0].id, 500, 5, 0), /side bet/);
  room.bet(p[0].id, 100, 10, 10);
  room.bet(p[1].id, 100, 20, 0);
  assert.equal(p[0].balance, 880);
  until('side');
  assert.deepEqual(p[0].sideResults.map((r) => [r.name, r.net]), [['Perfect pair', 250], ['Suited trips', 1000]]);
  assert.deepEqual(p[1].sideResults.map((r) => [r.name, r.net]), [[null, -20]]);
  assert.deepEqual(p.map((m) => m.balance), [2150, 880]);
  until('playing');
});

test('sidospelen betalas av dealern i 1v1', (t) => {
  const { room, p, until } = setup(t, '8 10 8 9');
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  room.bet(p[1].id, 100, 10, 10);
  until('playing');
  // Paret ger +250 och färgen +50 (alla testkort är spader). Bo har 100 kvar på bordet.
  assert.deepEqual(p.map((m) => m.balance), [700, 1200]);
});

test('husets dealer byts ut då och då men inte varje runda', (t) => {
  const { room, p, until } = setup(t, Array(20).fill('10 10 10 9 9 9').join(' '));
  room.setRounds(p[0].id, 20);
  room.start(p[0].id);
  const names = [];
  for (let i = 0; i < 20; i++) {
    names.push(room.view(p[0].id).dealer.name);
    p.forEach((m) => room.bet(m.id, 10));
    until('playing');
    while (room.phase === 'playing') room.act(room.turn.playerId, 'stand', room.seq);
    until(i < 19 ? 'betting' : 'finished');
  }
  const changes = names.filter((n, i) => i && n !== names[i - 1]).length;
  assert.ok(changes >= 3 && changes <= 6, String(names));
});

test('namn och avatar kan ändras men inte till ett upptaget namn', (t) => {
  const { room, p } = setup(t, '');
  room.setProfile(p[0].id, 'Mellster', { hair: 3, hat: 99, skin: '<script>' });
  assert.equal(p[0].name, 'Mellster');
  assert.equal(p[0].avatar.hair, 3);
  assert.equal(p[0].avatar.hat, 0);
  assert.equal(p[0].avatar.skin, 0);
  assert.throws(() => room.setProfile(p[0].id, 'bo', {}), /taken/);
  room.setProfile(p[0].id, 'MELLSTER', {});
});

test('split: paret delas isär och får sedan ett kort i taget', (t) => {
  const { room, p, tick, until, go } = setup(t, '8 10 9 8 9 9 8 3 10');
  room.start(p[0].id);
  go();
  until('playing');
  room.act(p[0].id, 'split', room.seq);
  const sizes = () => p[0].hands.map((h) => h.cards.length);
  assert.deepEqual(sizes(), [1, 1]);
  assert.deepEqual(room.view(p[0].id).actions, []);
  tick(900);
  assert.deepEqual(sizes(), [2, 1]);
  tick(1000);
  assert.deepEqual(sizes(), [2, 1], 'samma takt som i utdelningen');
  tick(300);
  assert.deepEqual(sizes(), [2, 2]);
  tick(1600);
  assert.equal(room.turn.handIndex, 0);
  assert.ok(room.view(p[0].id).actions.includes('hit'));
});

test('rebuy: flera gånger, och inköpen räknas av i topplistan', (t) => {
  const { room, p, until, act } = setup(t, Array(4).fill('10 10 10 7 9 10').join(' '));
  room.start(p[0].id);
  for (let i = 1; i <= 2; i++) {
    if (i === 1) assert.throws(() => room.rebuy(p[0].id), /cannot rebuy/);
    p[0].balance = 100;
    room.bet(p[0].id, 100);
    room.bet(p[1].id, 10);
    until('playing');
    act(p[0], 'stand');
    act(p[1], 'stand');
    until('results');
    assert.ok(p[0].out);
    assert.equal(room.view(p[0].id).rebuy.cost, 1000);
    assert.equal(room.view(p[1].id).rebuy, null);
    room.rebuy(p[0].id);
    assert.throws(() => room.rebuy(p[0].id), /cannot rebuy/);
    until('betting');
    assert.equal(p[0].out, false);
    assert.equal(p[0].balance, 1000);
    assert.equal(p[0].rebuys, i);
  }
  const [first, second] = room.standings();
  assert.equal(first.name, 'Bo');
  assert.equal(second.net, -2000);
});

test('rebuy går också mitt i nästa runda och gäller från rundan efter', (t) => {
  const { room, p, until, act } = setup(t, '10 10 10 7 9 10 10 10 9 9');
  room.start(p[0].id);
  p[0].balance = 100;
  room.bet(p[0].id, 100);
  room.bet(p[1].id, 10);
  until('playing');
  act(p[0], 'stand');
  act(p[1], 'stand');
  until('betting');
  assert.equal(p[0].hands.length, 0, 'gamla kort ligger inte kvar');
  assert.equal(room.standings().find((x) => x.name === 'Anna').chips, 0);
  room.bet(p[1].id, 10);
  until('playing');
  room.rebuy(p[0].id);
  assert.ok(p[0].out);
  act(p[1], 'stand');
  until('betting');
  assert.equal(p[0].out, false);
});

test('duell: bordet väntar på rebuy, och nej tack avslutar', (t) => {
  const { room, p, until, act } = setup(t, '10 10 9 8 10 10 7 10');
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  p[0].balance = 100;
  room.bet(p[1].id, 100);
  until('playing');
  act(p[1], 'stand');
  until('rebuy');
  assert.deepEqual(room.view(p[0].id).rebuy, { cost: 1000, canPass: true });
  room.rebuy(p[0].id);
  assert.equal(room.phase, 'betting');
  p[0].balance = 100;
  room.bet(p[0].id, 100);
  until('playing');
  act(p[0], 'stand');
  until('rebuy');
  room.sitOut(p[0].id);
  assert.equal(room.phase, 'finished');
  assert.equal(room.standings()[0].name, 'Bo');
});

test('nivåer styr inköp, insatser och sidospel', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const room = new Room({ code: 'TEST' });
  const [a, b] = ['Anna', 'Bo'].map((n) => room.join(n));
  assert.throws(() => room.setStakes(b.id, 2), /host/);
  assert.throws(() => room.setStakes(a.id, 9), /stakes/);
  room.setStakes(a.id, 2);
  room.start(a.id);
  assert.equal(a.balance, 100000);
  assert.throws(() => room.bet(a.id, 500), /Invalid bet/);
  assert.throws(() => room.bet(a.id, 11000), /Invalid bet/);
  assert.throws(() => room.bet(a.id, 1000, 100), /side bet/);
  room.bet(a.id, 10000, 1000, 0);
  assert.equal(a.balance, 89000);
  room.leave(b.id);
});

// Spelar en turnering med riktig kortlek och slumpade insatser
function tournament(t, count, hook = () => {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const room = new Room({ code: 'TEST' });
  const p = ['Anna', 'Bo', 'Cia', 'Dan', 'Eva', 'Fia'].slice(0, count).map((n) => room.join(n));
  room.setMode(p[0].id, 1);
  room.start(p[0].id);
  const log = [];
  let before = '';
  for (let i = 0; i < 60000 && room.phase !== 'finished'; i++) {
    if (room.phase !== before) {
      before = room.phase;
      if (before === 'stage') log.push({ stage: room.stage, left: room.alive().length, final: room.final, stacks: room.alive().map((m) => m.balance), hands: 0 });
      if (before === 'dealing') log.at(-1).hands++;
      hook(room, log, p);
    }
    if (room.phase === 'betting' && !room.final) {
      for (const m of room.bettors()) if (!m.bet && room.phase === 'betting') room.bet(m.id, room.stakes.min * (1 + (room.round * 3 + m.seat) % Math.max(1, room.betMax(m) / room.stakes.min)));
    }
    if (room.prompt) room.runPrompt();
    if (room.phase === 'playing' && !room.busy) room.act(room.turn.playerId, 'stand', room.seq);
    t.mock.timers.tick(100);
  }
  assert.equal(room.phase, 'finished');
  return { room, p, log };
}

test('turnering: en åker ut var femte runda, staplarna växer och finalen är bäst av 3', (t) => {
  const { room, log } = tournament(t, 5);
  assert.deepEqual(log.map((x) => x.left), [5, 4, 3, 2]);
  assert.deepEqual(log.map((x) => x.stacks[0]), [1000, 10000, 100000, 1000000]);
  assert.ok(log.every((x) => new Set(x.stacks).size === 1), 'alla börjar lika');
  assert.ok(log.slice(0, 3).every((x) => x.hands >= 5 && x.hands <= 8), JSON.stringify(log));
  assert.deepEqual(log.map((x) => x.final), [false, false, false, true]);
  const list = room.standings();
  assert.deepEqual(list.map((x) => x.place), [1, 2, 3, 4, 5]);
  assert.equal(list[0].wins, 2);
  assert.ok(list[1].wins < 2);
  assert.deepEqual(list.slice(2).map((x) => x.eliminated), [3, 2, 1]);
});

test('turnering: två spelare går direkt till finalen, och rollerna byts', (t) => {
  const banks = [];
  const { room, log } = tournament(t, 2, (r) => { if (r.phase === 'dealing') banks.push(r.bankId); });
  assert.equal(log.length, 1);
  assert.ok(log[0].final && log[0].hands >= 2);
  assert.notEqual(banks[0], banks[1]);
  assert.equal(Math.max(...room.standings().map((x) => x.wins)), 2);
});

test('turnering: lämnar någon så att två är kvar blir det final direkt', (t) => {
  const { log } = tournament(t, 3, (r, l, p) => { if (r.phase === 'betting' && r.round === 2 && !r.final && r.members.length === 3) r.leave(p[1].id); });
  assert.deepEqual(log.map((x) => x.left), [3, 2]);
  assert.ok(log[0].hands < 5);
});

test('turnering: lämnar motståndaren i finalen vinner den som är kvar', (t) => {
  const { room, p } = tournament(t, 2, (r, l, q) => { if (r.phase === 'playing') r.leave(q[0].id); });
  assert.deepEqual(room.standings().map((x) => x.name), [p[1].name]);
});

test('en drink kostar marker, gör en yr och räknas inte som en förlorad hand', (t) => {
  const { room, p, until, act, go, tick } = setup(t, '10 10 10 9 9 9');
  assert.throws(() => room.drink(p[0].id, 'beer'), /closed/);
  room.start(p[0].id);
  assert.throws(() => room.drink(p[0].id, 'rom'), /menu/);
  room.drink(p[0].id, 'martini');
  assert.equal(p[0].balance, 950);
  assert.equal(p[0].tipsy, 2);
  assert.throws(() => room.drink(p[0].id, 'beer'), /One at a time/);
  tick(2600);
  room.drink(p[0].id, 'espresso');
  assert.equal(p[0].tipsy, 0);
  assert.equal(room.view(p[1].id).players[0].glass, 'espresso');
  go(100, 100);
  until('playing');
  act(p[0], 'stand');
  act(p[1], 'stand');
  until('results');
  assert.equal(p[0].roundNet, 0);
  assert.equal(p[0].stats.lost, 0);
  assert.equal(room.net(p[0]), -60);
});

test('bartendern säger stopp och man kan inte dricka upp sin sista insats', (t) => {
  const { room, p, tick } = setup(t, '10 10 9 9 9 9');
  room.t.bet = 1e6;
  room.start(p[0].id);
  for (let i = 0; i < 3; i++) { room.drink(p[0].id, 'whiskey'); tick(2600); }
  assert.throws(() => room.drink(p[0].id, 'beer'), /enough/);
  room.drink(p[0].id, 'water');
  assert.equal(p[0].tipsy, 5);
  p[1].balance = 30;
  assert.throws(() => room.drink(p[1].id, 'beer') || room.drink(p[1].id, 'whiskey'), /One at a time|next bet/);
  p[1].nextDrink = 0;
  assert.throws(() => room.drink(p[1].id, 'espresso'), /next bet/);
  assert.equal(p[1].balance, 10);
});

test('den som är dealer kan inte dricka upp de andras vinster', (t) => {
  const { room, p } = setup(t, '10 10 9 9 9 9');
  room.setMode(p[0].id, 2);
  room.start(p[0].id);
  assert.equal(room.bankId, p[0].id);
  assert.throws(() => room.drink(p[0].id, 'beer'), /after the hand/);
  assert.equal(room.view(p[0].id).bar, null);
  assert.ok(room.view(p[1].id).bar);
});
