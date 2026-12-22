'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../game/rules');

const cards = (s) => s.split(' ').map((rank) => ({ rank, suit: 'S' }));
const val = (s) => R.handValue(cards(s));
const hand = (s, extra = {}) => ({ cards: cards(s), bet: 100, done: false, fromSplit: false, ...extra });
const settle = (p, d, extra) => R.settleHand(hand(p, extra), cards(d));

test('handvärden', () => {
  assert.equal(val('2 3').value, 5);
  assert.equal(val('J Q').value, 20);
  assert.equal(val('K 10 2').value, 22);
});

test('ess är 1 eller 11', () => {
  assert.deepEqual(val('A 6'), { value: 17, soft: true });
  assert.deepEqual(val('A 6 10'), { value: 17, soft: false });
  assert.deepEqual(val('A A'), { value: 12, soft: true });
  assert.deepEqual(val('A A 9'), { value: 21, soft: true });
  assert.deepEqual(val('A A A A 10'), { value: 14, soft: false });
});

test('blackjack är exakt två kort och inte efter delning', () => {
  assert.ok(R.isBlackjack(cards('A K')));
  assert.ok(R.isBlackjack(cards('10 A')));
  assert.ok(!R.isBlackjack(cards('7 7 7')));
  assert.ok(!R.isBlackjack(cards('A K'), true));
});

test('dealern kontrollerar blackjack på ess och 10-kort', () => {
  for (const r of ['A', '10', 'J', 'Q', 'K']) assert.ok(R.dealerPeeks({ rank: r }));
  for (const r of ['2', '9']) assert.ok(!R.dealerPeeks({ rank: r }));
});

test('dealern drar till 17 och stannar på mjuk 17', () => {
  assert.ok(R.dealerShouldDraw(cards('10 6')));
  assert.ok(R.dealerShouldDraw(cards('A 5')));
  assert.ok(!R.dealerShouldDraw(cards('10 7')));
  assert.ok(!R.dealerShouldDraw(cards('A 6')));
});

test('insatser', () => {
  for (const ok of [10, 250, 500]) assert.ok(R.isValidBet(ok, 1000), String(ok));
  for (const bad of [0, 5, 15, 510, -10, 10.5, NaN, '10', null, Infinity]) assert.ok(!R.isValidBet(bad, 1000), String(bad));
  assert.ok(!R.isValidBet(60, 55));
  assert.equal(R.maxBet(55), 50);
  assert.equal(R.maxBet(5), 0);
});

test('tillåtna val', () => {
  const legal = (h, balance = 1000, split = false) => R.legalActions(h, balance, split);
  assert.deepEqual(legal(hand('5 6')), ['hit', 'stand', 'double']);
  assert.deepEqual(legal(hand('8 8')), ['hit', 'stand', 'double', 'split']);
  assert.deepEqual(legal(hand('8 8'), 90), ['hit', 'stand'], 'för lite marker');
  assert.deepEqual(legal(hand('8 8', { fromSplit: true }), 1000, true), ['hit', 'stand', 'double'], 'delar bara en gång');
  assert.deepEqual(legal(hand('K Q')), ['hit', 'stand', 'double'], 'kung och dam har olika valör');
  assert.deepEqual(legal(hand('2 3 4')), ['hit', 'stand']);
  assert.deepEqual(legal(hand('8 8', { done: true })), []);
});

test('utbetalningar', () => {
  assert.deepEqual(settle('A K', '10 9'), { outcome: 'blackjack', payout: 250, net: 150 });
  assert.deepEqual(settle('10 9', '10 8'), { outcome: 'win', payout: 200, net: 100 });
  assert.deepEqual(settle('10 9', '10 9'), { outcome: 'push', payout: 100, net: 0 });
  assert.deepEqual(settle('10 8', '10 9'), { outcome: 'lose', payout: 0, net: -100 });
  assert.equal(settle('10 8', '10 6 K').outcome, 'win');
});

test('över 21 förlorar även om dealern också går över', () => {
  assert.equal(settle('10 6 K', '10 6 K').outcome, 'bust');
});

test('blackjack mot andra 21', () => {
  assert.equal(settle('A K', 'A Q').outcome, 'push');
  assert.equal(settle('A K', '7 7 7').outcome, 'blackjack');
  assert.equal(settle('7 7 7', 'A K').outcome, 'lose');
  assert.equal(settle('A K', '7 7 7', { fromSplit: true }).outcome, 'push');
  assert.equal(settle('A K', '10 9', { fromSplit: true }).net, 100, 'delad 21 ger 1:1');
});

test('kortleken har 6 lekar och blandas under 25 %', () => {
  const shoe = new R.Shoe();
  assert.equal(shoe.cards.length, 312);
  const count = {};
  for (const c of shoe.cards) count[c.rank + c.suit] = (count[c.rank + c.suit] || 0) + 1;
  assert.equal(Object.keys(count).length, 52);
  assert.ok(Object.values(count).every((n) => n === 6));
  while (shoe.cards.length > 78) shoe.draw();
  assert.ok(!shoe.needsShuffle(), 'exakt 25 % räcker');
  shoe.draw();
  assert.ok(shoe.needsShuffle());
});

const cs = (s) => s.split(' ').map((x) => ({ rank: x.slice(0, -1), suit: x.slice(-1) }));

test('Perfect Pairs', () => {
  const odds = (s) => R.perfectPairs(cs(s))?.odds ?? null;
  assert.equal(odds('8S 8S'), 25);
  assert.equal(odds('8H 8D'), 12);
  assert.equal(odds('8S 8C'), 12);
  assert.equal(odds('8S 8H'), 6);
  assert.equal(odds('KS QS'), null);
});

test('21+3', () => {
  const hit = (s) => R.twentyOnePlus3(cs(s))?.name ?? null;
  assert.equal(hit('7H 7H 7H'), 'Suited trips');
  assert.equal(hit('9C 7C 8C'), 'Straight flush');
  assert.equal(hit('7H 7S 7H'), 'Three of a kind');
  assert.equal(hit('10H JS QD'), 'Straight');
  assert.equal(hit('AH 2S 3D'), 'Straight');
  assert.equal(hit('QH AS KD'), 'Straight');
  assert.equal(hit('KH AS 2D'), null);
  assert.equal(hit('2H 9H KH'), 'Flush');
  assert.equal(hit('2H 2S KH'), null);
});
