'use strict';
// Ett rum: medlemmar, faser, turordning och tidsgränser. Vet inget om nätverket.
const crypto = require('node:crypto');
const R = require('./rules');

const MAX_PLAYERS = 6;
const ROUND_CHOICES = [5, 10, 20];
const MODES = [0, 2, 3, 4, 5, 6]; // 0 = öppet bord för 2–6, annars exakt antal (2 är 1v1)
const DEFAULT_TIMINGS = {
  bet: 20000,
  turn: 20000,
  results: 5000,
  deal: 750, // mellan varje kort i utdelningen
  dealer: 1500, // mellan dealerns kort
  awayTurn: 1200, // paus innan en frånvarande spelare stannar, så att andra hinner se
  awayGrace: 4000, // en sidomladdning ska inte räknas som frånkoppling
  hostGrace: 30000, // värden hinner dela länken i en annan app
  lobbyDrop: 120000,
};

class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };

class Room {
  constructor({ code, timings = {}, onChange = () => {}, shoe = new R.Shoe() }) {
    this.code = code;
    this.t = { ...DEFAULT_TIMINGS, ...timings };
    this.onChange = onChange;
    this.shoe = shoe;
    this.members = [];
    this.hostId = null;
    this.nextSeat = 1;
    this.phase = 'lobby';
    this.totalRounds = 10;
    this.mode = 0;
    this.round = 0;
    this.seq = 0; // ökar vid varje nytt beslut, stoppar dubbelklick
    this.dealer = { cards: [], revealed: false };
    this.turn = null;
    this.order = [];
    this.lastStarterSeat = 0;
    this.reshuffled = false;
    this.deadline = null;
    this.phaseMs = 0;
    this.timer = null;
  }

  // ---------- medlemmar ----------

  static cleanName(raw) {
    if (typeof raw !== 'string') fail('Skriv ett namn.');
    const name = raw.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
    const length = [...name].length;
    if (length < 1 || length > 12) fail('Namnet ska ha 1–12 tecken.');
    return name;
  }

