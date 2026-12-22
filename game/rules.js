'use strict';
// Rena spelregler utan tillstånd. Allt här går att testa för sig.
const crypto = require('node:crypto');

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['S', 'H', 'D', 'C'];
const DECKS = 6;
const RESHUFFLE_AT = 0.25;
const START_BALANCE = 1000;
const MIN_BET = 10;
const MAX_BET = 500;
const BET_STEP = 10;

function cardValue(rank) {
  if (rank === 'A') return 11;
  return ['J', 'Q', 'K'].includes(rank) ? 10 : Number(rank);
}

// soft = ett ess räknas just nu som 11
function handValue(cards) {
  let value = 0;
  let aces = 0;
  for (const c of cards) {
    value += cardValue(c.rank);
    if (c.rank === 'A') aces++;
  }
  while (value > 21 && aces > 0) {
    value -= 10;
    aces--;
  }
  return { value, soft: aces > 0 };
}

const isBust = (cards) => handValue(cards).value > 21;

function isBlackjack(cards, fromSplit = false) {
  return !fromSplit && cards.length === 2 && handValue(cards).value === 21;
}

const dealerPeeks = (upcard) => cardValue(upcard.rank) >= 10;

// Stannar på alla 17, även mjuk 17
const dealerShouldDraw = (cards) => handValue(cards).value < 17;

// L = bordets gränser. Insatser görs alltid i steg om minsta insatsen.
const DEFAULT_LIMITS = { min: MIN_BET, max: MAX_BET, side: 100 };
const maxBet = (balance, L = DEFAULT_LIMITS) => Math.max(0, Math.min(L.max, Math.floor(balance / L.min) * L.min));

function isValidBet(amount, balance, L = DEFAULT_LIMITS) {
  return Number.isInteger(amount) && amount >= L.min && amount % L.min === 0 && amount <= maxBet(balance, L);
}

// hand: { cards, bet, done, fromSplit }, hasSplit: spelaren har redan delat den här rundan
function legalActions(hand, balance, hasSplit) {
  if (!hand || hand.done) return [];
  const actions = ['hit', 'stand'];
  if (hand.cards.length === 2 && balance >= hand.bet) {
    actions.push('double');
    if (!hasSplit && hand.cards[0].rank === hand.cards[1].rank) actions.push('split');
  }
  return actions;
}

// payout = det som läggs tillbaka på saldot (insatsen är redan dragen)
function settleHand(hand, dealerCards) {
  const { bet } = hand;
  const result = (outcome, payout) => ({ outcome, payout, net: payout - bet });
  if (isBust(hand.cards)) return result('bust', 0);
  const playerBJ = isBlackjack(hand.cards, hand.fromSplit);
  const dealerBJ = isBlackjack(dealerCards);
  if (playerBJ && dealerBJ) return result('push', bet);
  if (playerBJ) return result('blackjack', bet * 2.5);
  if (dealerBJ) return result('lose', 0);
  const p = handValue(hand.cards).value;
  const d = handValue(dealerCards).value;
  if (d > 21 || p > d) return result('win', bet * 2);
  return p === d ? result('push', bet) : result('lose', 0);
}

// ---------- sidospel ----------
const isRed = (c) => c.suit === 'H' || c.suit === 'D';
const isValidSide = (n, L = DEFAULT_LIMITS) => n === 0 || (Number.isInteger(n) && n >= L.min && n <= L.side && n % L.min === 0);

// Spelarens två första kort. odds = vinst per satsad mark
function perfectPairs([a, b]) {
  if (a.rank !== b.rank) return null;
  if (a.suit === b.suit) return { name: 'Perfect pair', odds: 25 };
  if (isRed(a) === isRed(b)) return { name: 'Colored pair', odds: 12 };
  return { name: 'Mixed pair', odds: 6 };
}

// 21+3: spelarens två kort och dealerns öppna kort
function twentyOnePlus3(cards) {
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const n = cards.map((c) => RANKS.indexOf(c.rank) + 1).sort((x, y) => x - y);
  const trips = n[0] === n[2];
  const straight = (n[1] === n[0] + 1 && n[2] === n[1] + 1) || (n[0] === 1 && n[1] === 12 && n[2] === 13);
  if (trips && flush) return { name: 'Suited trips', odds: 100 };
  if (straight && flush) return { name: 'Straight flush', odds: 40 };
  if (trips) return { name: 'Three of a kind', odds: 30 };
  if (straight) return { name: 'Straight', odds: 10 };
  if (flush) return { name: 'Flush', odds: 5 };
  return null;
}

class Shoe {
  constructor(decks = DECKS) {
    this.decks = decks;
    this.size = decks * 52;
    this.nextId = 1;
    this.shuffle();
  }

  shuffle() {
    const cards = [];
    for (let d = 0; d < this.decks; d++) {
      for (const suit of SUITS) for (const rank of RANKS) cards.push({ rank, suit });
    }
    for (let i = cards.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    this.cards = cards;
  }

  needsShuffle() {
    return this.cards.length < this.size * RESHUFFLE_AT;
  }

  draw() {
    if (this.cards.length === 0) this.shuffle(); // i praktiken onåbart, men ska aldrig krascha
    // id är bara ett löpnummer så att klienten kan animera rätt kort
    return { ...this.cards.pop(), id: this.nextId++ };
  }
}

module.exports = {
  RANKS, SUITS, DECKS, START_BALANCE, MIN_BET, MAX_BET, BET_STEP,
  cardValue, handValue, isBust, isBlackjack, dealerPeeks, dealerShouldDraw,
  isValidSide, perfectPairs, twentyOnePlus3,
  maxBet, isValidBet, legalActions, settleHand, Shoe,
};
