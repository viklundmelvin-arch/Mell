'use strict';
// Ett rum: medlemmar, faser, turordning och tidsgränser. Vet inget om nätverket.
const crypto = require('node:crypto');
const R = require('./rules');
const Avatar = require('../public/avatar');

const MAX_PLAYERS = 6;
const ROUND_CHOICES = [5, 10, 20];
const TOURNAMENT = 1;
const MODES = [0, TOURNAMENT, 2, 3, 4, 5, 6]; // 0 = öppet bord för 2–6, 1 = turnering, annars exakt antal (2 är 1v1)
// Nivåer. Turneringen går upp en nivå varje gång någon åker ut.
const Bots = require('./bots');
const Bar = require('./bar');
const STAKES = [
  { name: 'Casual', min: 10, max: 100, side: 100, buyIn: 1000 },
  { name: 'Regular', min: 100, max: 1000, side: 1000, buyIn: 10000 },
  { name: 'High roller', min: 1000, max: 10000, side: 10000, buyIn: 100000 },
  { name: 'VIP', min: 10000, max: 100000, side: 100000, buyIn: 1000000 },
  { name: 'Legend', min: 100000, max: 1000000, side: 1000000, buyIn: 10000000 },
];
const STAGE_ROUNDS = 5;
const FINAL_WINS = 2; // bäst av 3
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
  stage: 7500, // mellan två steg i turneringen
  rebuy: 20000, // så länge väntar bordet på att någon köper in sig igen
  prompt: 8000, // spelare som är dealer trycker själv, annars går det vidare
  awayTurn: 1200, // paus innan en frånvarande spelare stannar, så att andra hinner se
  drink: 2500, // så lång tid tar det att få nästa glas
  bot: 1500, // ungefär så länge funderar en datorspelare
  awayGrace: 4000, // en sidomladdning ska inte räknas som frånkoppling
  hostGrace: 30000, // värden hinner dela länken i en annan app
  lobbyDrop: 120000,
};

class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };

class Room {
  constructor({ code, timings = {}, onChange = () => {}, stakes = null, shoe = new R.Shoe() }) {
    this.code = code;
    this.t = { ...DEFAULT_TIMINGS, ...timings };
    this.onChange = onChange;
    this.shoe = shoe;
    this.level = 0;
    this.stakes = stakes || STAKES[0];
    this.stage = 0; // turneringens steg
    this.final = false;
    this.extra = 0;
    this.lastOut = null;
    this.members = [];
    this.hostId = null;
    this.joined = 0;
    this.public = false;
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
    if (typeof raw !== 'string') fail('Enter a name.');
    const name = raw.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
    const length = [...name].length;
    if (length < 1 || length > 12) fail('Names must be 1–12 characters.');
    return name;
  }

  freeName(rawName, self) {
    const name = Room.cleanName(rawName);
    const key = name.toLowerCase();
    if (this.members.some((m) => m !== self && m.name.toLowerCase() === key)) fail('That name is taken in this room.');
    return name;
  }

  setProfile(id, rawName, avatar) {
    const m = this.get(id);
    m.name = this.freeName(rawName, m);
    m.avatar = Avatar.clean(avatar);
    this.changed();
  }

