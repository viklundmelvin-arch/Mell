'use strict';
// Ett rum: medlemmar, faser, turordning och tidsgränser. Vet inget om nätverket.
const crypto = require('node:crypto');
const R = require('./rules');
const Avatar = require('../public/avatar');

const MAX_PLAYERS = 6;
const ROUND_CHOICES = [5, 10, 20];
const MODES = [0, 2, 3, 4, 5, 6]; // 0 = öppet bord för 2–6, annars exakt antal (2 är 1v1)
const BANK_MODES = [2, 3, 4]; // här är en av spelarna dealer, i tur och ordning
const HOUSE_DEALERS = ['Viktor', 'Amira', 'Sofia', 'Leon', 'Estelle', 'Marco', 'Nadia', 'Oskar', 'Valentina', 'Hugo'];
const DEFAULT_TIMINGS = {
  bet: 20000,
  turn: 20000,
  results: 6500,
  deal: 1250, // mellan varje kort i utdelningen
  dealFast: 950, // samma sak med 4 eller fler spelare
  draw: 1500, // kortet ska hinna landa och vändas innan nästa beslut
  dealer: 1900, // mellan dealerns kort
  side: 3500, // sidospelen visas
  prompt: 8000, // spelare som är dealer trycker själv, annars går det vidare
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
    this.lastBankSeat = 0;
    this.bankId = null;
    this.prompt = null;
    this.busy = false;
    this.house = null;
    this.houseUntil = 0;
    this.newDealer = false;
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

  freeName(rawName, self) {
    const name = Room.cleanName(rawName);
    const key = name.toLocaleLowerCase('sv');
    if (this.members.some((m) => m !== self && m.name.toLocaleLowerCase('sv') === key)) fail('Namnet är upptaget i rummet.');
    return name;
  }

  setProfile(id, rawName, avatar) {
    const m = this.get(id);
    m.name = this.freeName(rawName, m);
    m.avatar = Avatar.clean(avatar);
    this.changed();
  }

  join(rawName, avatar) {
    if (this.members.length >= MAX_PLAYERS) fail('Rummet är fullt.');
    const name = this.freeName(rawName);
    const member = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      seat: this.nextSeat++,
      name,
      avatar: Avatar.clean(avatar),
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
    return {
      playing, balance: R.START_BALANCE, out: false, outRound: 0, bet: 0, hands: [], hasSplit: false,
      side: { pairs: 0, plus3: 0 }, sideResults: null, roundStart: R.START_BALANCE, roundNet: 0, history: [],
      stats: { won: 0, lost: 0, push: 0, blackjacks: 0, best: 0, side: 0 },
    };
  }

  get(id) { return this.members.find((m) => m.id === id); }
  byToken(token) { return this.members.find((m) => !m.left && m.token === token); }
  isEmpty() { return !this.members.some((m) => !m.left); }
  anyoneConnected() { return this.members.some((m) => m.connected); }
  active() { return this.members.filter((m) => m.playing && !m.out); }
  bank() { return this.bankId ? this.get(this.bankId) : null; }
  bettors() { return this.active().filter((m) => m.id !== this.bankId); }
  needed() { return BANK_MODES.includes(this.mode) ? 2 : 1; }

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
    if (this.phase === 'playing' && this.turn.playerId === id && !this.busy) this.armTurn();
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
    else if (this.phase === 'playing' && this.turn.playerId === m.id && !this.busy) this.armTurn();
    if (this.prompt && this.bankId === m.id) this.runPrompt();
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
      (m.bet > 0 || m.hands.length > 0 || (m.id === this.bankId && this.phase !== 'betting'));
    if (!inRound) this.remove(m);
    else this.markAway(m);
  }

  remove(m) {
    this.clearAway(m);
    this.members = this.members.filter((x) => x !== m);
    if (this.hostId === m.id) this.hostId = null;
    this.ensureHost(m.seat);
    if (this.phase === 'betting') {
      if (this.active().length < this.needed() || m.id === this.bankId) this.beginRound(true);
      else this.checkBets();
    }
    if (this.phase !== 'between') this.changed();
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
    this.lastBankSeat = 0;
    this.houseUntil = 0;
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

  // redo: dealern lämnade innan korten delats ut, så rundan börjar om med en ny
  beginRound(redo = false) {
    for (const m of this.active()) {
      m.balance += m.bet && !m.hands.length ? m.bet + m.side.pairs + m.side.plus3 : 0;
      Object.assign(m, { bet: 0, hands: [], hasSplit: false, side: { pairs: 0, plus3: 0 }, sideResults: null });
    }
    if (redo) this.round--;
    this.phase = 'between';
    for (const m of this.members.filter((x) => x.left)) this.remove(m);
    const active = this.active();
    if (active.length < this.needed() || this.round >= this.totalRounds) return this.finish();

    this.round++;
    this.seq++;
    this.reshuffled = this.shoe.needsShuffle();
    if (this.reshuffled) this.shoe.shuffle();
    this.dealer = { cards: [], revealed: false };
    this.turn = null;
    this.busy = false;
    this.prompt = null;
    this.pickDealer(active);
    for (const m of active) Object.assign(m, { roundStart: m.balance, roundNet: 0 });
    this.phase = 'betting';
    this.after(this.t.bet, () => this.closeBets(), true);
    this.changed();
  }

  pickDealer(active) {
    if (BANK_MODES.includes(this.mode)) {
      const next = active.find((m) => m.seat > this.lastBankSeat) || active[0];
      this.lastBankSeat = next.seat;
      this.newDealer = this.bankId !== next.id;
      this.bankId = next.id;
      return;
    }
    this.bankId = null;
    this.newDealer = this.round > this.houseUntil;
    if (this.newDealer) {
      const names = HOUSE_DEALERS.filter((n) => n !== this.house?.name);
      const name = names[crypto.randomInt(names.length)];
      const no = HOUSE_DEALERS.indexOf(name);
      this.house = { name, avatar: Avatar.clean({ skin: no % 6, hair: [2, 4, 5, 6, 8, 1, 9, 3, 4, 1][no], hairColor: (no * 3) % 7, eyes: no % 2, mouth: no % 4, beard: [2, 0, 0, 3, 0, 4, 0, 1, 0, 3][no], glasses: no === 7 ? 1 : 0, clothes: 2, extra: [0, 1, 3, 0, 1, 0, 1, 5, 3, 0][no], bg: 6 }) };
      this.houseUntil = this.round + 2 + crypto.randomInt(3); // samma dealer i 3–5 rundor
    }
  }

  // I spelarledda lägen får insatsen inte vara större än att dealern kan betala
  betMax(m) {
    const own = R.maxBet(m.balance);
    const bank = this.bank();
    if (!bank) return own;
    return Math.min(own, Math.max(R.MIN_BET, R.maxBet(bank.balance / this.bettors().length)));
  }

  bet(id, amount, pairs = 0, plus3 = 0) {
    const m = this.get(id);
    if (id === this.bankId) fail('Du är dealer den här rundan.');
    if (this.phase !== 'betting' || !m?.playing || m.out) fail('Du kan inte satsa just nu.');
    if (m.bet) fail('Du har redan satsat.');
    if (!R.isValidBet(amount, m.balance) || amount > this.betMax(m)) fail('Ogiltig insats.');
    if (!R.isValidSide(pairs) || !R.isValidSide(plus3) || amount + pairs + plus3 > m.balance) fail('Ogiltigt sidospel.');
    this.placeBet(m, amount, pairs, plus3);
    this.checkBets();
    this.changed();
  }

  placeBet(m, amount, pairs = 0, plus3 = 0) {
    m.bet = amount;
    m.side = { pairs, plus3 };
    m.balance -= amount + pairs + plus3;
  }

  checkBets() {
    if (this.phase === 'betting' && this.bettors().every((m) => m.bet || m.away)) this.closeBets();
  }

  // Är en spelare dealer får hen trycka själv. Annars, eller om hen dröjer, sker det automatiskt.
  ask(type, wait, fn) {
    const bank = this.bank();
    if (!bank || bank.away) return this.after(wait, fn);
    this.prompt = type;
    this.promptFn = fn;
    this.after(this.t.prompt, () => this.runPrompt(), true);
  }

  runPrompt() {
    const fn = this.promptFn;
    this.prompt = this.promptFn = null;
    clearTimeout(this.timer);
    this.deadline = null;
    fn();
  }

  dealerAct(id) {
    if (id !== this.bankId) fail('Du är inte dealer.');
    if (this.prompt) this.runPrompt();
  }

  closeBets() {
    const players = this.bettors();
    for (const m of players) {
      if (!m.bet) this.placeBet(m, R.MIN_BET);
      m.hands = [this.newHand([], m.bet)];
    }
    // Platserna räknas från höger, så korten delas alltid ut från höger till vänster
    this.order = players.map((m) => m.id);
    this.phase = 'dealing';

    const pass = [...this.order.map((id) => this.get(id).hands[0].cards), this.dealer.cards];
    const targets = [...pass, ...pass];
    const pace = players.length >= 4 ? this.t.dealFast : this.t.deal;
    const step = () => {
      const target = targets.shift();
      if (!target) return this.settleSides();
      target.push(this.shoe.draw());
      this.after(pace, step);
      this.changed();
    };
    this.ask('deal', this.t.deal, step);
    this.changed();
  }

  // Betalar ut en vinst. I spelarledda lägen kommer den ur dealerns marker, så långt de räcker.
  payWin(m, stake, net) {
    const bank = this.bank();
    const paid = bank ? Math.min(net, bank.balance) : net;
    if (bank) bank.balance -= paid;
    m.balance += stake + paid;
    return paid;
  }

  settleSides() {
    const up = this.dealer.cards[0];
    const wins = [];
    for (const id of this.order) {
      const m = this.get(id);
      const [a, b] = m.hands[0].cards;
      m.sideResults = [];
      for (const [type, stake, hit] of [['pairs', m.side.pairs, R.perfectPairs([a, b])], ['plus3', m.side.plus3, R.twentyOnePlus3([a, b, up])]]) {
        if (!stake) continue;
        const res = { type, name: hit ? hit.name : null, odds: hit ? hit.odds : 0, net: -stake };
        m.sideResults.push(res);
        if (hit) wins.push([m, stake, res]);
        else if (this.bank()) this.bank().balance += stake;
      }
    }
    for (const [m, stake, res] of wins) {
      res.net = this.payWin(m, stake, stake * res.odds);
      m.stats.side += res.net;
    }
    if (!this.order.some((id) => this.get(id).sideResults.length)) return this.afterDeal();
    this.phase = 'side';
    this.after(this.t.side, () => this.afterDeal());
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
    if (seq !== this.seq || this.busy) return; // gammalt klick, till exempel dubbeltryck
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
    if (action === 'stand') return this.nextTurn();
    this.busy = true;
    this.after(action === 'split' ? this.t.draw * 1.4 : this.t.draw, () => { this.busy = false; this.nextTurn(); });
    this.changed();
  }

  dealerTurn() {
    this.phase = 'dealer';
    this.turn = null;
    // Finns ingen hand att slå behöver dealern inte dra fler kort
    const contested = this.order.some((id) => this.get(id).hands.some(
      (h) => !R.isBust(h.cards) && !R.isBlackjack(h.cards, h.fromSplit)));
    const step = () => {
      if (!contested || !R.dealerShouldDraw(this.dealer.cards)) {
        this.after(this.t.dealer, () => this.settle());
      } else {
        this.ask('draw', this.t.dealer, () => {
          this.dealer.cards.push(this.shoe.draw());
          this.pause(step);
        });
      }
      this.changed();
    };
    this.ask('flip', this.t.dealer / 2, () => {
      this.dealer.revealed = true;
      this.pause(step);
    });
    this.changed();
  }

  // Med en spelare som dealer hinner kortet landa innan nästa knapp visas
  pause(fn) {
    if (!this.bank()) return fn();
    this.after(this.t.draw * 0.6, fn);
    this.changed();
  }

  settle() {
    const bank = this.bank();
    const wins = [];
    for (const id of this.order) {
      const m = this.get(id);
      for (const hand of m.hands) {
        hand.result = R.settleHand(hand, this.dealer.cards);
        if (hand.result.net > 0) wins.push([m, hand]);
        else {
          m.balance += hand.result.payout;
          if (bank) bank.balance -= hand.result.net;
        }
        if (hand.result.outcome === 'blackjack') m.stats.blackjacks++;
      }
    }
    for (const [m, hand] of wins) hand.result.net = this.payWin(m, hand.bet, hand.result.net);
    for (const m of this.active()) {
      m.roundNet = m.balance - m.roundStart;
      const key = m.roundNet > 0 ? 'won' : m.roundNet < 0 ? 'lost' : 'push';
      m.stats[key]++;
      m.stats.best = Math.max(m.stats.best, m.roundNet);
      m.history.push(key);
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
    this.prompt = null;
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
    const sides = m.bet && !m.sideResults ? m.side.pairs + m.side.plus3 : 0;
    return m.balance + sides + (m.hands.length ? m.hands.reduce((s, h) => s + h.bet, 0) : m.bet);
  }

  standings() {
    const list = this.members.filter((m) => m.playing && !m.left)
      .map((m) => ({ id: m.id, name: m.name, chips: this.total(m), out: m.out, outRound: m.outRound, avatar: m.avatar, stats: m.stats, history: m.history.slice(-6) }))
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
    const canBet = this.phase === 'betting' && me?.playing && !me.out && !me.bet && forId !== this.bankId;
    const bank = this.bank();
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
      busy: this.busy,
      bankId: this.bankId,
      prompt: this.prompt && { type: this.prompt, mine: forId === this.bankId },
      actions: myTurn && !this.busy ? R.legalActions(me.hands[this.turn.handIndex], me.balance, me.hasSplit) : [],
      betLimits: canBet ? { min: R.MIN_BET, max: this.betMax(me), step: R.BET_STEP, side: R.MAX_SIDE, balance: me.balance } : null,
      dealer: {
        name: bank ? bank.name : this.house?.name || 'Dealern',
        avatar: bank ? bank.avatar : this.house?.avatar || null,
        isNew: this.newDealer,
        cards: this.dealer.cards.map((c, i) => (this.dealer.revealed || i !== 1 ? c : { id: c.id, hidden: true })),
        ...R.handValue(shown),
        blackjack: this.dealer.revealed && R.isBlackjack(this.dealer.cards),
      },
      players: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        side: m.side,
        sideResults: m.sideResults,
        roundNet: m.roundNet,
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

module.exports = { Room, GameError, MAX_PLAYERS, ROUND_CHOICES, MODES, HOUSE_DEALERS, DEFAULT_TIMINGS };