  join(rawName) {
    const name = Room.cleanName(rawName);
    if (this.members.length >= MAX_PLAYERS) fail('Rummet är fullt.');
    const key = name.toLocaleLowerCase('sv');
    if (this.members.some((m) => m.name.toLocaleLowerCase('sv') === key)) fail('Namnet är upptaget i rummet.');
    const member = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      seat: this.nextSeat++,
      name,
      connected: true,
      away: false,
      left: false,
      awayTimers: [],
      ...this.blankMatch(false),
    };
    this.members.push(member);
    if (!this.hostId) this.hostId = member.id;
    this.changed();
    return member;
  }

  blankMatch(playing) {
    return { playing, balance: R.START_BALANCE, out: false, outRound: 0, bet: 0, hands: [], hasSplit: false };
  }

  get(id) { return this.members.find((m) => m.id === id); }
  byToken(token) { return this.members.find((m) => !m.left && m.token === token); }
  isEmpty() { return !this.members.some((m) => !m.left); }
  anyoneConnected() { return this.members.some((m) => m.connected); }
  active() { return this.members.filter((m) => m.playing && !m.out); }

  disconnect(id) {
    const m = this.get(id);
    if (this.destroyed || !m || !m.connected) return;
    m.connected = false;
    const later = (ms, fn) => m.awayTimers.push(setTimeout(fn, ms));
    later(this.t.awayGrace, () => this.markAway(m));
    later(this.t.hostGrace, () => { m.hostExpired = true; this.ensureHost(); this.changed(); });
    later(this.t.lobbyDrop, () => {
      m.longGone = true;
      if (this.phase === 'lobby' || this.phase === 'finished') this.remove(m);
    });
    this.changed();
  }

  reconnect(id) {
    const m = this.get(id);
    this.clearAway(m);
    m.connected = true;
    m.away = m.hostExpired = m.longGone = false;
    // Är det min tur får jag tillbaka det som var kvar av mina 20 sekunder
    if (this.phase === 'playing' && this.turn.playerId === id) this.armTurn();
    this.ensureHost();
    this.changed();
  }

  clearAway(m) {
    m.awayTimers.forEach(clearTimeout);
    m.awayTimers = [];
  }

  markAway(m) {
    m.away = true;
    if (this.phase === 'betting') this.checkBets();
    else if (this.phase === 'playing' && this.turn.playerId === m.id) this.armTurn();
    this.changed();
  }

  leave(id) {
    const m = this.get(id);
    if (!m) return;
    this.clearAway(m);
    m.connected = false;
    m.left = true;
    this.ensureHost();
    // Har spelaren kort på bordet får handen spelas klart, annars försvinner hen direkt
    const inRound = m.playing && !m.out && !['lobby', 'finished'].includes(this.phase) &&
      (m.bet > 0 || m.hands.length > 0);
    if (!inRound) this.remove(m);
    else this.markAway(m);
  }

  remove(m) {
    this.clearAway(m);
    this.members = this.members.filter((x) => x !== m);
    if (this.hostId === m.id) this.hostId = null;
    this.ensureHost(m.seat);
    if (this.phase === 'betting') {
      if (this.active().length === 0) this.finish();
      else this.checkBets();
    }
    this.changed();
  }

  ensureHost(fromSeat) {
    const host = this.get(this.hostId);
    if (host && !host.left && !host.hostExpired) return;
    const seat = host ? host.seat : fromSeat ?? 0;
    const here = this.members.filter((m) => m.connected && !m.left);
    const next = here.find((m) => m.seat > seat) || here[0];
    if (next) this.hostId = next.id;
    else if (!host) this.hostId = this.members.find((m) => !m.left)?.id ?? null;
  }

  // ---------- matchen ----------

  requireHost(id) {
    if (id !== this.hostId) fail('Bara värden kan göra det.');
  }

  setRounds(id, rounds) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('Matchen har redan startat.');
    if (!ROUND_CHOICES.includes(rounds)) fail('Välj 5, 10 eller 20 rundor.');
    this.totalRounds = rounds;
    this.changed();
  }

  setMode(id, mode) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('Matchen har redan startat.');
    if (!MODES.includes(mode)) fail('Okänt spelläge.');
    this.mode = mode;
    this.changed();
  }

  // De som får plats vid bordet i nästa match. Resten tittar på.
  lineup() {
    return this.mode ? this.members.filter((m) => m.connected).slice(0, this.mode) : this.members;
  }

  start(id) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('Matchen har redan startat.');
    const need = this.mode || 2;
    if (this.members.filter((m) => m.connected).length < need) fail(`Ni måste vara minst ${need} spelare.`);
    const lineup = this.lineup();
    for (const m of this.members) Object.assign(m, this.blankMatch(lineup.includes(m)));
    this.round = 0;
    this.lastStarterSeat = 0;
    this.shoe.shuffle();
    this.beginRound();
  }

  playAgain(id) {
    this.requireHost(id);
    if (this.phase !== 'finished') fail('Matchen är inte slut.');
    for (const m of this.members.filter((x) => x.longGone)) this.remove(m);
    for (const m of this.members) Object.assign(m, this.blankMatch(false));
    this.phase = 'lobby';
    this.round = 0;
    this.changed();
  }

  beginRound() {
    for (const m of this.members.filter((x) => x.left)) this.remove(m);
    const active = this.active();
    if (active.length === 0 || this.round >= this.totalRounds) return this.finish();

    this.round++;
    this.seq++;
    this.reshuffled = this.shoe.needsShuffle();
    if (this.reshuffled) this.shoe.shuffle();
    this.dealer = { cards: [], revealed: false };
    this.turn = null;
    for (const m of this.members) Object.assign(m, { bet: 0, hands: [], hasSplit: false });

    const starter = active.find((m) => m.seat > this.lastStarterSeat) || active[0];
    this.lastStarterSeat = starter.seat;
    this.phase = 'betting';
    this.after(this.t.bet, () => this.closeBets(), true);
    this.changed();
  }

  bet(id, amount) {
    const m = this.get(id);
    if (this.phase !== 'betting' || !m?.playing || m.out) fail('Du kan inte satsa just nu.');
    if (m.bet) fail('Du har redan satsat.');
    if (!R.isValidBet(amount, m.balance)) fail('Ogiltig insats.');
    this.placeBet(m, amount);
    this.checkBets();
    this.changed();
  }

  placeBet(m, amount) {
    m.bet = amount;
    m.balance -= amount;
  }

  checkBets() {
    if (this.phase === 'betting' && this.active().every((m) => m.bet || m.away)) this.closeBets();
  }

  closeBets() {
    const active = this.active();
    for (const m of active) {
      if (!m.bet) this.placeBet(m, R.MIN_BET);
      m.hands = [this.newHand([], m.bet)];
    }
    const first = active.findIndex((m) => m.seat === this.lastStarterSeat);
    const from = first >= 0 ? first : Math.max(0, active.findIndex((m) => m.seat > this.lastStarterSeat));
    this.order = [...active.slice(from), ...active.slice(0, from)].map((m) => m.id);
    this.phase = 'dealing';

    const pass = [...this.order.map((id) => this.get(id).hands[0].cards), this.dealer.cards];
    const targets = [...pass, ...pass];
    const step = () => {
      const target = targets.shift();
      if (!target) return this.afterDeal();
      target.push(this.shoe.draw());
      this.after(this.t.deal, step);
      this.changed();
    };
    this.after(this.t.deal, step);
    this.changed();
  }

  newHand(cards, bet, fromSplit = false) {
    return { cards, bet, fromSplit, done: false, doubled: false, result: null };
  }

  afterDeal() {
    for (const id of this.order) {
      const hand = this.get(id).hands[0];
      if (R.isBlackjack(hand.cards)) hand.done = true;
    }
    if (R.dealerPeeks(this.dealer.cards[0]) && R.isBlackjack(this.dealer.cards)) return this.dealerTurn();
    this.nextTurn();
  }

  nextTurn() {
    for (const playerId of this.order) {
      const handIndex = this.get(playerId).hands.findIndex((h) => !h.done);
      if (handIndex >= 0) {
        this.phase = 'playing';
        this.turn = { playerId, handIndex };
        this.seq++;
        this.turnEnds = Date.now() + this.t.turn;
        this.armTurn();
        this.changed();
        return;
      }
    }
    this.dealerTurn();
  }

  armTurn() {
    const m = this.get(this.turn.playerId);
    const left = Math.max(0, this.turnEnds - Date.now());
    this.after(m.away ? Math.min(left, this.t.awayTurn) : left, () => this.play('stand'));
    this.deadline = this.turnEnds;
    this.phaseMs = this.t.turn;
  }

  act(id, action, seq) {
    if (this.phase !== 'playing' || this.turn.playerId !== id) fail('Det är inte din tur.');
    if (seq !== this.seq) return; // gammalt klick, till exempel dubbeltryck
    const m = this.get(id);
    if (!R.legalActions(m.hands[this.turn.handIndex], m.balance, m.hasSplit).includes(action)) {
      fail('Det valet är inte tillåtet.');
    }
    this.play(action);
  }

  play(action) {
    const m = this.get(this.turn.playerId);
    const hand = m.hands[this.turn.handIndex];
    if (action === 'stand') {
      hand.done = true;
    } else if (action === 'hit') {
      hand.cards.push(this.shoe.draw());
    } else if (action === 'double') {
      m.balance -= hand.bet;
      hand.bet *= 2;
      hand.doubled = true;
      hand.cards.push(this.shoe.draw());
      hand.done = true;
    } else if (action === 'split') {
      m.balance -= hand.bet;
      m.hasSplit = true;
      m.hands = hand.cards.map((c) => this.newHand([c, this.shoe.draw()], hand.bet, true));
      if (hand.cards[0].rank === 'A') m.hands.forEach((h) => { h.done = true; });
    }
    // 21 eller mer: det finns inget kvar att välja
    for (const h of m.hands) if (R.handValue(h.cards).value >= 21) h.done = true;
    this.nextTurn();
  }

  dealerTurn() {
    this.phase = 'dealer';
    this.turn = null;
    this.dealer.revealed = true;
    // Finns ingen hand att slå behöver dealern inte dra fler kort
    const contested = this.order.some((id) => this.get(id).hands.some(
      (h) => !R.isBust(h.cards) && !R.isBlackjack(h.cards, h.fromSplit)));
    const step = () => {
      if (contested && R.dealerShouldDraw(this.dealer.cards)) {
        this.dealer.cards.push(this.shoe.draw());
        this.after(this.t.dealer, step);
        this.changed();
      } else {
        this.settle();
      }
    };
    this.after(this.t.dealer, step);
    this.changed();
  }

  settle() {
    for (const id of this.order) {
      const m = this.get(id);
      for (const hand of m.hands) {
        hand.result = R.settleHand(hand, this.dealer.cards);
        m.balance += hand.result.payout;
      }
      // Blackjack 3:2 på udda tiotal kan ge ett saldo på 5, och det räcker inte till en insats
      if (m.balance < R.MIN_BET) {
        m.out = true;
        m.outRound = this.round;
      }
    }
    this.phase = 'results';
    this.after(this.t.results, () => this.beginRound(), true);
    this.changed();
  }

  finish() {
    clearTimeout(this.timer);
    this.deadline = null;
    this.phase = 'finished';
    this.turn = null;
    this.changed();
  }

  // ---------- tid och vy ----------

  after(ms, fn, visible = false) {
    clearTimeout(this.timer);
    this.timer = setTimeout(fn, ms);
    this.deadline = visible ? Date.now() + ms : null;
    this.phaseMs = visible ? ms : 0;
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
    this.members.forEach((m) => this.clearAway(m));
    this.onChange = () => {};
  }

  changed() { this.onChange(this); }

  // Saldo plus det som ligger på bordet, så att listan inte hoppar när någon satsar
  total(m) {
    if (this.phase === 'results' || this.phase === 'finished') return m.balance;
    return m.balance + (m.hands.length ? m.hands.reduce((s, h) => s + h.bet, 0) : m.bet);
  }

  standings() {
    const list = this.members.filter((m) => m.playing && !m.left)
      .map((m) => ({ id: m.id, name: m.name, chips: this.total(m), out: m.out, outRound: m.outRound }))
      .sort((a, b) => b.chips - a.chips || b.outRound - a.outRound);
    list.forEach((p, i) => {
      const prev = list[i - 1];
      p.place = prev && prev.chips === p.chips && prev.outRound === p.outRound ? prev.place : i + 1;
    });
    return list.map(({ outRound, ...p }) => p);
  }

  // Det enda som lämnar servern. Dolda kort skickas bara som { id, hidden: true }.
  view(forId) {
    const me = this.get(forId);
    const myTurn = this.turn?.playerId === forId;
    const shown = this.dealer.cards.filter((_, i) => this.dealer.revealed || i !== 1);
    const canBet = this.phase === 'betting' && me?.playing && !me.out && !me.bet;
    return {
      code: this.code,
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      mode: this.mode,
      lineup: this.phase === 'lobby' ? this.lineup().map((m) => m.id) : [],
      hostId: this.hostId,
      you: forId,
      seq: this.seq,
      remaining: this.deadline === null ? null : Math.max(0, this.deadline - Date.now()),
      phaseMs: this.phaseMs,
      reshuffled: this.reshuffled,
      turn: this.turn,
      actions: myTurn ? R.legalActions(me.hands[this.turn.handIndex], me.balance, me.hasSplit) : [],
      betLimits: canBet ? { min: R.MIN_BET, max: R.maxBet(me.balance), step: R.BET_STEP } : null,
      dealer: {
        cards: this.dealer.cards.map((c, i) => (this.dealer.revealed || i !== 1 ? c : { id: c.id, hidden: true })),
        ...R.handValue(shown),
        blackjack: this.dealer.revealed && R.isBlackjack(this.dealer.cards),
      },
      players: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        connected: m.connected,
        playing: m.playing,
        out: m.out,
        balance: m.balance,
        bet: m.hands.length ? m.hands.reduce((s, h) => s + h.bet, 0) : m.bet,
        hands: m.hands.map((h) => ({
          cards: h.cards,
          ...R.handValue(h.cards),
          bet: h.bet,
          done: h.done,
          doubled: h.doubled,
          blackjack: R.isBlackjack(h.cards, h.fromSplit),
          result: h.result && { outcome: h.result.outcome, net: h.result.net },
        })),
      })),
      standings: this.standings(),
    };
  }
}

module.exports = { Room, GameError, MAX_PLAYERS, ROUND_CHOICES, MODES, DEFAULT_TIMINGS };