  join(rawName, avatar, bot = false) {
    const name = this.freeName(rawName);
    // En riktig spelare får alltid plats före en datorspelare
    if (this.members.length >= MAX_PLAYERS && !bot && this.phase === 'lobby') {
      const spare = this.members.findLast((m) => m.bot);
      if (spare) this.remove(spare);
    }
    if (this.members.length >= MAX_PLAYERS) fail('The room is full.');
    const member = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      seat: this.freeSeats()[0],
      joined: this.joined++,
      name,
      avatar: Avatar.clean(avatar),
      bot,
      connected: true,
      away: false,
      left: false,
      awayTimers: [],
      ...this.blankMatch(false),
    };
    this.members.push(member);
    this.sortSeats();
    if (!this.hostId && !bot) this.hostId = member.id;
    this.changed();
    return member;
  }

  // Stolarna är numrerade 1–6 från höger, samma ordning som korten delas i
  freeSeats() { return Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1).filter((n) => !this.members.some((m) => m.seat === n)); }
  sortSeats() { this.members.sort((a, b) => a.seat - b.seat); }

  sit(id, seat) {
    const m = this.get(id);
    if (this.phase !== 'lobby') fail('You can only change seats before the match.');
    if (!Number.isInteger(seat) || seat < 1 || seat > MAX_PLAYERS) fail('Unknown seat.');
    const other = this.members.find((x) => x.seat === seat);
    if (other === m) return;
    if (other && !other.bot) fail('That seat is taken.');
    if (other) other.seat = m.seat; // en datorspelare byter gärna plats
    m.seat = seat;
    this.sortSeats();
    this.changed();
  }

  setPublic(id, open) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('The match has already started.');
    this.public = open === true;
    this.changed();
  }

  addBot(id) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('The match has already started.');
    const { name, avatar } = Bots.profile(this.members.map((m) => m.name.toLowerCase()));
    return this.join(name, avatar, true);
  }

  removeBot(id, botId) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('The match has already started.');
    const m = this.get(botId);
    if (m?.bot) this.remove(m);
  }

  // Ger varje datorspelare tid att tänka när det är något den ska göra
  wakeBots() {
    for (const m of this.members) {
      if (!m.bot) continue;
      const job = Bots.task(this, m);
      if (job?.key === m.botKey) continue;
      clearTimeout(m.botTimer);
      m.botKey = job?.key;
      if (!job) continue;
      m.botTimer = setTimeout(() => {
        if (this.destroyed || Bots.task(this, m)?.key !== job.key) return;
        try { job.run(); } catch (err) { if (!(err instanceof GameError)) throw err; }
      }, this.t.bot * (0.6 + Math.random() * 0.8));
    }
  }

  blankMatch(playing) {
    return {
      playing, balance: this.stakes.buyIn, invested: this.stakes.buyIn, rebuys: 0, rebought: false, passed: false, eliminated: 0, wins: 0, out: false, outRound: 0, bet: 0, hands: [], hasSplit: false,
      side: { pairs: 0, plus3: 0 }, sideResults: null, roundStart: this.stakes.buyIn, roundNet: 0, history: [],
      tipsy: 0, glass: null, drinks: 0, nextDrink: 0,
      stats: { won: 0, lost: 0, push: 0, blackjacks: 0, best: 0, side: 0, rebuys: 0, drinks: 0 },
    };
  }

  get(id) { return this.members.find((m) => m.id === id); }
  byToken(token) { return this.members.find((m) => !m.left && m.token === token); }
  isEmpty() { return !this.members.some((m) => !m.left && !m.bot); }
  anyoneConnected() { return this.members.some((m) => m.connected && !m.bot); }
  active() { return this.members.filter((m) => m.playing && !m.out); }
  bank() { return this.bankId ? this.get(this.bankId) : null; }
  bettors() { return this.active().filter((m) => m.id !== this.bankId); }
  bankGame() { return this.final || BANK_MODES.includes(this.mode); }
  needed() { return this.bankGame() ? 2 : 1; }
  alive() { return this.members.filter((m) => m.playing && !m.eliminated && !m.left); }
  net(m) { return this.total(m) - m.invested; }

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
    clearTimeout(m.botTimer);
    m.awayTimers.forEach(clearTimeout);
    m.awayTimers = [];
  }

  markAway(m) {
    m.away = true;
    if (this.phase === 'betting') this.checkBets();
    else if (this.phase === 'playing' && this.turn.playerId === m.id && !this.busy) this.armTurn();
    if (this.prompt && this.bankId === m.id) this.runPrompt();
    this.checkRebuy();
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
    this.checkRebuy();
    if (this.phase !== 'between') this.changed();
  }

  ensureHost(fromSeat) {
    const host = this.get(this.hostId);
    if (host && !host.left && !host.hostExpired) return;
    const seat = host ? host.seat : fromSeat ?? 0;
    const here = this.members.filter((m) => m.connected && !m.left && !m.bot);
    const next = here.find((m) => m.seat > seat) || here[0];
    if (next) this.hostId = next.id;
    else if (!host) this.hostId = this.members.find((m) => !m.left && !m.bot)?.id ?? null;
  }

  // ---------- matchen ----------

  requireHost(id) {
    if (id !== this.hostId) fail('Only the host can do that.');
  }

  setRounds(id, rounds) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('The match has already started.');
    if (!ROUND_CHOICES.includes(rounds)) fail('Choose 5, 10 or 20 rounds.');
    this.totalRounds = rounds;
    this.changed();
  }

  setMode(id, mode) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('The match has already started.');
    if (!MODES.includes(mode)) fail('Unknown game mode.');
    this.mode = mode;
    this.changed();
  }

  setStakes(id, level) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('The match has already started.');
    if (!Number.isInteger(level) || !STAKES[level]) fail('Unknown stakes.');
    this.level = level;
    this.stakes = STAKES[level];
    this.changed();
  }

  // De som får plats vid bordet i nästa match. Resten tittar på.
  lineup() {
    return this.mode > TOURNAMENT ? this.members.filter((m) => m.connected).sort((a, b) => a.bot - b.bot || a.joined - b.joined).slice(0, this.mode) : this.members;
  }

  start(id) {
    this.requireHost(id);
    if (this.phase !== 'lobby') fail('The match has already started.');
    const need = Math.max(2, this.mode);
    if (this.members.filter((m) => m.connected).length < need) fail(`You need at least ${need} players.`);
    const lineup = this.lineup();
    for (const m of this.members) Object.assign(m, this.blankMatch(lineup.includes(m)));
    this.round = 0;
    this.lastBankSeat = 0;
    this.houseUntil = 0;
    this.shoe.shuffle();
    this.stage = 0;
    this.final = false;
    this.lastOut = null;
    if (this.mode === TOURNAMENT) this.startStage();
    else this.beginRound();
  }

  playAgain(id) {
    this.requireHost(id);
    if (this.phase !== 'finished') fail('The match is not over.');
    for (const m of this.members.filter((x) => x.longGone)) this.remove(m);
    if (this.mode === TOURNAMENT) this.stakes = STAKES[this.level];
    this.final = false;
    this.stage = 0;
    for (const m of this.members) Object.assign(m, this.blankMatch(false));
    this.phase = 'lobby';
    this.round = 0;
    this.changed();
  }

  // redo: dealern lämnade innan korten delats ut, så rundan börjar om med en ny
  beginRound(redo = false) {
    for (const m of this.members) {
      m.balance += m.bet && !m.hands.length ? m.bet + m.side.pairs + m.side.plus3 : 0;
      Object.assign(m, { bet: 0, hands: [], hasSplit: false, side: { pairs: 0, plus3: 0 }, sideResults: null });
    }
    if (redo) this.round--;
    this.phase = 'between';
    for (const m of this.members.filter((x) => x.left)) this.remove(m);
    for (const m of this.members) if (m.rebought) this.seatAgain(m);
    if (this.stage) {
      if (this.alive().length < 2) return this.finish();
      if (this.alive().length === 2 && !this.final) return this.startStage(); // någon har lämnat
      if (this.final) {
        if (this.alive().some((m) => m.wins >= FINAL_WINS)) return this.finish();
        if (this.replay) this.round--; // en push räknas inte
      } else if (this.round >= this.totalRounds) return this.endStage();
    } else if (this.round >= this.totalRounds) return this.finish();
    if (this.active().length < this.needed()) {
      if (!this.rebuyClosed && this.canStillRebuy()) return this.waitForRebuy();
      return this.stage ? this.endStage() : this.finish();
    }
    this.dealRound();
  }

  dealRound() {
    const active = this.active();
    this.rebuyClosed = false;
    this.replay = false;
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
    for (const m of this.members) {
      m.tipsy = Math.max(0, m.tipsy - 0.5); // det går över av sig självt
      if (!m.tipsy && this.round % 2) m.glass = null;
    }
    this.phase = 'betting';
    if (this.final) {
      // I finalen gäller bara vem som vinner handen, så insatsen är lika varje gång
      this.bettors().forEach((m) => this.placeBet(m, this.betMax(m)));
      this.after(this.t.deal * 1.6, () => this.closeBets());
    } else this.after(this.t.bet, () => this.closeBets(), true);
    this.changed();
  }

  // De som måste vara klara för att nästa runda ska börja direkt
  waiters() {
    const here = this.members.filter((m) => m.connected && !m.away && !m.left && !m.bot);
    const playing = here.filter((m) => m.playing && !m.out);
    return playing.length ? playing : here;
  }

  ready(id) {
    if (!['results', 'stage'].includes(this.phase)) return;
    const m = this.get(id);
    m.readyFor = this.pauseKey();
    if (this.waiters().every((x) => x.readyFor === this.pauseKey())) this.beginRound();
    else this.changed();
  }

  pauseKey() { return `${this.phase}${this.stage}-${this.seq}`; }

  // ---------- baren ----------

  // I finalen bjuder huset, så att marken bara handlar om korten
  drinkCost(item) { return this.final ? 0 : item.price * this.stakes.min; }

  mayDrink(m) {
    if (!m?.playing || m.out || m.left || ['lobby', 'finished', 'rebuy', 'stage'].includes(this.phase)) return false;
    // Dealerns marker täcker de andras insatser tills rundan är avgjord
    return m.id !== this.bankId || this.final || this.phase === 'results';
  }

  drink(id, itemId) {
    const m = this.get(id);
    const item = Bar.MENU.find((x) => x.id === itemId);
    if (!item) fail('That is not on the menu.');
    if (!this.mayDrink(m)) fail(m?.id === this.bankId ? 'The dealer drinks after the hand.' : 'The bar is closed right now.');
    if (Date.now() < m.nextDrink) fail('One at a time. Your drink is on its way.');
    if (item.kick > 0 && m.tipsy + item.kick > Bar.LIMIT) fail("You've had enough for now. How about some water?");
    const cost = this.drinkCost(item);
    if (cost && m.balance - cost < this.stakes.min) fail('You need those chips for your next bet.');
    m.balance -= cost;
    m.roundStart -= cost; // baren räknas inte som en förlorad hand
    m.tipsy = Math.max(0, m.tipsy + item.kick);
    m.glass = item.id;
    m.drinks++;
    m.stats.drinks++;
    m.nextDrink = Date.now() + this.t.drink;
    this.changed();
  }

  // ---------- nytt inköp ----------

  mayRebuy(m) {
    return m.playing && m.out && !m.eliminated && !m.rebought && !m.left && !this.final && !['lobby', 'finished', 'stage'].includes(this.phase) &&
      !(this.phase === 'results' && this.round >= this.totalRounds);
  }

  canStillRebuy() { return this.members.some((m) => m.playing && m.out && !m.eliminated && !m.left && !m.away && !m.passed); }

  seatAgain(m) {
    Object.assign(m, { out: false, outRound: 0, rebought: false, passed: false, bet: 0, hands: [], sideResults: null, side: { pairs: 0, plus3: 0 }, roundStart: m.balance, roundNet: 0 });
  }

  rebuy(id) {
    const m = this.get(id);
    if (!m || !this.mayRebuy(m)) fail('You cannot rebuy right now.');
    m.balance += this.stakes.buyIn;
    m.invested += this.stakes.buyIn;
    m.rebuys++;
    m.stats.rebuys++;
    m.rebought = true; // sitter med från nästa runda
    if (this.phase === 'betting') this.seatAgain(m);
    else if (this.phase === 'rebuy') return this.beginRound();
    this.changed();
  }

  sitOut(id) {
    const m = this.get(id);
    if (!m || this.phase !== 'rebuy' || !m.out) return;
    m.passed = true;
    this.checkRebuy();
    this.changed();
  }

  waitForRebuy() {
    this.phase = 'rebuy';
    this.turn = null;
    this.bankId = null;
    this.dealer = { cards: [], revealed: false };
    this.after(this.t.rebuy, () => this.closeRebuy(), true);
    this.changed();
  }

  checkRebuy() { if (this.phase === 'rebuy' && !this.canStillRebuy()) this.closeRebuy(); }

  closeRebuy() {
    this.rebuyClosed = true;
    this.beginRound();
  }

  // ---------- turneringen ----------

  // Alla som är kvar får en ny, större stapel. När två är kvar är det final.
  startStage() {
    const alive = this.alive();
    const leader = this.stage ? [...alive].sort((a, b) => this.net(b) - this.net(a))[0] : alive[crypto.randomInt(alive.length)];
    this.stage++;
    this.stakes = STAKES[Math.min(this.level + this.stage - 1, STAKES.length - 1)];
    this.final = alive.length === 2;
    for (const m of alive) {
      Object.assign(m, { balance: this.stakes.buyIn, invested: this.stakes.buyIn, rebuys: 0, wins: 0, passed: false, history: [] });
      this.seatAgain(m);
    }
    this.round = this.extra = this.houseUntil = 0;
    this.replay = false;
    this.totalRounds = this.final ? 3 : STAGE_ROUNDS;
    this.lastBankSeat = leader.seat - 1; // den som ledde är dealer först i finalen
    this.bankId = this.turn = this.house = null;
    this.dealer = { cards: [], revealed: false };
    this.phase = 'stage';
    this.after(this.t.stage, () => this.beginRound(), true);
    this.changed();
  }

  endStage() {
    const alive = this.alive().sort((a, b) => this.net(b) - this.net(a) || (b.outRound || 999) - (a.outRound || 999));
    const last = alive.at(-1);
    const tied = alive.filter((m) => this.net(m) === this.net(last) && m.outRound === last.outRound);
    // Lika i botten: en runda till, högst tre. Därefter får lotten avgöra.
    if (tied.length > 1 && this.extra < 3 && tied.some((m) => !m.out)) {
      this.extra++;
      this.totalRounds = this.round + 1;
      return this.dealRound();
    }
    const loser = tied[crypto.randomInt(tied.length)];
    Object.assign(loser, { eliminated: this.stage, out: true, bet: 0, hands: [] });
    this.lastOut = { id: loser.id, name: loser.name, avatar: loser.avatar, place: alive.length };
    this.startStage();
  }

  pickDealer(active) {
    if (this.bankGame()) {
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
    const own = R.maxBet(m.balance, this.stakes);
    const bank = this.bank();
    if (!bank) return own;
    return Math.min(own, Math.max(this.stakes.min, R.maxBet(bank.balance / this.bettors().length, this.stakes)));
  }

  bet(id, amount, pairs = 0, plus3 = 0) {
    const m = this.get(id);
    if (id === this.bankId) fail('You are the dealer this round.');
    if (this.phase !== 'betting' || !m?.playing || m.out) fail('You cannot bet right now.');
    if (m.bet) fail('You have already bet.');
    if (!R.isValidBet(amount, m.balance, this.stakes) || amount > this.betMax(m)) fail('Invalid bet.');
    if (!R.isValidSide(pairs, this.stakes) || !R.isValidSide(plus3, this.stakes) || amount + pairs + plus3 > m.balance) fail('Invalid side bet.');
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
    if (id !== this.bankId) fail('You are not the dealer.');
    if (this.prompt) this.runPrompt();
  }

  closeBets() {
    const players = this.bettors();
    for (const m of players) {
      if (!m.bet) this.placeBet(m, this.stakes.min);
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
    if (this.phase !== 'playing' || this.turn.playerId !== id) fail('It is not your turn.');
    if (seq !== this.seq || this.busy) return; // gammalt klick, till exempel dubbeltryck
    const m = this.get(id);
    if (!R.legalActions(m.hands[this.turn.handIndex], m.balance, m.hasSplit).includes(action)) {
      fail('That move is not allowed.');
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
      m.hands = hand.cards.map((c) => this.newHand([c], hand.bet, true));
      return this.dealSplit(m);
    }
    // 21 eller mer: det finns inget kvar att välja
    for (const h of m.hands) if (R.handValue(h.cards).value >= 21) h.done = true;
    if (action === 'stand') return this.nextTurn();
    this.busy = true;
    this.after(this.t.draw, () => { this.busy = false; this.nextTurn(); });
    this.changed();
  }

  // Paret glider isär, sedan delas ett kort i taget ut precis som i den vanliga utdelningen
  dealSplit(m) {
    this.busy = true;
    const waiting = [...m.hands];
    const aces = m.hands[0].cards[0].rank === 'A';
    const step = () => {
      const h = waiting.shift();
      if (!h) {
        this.busy = false;
        return this.nextTurn();
      }
      h.cards.push(this.shoe.draw());
      if (aces || R.handValue(h.cards).value >= 21) h.done = true;
      this.after(waiting.length ? this.t.deal : this.t.draw, step);
      this.changed();
    };
    this.after(this.t.deal * 0.7, step);
    this.changed();
  }

  dealerTurn() {
    this.phase = 'dealer';
    this.turn = null;
    // Finns ingen hand att slå behöver dealern inte dra fler kort
    const contested = this.order.some((id) => this.get(id).hands.some(
      (h) => !R.isBust(h.cards) && !R.isBlackjack(h.cards, h.fromSplit)));
    const wait = this.t.dealer * (this.final ? 1.5 : 1); // finalen ska kännas i magen
    const step = () => {
      if (!contested || !R.dealerShouldDraw(this.dealer.cards)) {
        this.after(wait, () => this.settle());
      } else {
        this.ask('draw', wait, () => {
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
      if (m.balance < this.stakes.min) {
        m.out = true;
        m.outRound = this.round;
      }
    }
    if (this.final) this.scoreFinal();
    this.phase = 'results';
    this.after(this.t.results, () => this.beginRound(), true);
    this.changed();
  }

  scoreFinal() {
    const player = this.get(this.order[0]);
    const net = player.hands.reduce((sum, h) => sum + Math.sign(h.result.net) * h.bet, 0);
    this.replay = net === 0;
    if (net > 0) player.wins++;
    else if (net < 0) this.bank().wins++;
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

  changed() {
    this.wakeBots();
    this.onChange(this);
  }

  // Saldo plus det som ligger på bordet, så att listan inte hoppar när någon satsar
  total(m) {
    if (this.phase === 'results' || this.phase === 'finished') return m.balance;
    const sides = m.bet && !m.sideResults ? m.side.pairs + m.side.plus3 : 0;
    return m.balance + sides + (m.hands.length ? m.hands.reduce((s, h) => s + h.bet, 0) : m.bet);
  }

  standings() {
    // Nya inköp räknas bort, annars skulle det löna sig att åka ut
    const list = this.members.filter((m) => m.playing && !m.left)
      .map((m) => ({
        id: m.id, name: m.name, chips: this.total(m), net: this.net(m), out: m.out && !m.rebought, outRound: m.outRound, avatar: m.avatar,
        stats: m.stats, history: m.history.slice(-6), rebuys: m.rebuys, eliminated: m.eliminated, wins: m.wins,
      }))
      .sort((a, b) => (b.eliminated || 99) - (a.eliminated || 99) || b.wins - a.wins || b.net - a.net || b.outRound - a.outRound);
    list.forEach((p, i) => {
      const prev = list[i - 1];
      const same = prev && !p.eliminated && !prev.eliminated && prev.wins === p.wins && prev.net === p.net && prev.outRound === p.outRound;
      p.place = same ? prev.place : i + 1;
    });
    return list.map(({ outRound, ...p }) => p);
  }

  // Vad turneringen kommer att innehålla med dem som är här nu
  ladder() {
    const n = this.members.length;
    return Array.from({ length: Math.max(1, n - 1) }, (_, i) => ({ players: Math.max(2, n - i), ...STAKES[Math.min(this.level + i, STAKES.length - 1)] }));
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
      stakes: this.stakes,
      level: this.level,
      levels: this.phase === 'lobby' ? STAKES : null,
      ladder: this.phase === 'lobby' && this.mode === TOURNAMENT ? this.ladder() : null,
      tournament: this.stage ? { stage: this.stage, final: this.final, left: this.alive().length, tie: this.extra > 0, lastOut: this.lastOut, replay: !!this.replay } : null,
      rebuy: me && this.mayRebuy(me) ? { cost: this.stakes.buyIn, canPass: this.phase === 'rebuy' && !me.passed } : null,
      lineup: this.phase === 'lobby' ? this.lineup().map((m) => m.id) : [],
      hostId: this.hostId,
      public: this.public,
      you: forId,
      seq: this.seq,
      remaining: this.deadline === null ? null : Math.max(0, this.deadline - Date.now()),
      phaseMs: this.phaseMs,
      reshuffled: this.reshuffled,
      turn: this.turn,
      busy: this.busy,
      bankId: this.bankId,
      prompt: this.prompt && { type: this.prompt, mine: forId === this.bankId },
      ready: ['results', 'stage'].includes(this.phase) && this.waiters().includes(me)
        ? { mine: me.readyFor === this.pauseKey(), left: this.waiters().filter((m) => m.readyFor !== this.pauseKey()).length } : null,
      actions: myTurn && !this.busy ? R.legalActions(me.hands[this.turn.handIndex], me.balance, me.hasSplit) : [],
      betLimits: canBet ? { min: this.stakes.min, max: this.betMax(me), side: this.stakes.side, balance: me.balance } : null,
      bar: this.mayDrink(me) ? { limit: Bar.LIMIT, menu: Bar.MENU.map((x) => ({ ...x, cost: this.drinkCost(x) })) } : null,
      dealer: {
        name: bank ? bank.name : this.house?.name || 'Dealer',
        avatar: bank ? bank.avatar : this.house?.avatar || null,
        house: bank || !this.house ? null : HOUSE_DEALERS.indexOf(this.house.name),
        isNew: this.newDealer,
        cards: this.dealer.cards.map((c, i) => (this.dealer.revealed || i !== 1 ? c : { id: c.id, hidden: true })),
        ...R.handValue(shown),
        blackjack: this.dealer.revealed && R.isBlackjack(this.dealer.cards),
      },
      players: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        seat: m.seat,
        avatar: m.avatar,
        side: m.side,
        bot: m.bot,
        sideResults: m.sideResults,
        roundNet: m.roundNet,
        connected: m.connected,
        playing: m.playing,
        out: m.out,
        rebought: m.rebought,
        eliminated: m.eliminated,
        wins: m.wins,
        balance: m.balance,
        tipsy: m.tipsy,
        glass: m.glass,
        drinks: m.drinks,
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

module.exports = { Room, GameError, MAX_PLAYERS, ROUND_CHOICES, MODES, STAKES, TOURNAMENT, HOUSE_DEALERS, DEFAULT_TIMINGS };
