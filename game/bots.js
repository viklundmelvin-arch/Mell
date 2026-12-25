'use strict';
// Datorspelarna. De ser bara det en vanlig spelare ser: sin egen hand och dealerns öppna kort.
const R = require('./rules');
const Avatar = require('../public/avatar');
const Strategy = require('../public/strategy');

const NAMES = ['Duke', 'Ruby', 'Ace', 'Coco', 'Vegas', 'Lucky', 'Pearl', 'Rocky'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function profile(taken) {
  const free = NAMES.filter((n) => !taken.includes(n.toLowerCase()));
  return { name: free.length ? pick(free) : `Bot ${taken.length + 1}`, avatar: Avatar.random() };
}

// Vad boten behöver göra just nu. key är unik för varje beslut så att det bara tas en gång.
function task(room, m) {
  const { phase } = room;
  if (phase === 'betting' && m.playing && !m.out && !m.bet && m.id !== room.bankId) return { key: `bet${room.seq}`, run: () => bet(room, m) };
  if (phase === 'playing' && room.turn.playerId === m.id && !room.busy) return { key: `act${room.seq}`, run: () => act(room, m) };
  if (room.prompt && room.bankId === m.id) return { key: `${room.prompt}${room.seq}-${room.dealer.cards.length}`, run: () => room.dealerAct(m.id) };
  if (m.out && !m.passed && room.mayRebuy(m) && ['results', 'rebuy'].includes(phase)) {
    return { key: `buy${phase}${room.round}`, run: () => (m.rebuys < 2 ? room.rebuy(m.id) : room.sitOut(m.id)) };
  }
  return null;
}

function bet(room, m) {
  const { min, side } = room.stakes;
  const max = room.betMax(m);
  // Ligger boten sist när steget tar slut chansar den
  const table = room.alive().map((x) => room.net(x));
  const desperate = room.stage && room.round >= room.totalRounds && room.net(m) === Math.min(...table) && new Set(table).size > 1;
  const amount = desperate ? max : Math.min(max, min * (1 + Math.floor(Math.random() ** 2 * (max / min) * 0.7)));
  const extra = () => (Math.random() < 0.15 && m.balance - amount >= min * 4 ? Math.min(side, min) : 0);
  // Ibland beställer boten något, om den har råd
  if (!m.bet && Math.random() < 0.08 && m.tipsy < 2 && m.balance > room.stakes.min * 40) room.drink(m.id, pick(['beer', 'martini', 'whiskey', 'champagne', 'water']));
  room.bet(m.id, Math.min(amount, room.betMax(m)), extra(), extra());
}

function act(room, m) {
  const hand = m.hands[room.turn.handIndex];
  const actions = R.legalActions(hand, m.balance, m.hasSplit);
  const move = Strategy.best({ ...R.handValue(hand.cards), rank: hand.cards[0].rank }, R.cardValue(room.dealer.cards[0].rank), actions);
  room.act(m.id, move, room.seq);
}

module.exports = { profile, task };
