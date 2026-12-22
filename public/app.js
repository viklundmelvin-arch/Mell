'use strict';
const $ = (id) => document.getElementById(id);
const socket = io();
const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK = { J: 'Kn', Q: 'D', K: 'K', A: 'A' }; // svenska kortbeteckningar
const EMOJIS = ['👏', '😂', '😱', '😭', '🔥', '🍀'];
const KEY = 'blackjack-session';

let state = null;
let session = null;
let endsAt = null;
let wantedBet = 0; // 0 = inga marker framlagda än
let betting = false;
let shownTurn = null;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const num = (n) => n.toLocaleString('sv-SE');
const MODE = { 0: 'Öppet bord', 2: '1v1', 3: '1v1v1', 4: '1v1v1v1', 5: '5 spelare', 6: '6 spelare' };
const MODE_INFO = [
  [2, 'Duell', 'Du mot en kompis'],
  [3, 'Trekamp', 'Tre spelare, en vinnare'],
  [4, 'Fyrkamp', 'Fyra runt bordet'],
  [5, 'Femkamp', 'Fem runt bordet'],
  [6, 'Fullt bord', 'Alla sex platser'],
  [0, 'Öppet bord', 'Alla som går med spelar'],
];
const signed = (n) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '±0');

// ---------- session ----------
// sessionStorage gör att varje flik är sin egen spelare. localStorage hjälper den
// som stängt fliken att komma tillbaka på samma enhet.
const store = {
  read(s) { try { return JSON.parse(s.getItem(KEY)); } catch { return null; } },
  save(v) { for (const s of [sessionStorage, localStorage]) try { s.setItem(KEY, JSON.stringify(v)); } catch { /* privat läge */ } },
  clear() {
    try {
      sessionStorage.removeItem(KEY);
      if (!session || store.read(localStorage)?.token === session.token) localStorage.removeItem(KEY);
    } catch { /* privat läge */ }
  },
};

function call(event, data = {}) {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, data, (err, res) => {
      const r = err ? { ok: false, error: 'Servern svarar inte.' } : res;
      if (!r.ok) toast(r.error);
      resolve(r);
    });
  });
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

function enter(res) {
  session = { code: res.code, token: res.token, name: res.name };
  store.save(session);
  history.replaceState(null, '', `?rum=${res.code}`);
}

function goHome(message) {
  store.clear();
  session = null;
  state = null;
  $('resume').hidden = true;
  show('home');
  if (message) toast(message);
}

socket.on('connect', async () => {
  $('offline').hidden = true;
  const own = session || store.read(sessionStorage);
  if (own) {
    const res = await call('resume', own);
    if (res.status === 'resumed') enter(res);
    else if (res.ok) { session = own; goHome('Rummet finns inte längre.'); }
    return;
  }
  const old = store.read(localStorage);
  const invited = new URLSearchParams(location.search).get('rum');
  if (old && (!invited || invited.toUpperCase() === old.code)) {
    const res = await call('resume', { ...old, onlyIfAway: true });
    if (res.status === 'resumed') return enter(res);
    if (res.status === 'busy') {
      $('resume').textContent = `Fortsätt som ${res.name}`;
      $('resume').hidden = false;
      $('resume').onclick = async () => {
        const r = await call('resume', old);
        if (r.status === 'resumed') enter(r);
        else goHome('Rummet finns inte längre.');
      };
    }
  }
  if (!state) show('home');
});
let replaced = false;
socket.on('replaced', () => { replaced = true; });
socket.on('disconnect', () => {
  if (replaced) {
    $('offline').textContent = 'Spelet är öppet i en annan flik.';
    try { sessionStorage.removeItem(KEY); } catch { /* privat läge */ }
  }
  $('offline').hidden = false;
});

// ---------- startsida och lobby ----------
$('code').value = (new URLSearchParams(location.search).get('rum') || '').slice(0, 4).toUpperCase();

async function submitHome(event, data) {
  if (!$('name').value.trim()) { $('name').focus(); return toast('Skriv ditt namn först.'); }
  const res = await call(event, { name: $('name').value, ...data });
  if (res.ok) enter(res);
}
$('homeForm').onsubmit = (e) => {
  e.preventDefault();
  if (!$('code').value.trim()) return toast('Välj ett spel eller skriv en rumskod.');
  if ($('code').value.trim().length !== 4) { $('code').focus(); return toast('Koden ska ha 4 tecken.'); }
  submitHome('join', { code: $('code').value });
};
function modeCards(box, onPick) {
  for (const [mode, title, text] of MODE_INFO) {
    const b = el('button', 'mode');
    b.type = 'button';
    b.dataset.mode = mode;
    const seats = el('span', 'seats-icon');
    seats.setAttribute('aria-hidden', 'true');
    const n = mode || 6;
    for (let i = 0; i < n; i++) {
      const t = (i * 2) / (n - 1) - 1;
      const dot = el('i', !mode && i > 1 ? 'maybe' : '');
      dot.style.left = `${50 + t * 42}%`;
      dot.style.top = `${74 - t * t * 46}%`;
      seats.append(dot);
    }
    b.append(seats, el('b', '', title), el('span', 'vs', mode && mode < 5 ? MODE[mode] : mode ? `${mode} spelare` : '2–6 spelare'), el('small', '', text));
    b.onclick = () => onPick(mode);
    box.append(b);
  }
}
modeCards($('homeModes'), (mode) => submitHome('create', { mode }));
modeCards($('lobbyModes'), (mode) => call('mode', { mode }));
if ($('code').value) $('homeForm').insertBefore($('joinBox'), $('newBox')); // inbjuden: koden först

$('share').onclick = async () => {
  const url = $('link').value;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: 'Blackjack', text: `Spela blackjack med mig! Kod: ${state.code}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  // Urklipp kräver https, så över wifi med http används den äldre metoden
  let copied = false;
  try { await navigator.clipboard.writeText(url); copied = true; } catch {
    $('link').select();
    copied = document.execCommand('copy');
  }
  toast(copied ? 'Länken är kopierad.' : 'Markera länken och kopiera den.');
};
document.querySelectorAll('[data-rounds]').forEach((b) => { b.onclick = () => call('rounds', { rounds: Number(b.dataset.rounds) }); });
$('start').onclick = () => call('start');
$('again').onclick = () => call('again');
document.querySelectorAll('.leave').forEach((b) => {
  b.onclick = async () => {
    const midGame = !['lobby', 'finished'].includes(state.phase) && state.players.find((p) => p.id === state.you)?.playing;
    if (midGame && !confirm('Vill du lämna matchen? Du förlorar din plats och dina marker.')) return;
    if ((await call('leave')).ok) { history.replaceState(null, '', '/'); $('code').value = ''; goHome(); }
  };
});

// ---------- satsa och spela ----------
const CHIPS = [500, 100, 50, 10];
function chipStack(amount) {
  const stack = el('div', 'stack');
  let rest = amount;
  for (const c of CHIPS) {
    for (; rest >= c && stack.children.length < 6; rest -= c) stack.append(el('span', `chip c${c}`));
  }
  [...stack.children].forEach((c, i) => { c.style.zIndex = i; });
  stack.setAttribute('aria-hidden', 'true');
  return stack;
}
function drawBet() {
  const { max } = state.betLimits;
  wantedBet = Math.min(wantedBet, max);
  $('betGo').textContent = wantedBet ? `Satsa ${num(wantedBet)}` : 'Välj marker';
  $('betGo').disabled = !wantedBet;
  $('betClear').disabled = !wantedBet;
  $('betMax').disabled = wantedBet >= max;
  document.querySelectorAll('[data-chip]').forEach((b) => { b.disabled = wantedBet + Number(b.dataset.chip) > max; });
  drawSpot(state.you, wantedBet, true);
}
function setBet(v) { if (v > wantedBet) Sound.play('chip'); wantedBet = v; drawBet(); }
document.querySelectorAll('[data-chip]').forEach((b) => { b.onclick = () => setBet(wantedBet + Number(b.dataset.chip)); });
$('betClear').onclick = () => setBet(0);
$('betMax').onclick = () => setBet(state.betLimits.max);

// Rutan på filten där markerna läggs innan korten delas ut
function drawSpot(id, amount, pending) {
  const spot = document.querySelector(`[data-seat="${CSS.escape(id)}"] .spot`);
  if (!spot || spot.dataset.amount === String(amount)) return;
  spot.dataset.amount = amount;
  spot.replaceChildren(...(amount ? [chipStack(amount)] : []));
  spot.classList.toggle('pending', !!pending);
}
$('betGo').onclick = () => {
  if (betting) return;
  betting = true;
  call('bet', { amount: wantedBet }).then(() => { betting = false; });
};
document.querySelectorAll('[data-action]').forEach((b) => {
  b.onclick = () => call('action', { action: b.dataset.action, seq: state.seq });
});

for (const emoji of EMOJIS) {
  const b = el('button', '', emoji);
  b.type = 'button';
  b.setAttribute('aria-label', `Skicka ${emoji}`);
  b.onclick = () => socket.emit('react', { emoji });
  $('reactions').append(b);
}
socket.on('reaction', ({ id, emoji }) => {
  const seat = document.querySelector(`[data-seat="${CSS.escape(id)}"]`);
  if (!seat) return;
  seat.querySelectorAll('.pop').forEach((n) => n.remove());
  const pop = el('span', 'pop', emoji);
  seat.append(pop);
  setTimeout(() => pop.remove(), 2000);
});

// ---------- kort ----------
function paintFace(face, card) {
  const red = card.suit === 'H' || card.suit === 'D';
  face.className = `face${red ? ' red' : ''}`;
  const rank = RANK[card.rank] || card.rank;
  face.replaceChildren(el('span', rank.length > 1 ? 'two' : '', rank), el('span', 's1', SUIT[card.suit]), el('span', 's2', SUIT[card.suit]));
}
function makeCard(card) {
  const n = el('div', `card${card.hidden ? ' down' : ''}`);
  n.dataset.id = card.id;
  const inner = el('div', 'inner');
  const face = el('div', 'face');
  if (!card.hidden) paintFace(face, card);
  inner.append(face, el('div', 'back'));
  n.append(inner);
  return n;
}
// Behåller kort som redan ligger på bordet, så att bara nya kort animeras
function syncCards(box, cards) {
  const ids = new Set(cards.map((c) => String(c.id)));
  [...box.children].forEach((n) => { if (!ids.has(n.dataset.id)) n.remove(); });
  cards.forEach((c, i) => {
    let n = box.children[i];
    if (!n || n.dataset.id !== String(c.id)) {
      n = makeCard(c);
      box.insertBefore(n, box.children[i] || null);
    } else if (!c.hidden && n.classList.contains('down')) {
      paintFace(n.querySelector('.face'), c);
      n.classList.remove('down');
    }
  });
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', cards.map((c) => (c.hidden ? 'dolt kort' : (RANK[c.rank] || c.rank) + SUIT[c.suit])).join(', ') || 'inga kort');
}
const valueText = (h) => (!h.cards.length ? '' : h.soft && h.value < 21 && !h.done ? `${h.value - 10} / ${h.value}` : String(h.value));

// ---------- rita ----------
function show(id) {
  const changed = $(id).hidden;
  for (const p of ['home', 'lobby', 'game', 'finished']) $(p).hidden = p !== id;
  if (changed) window.scrollTo(0, 0);
}

socket.on('state', (s) => {
  playSounds(state, s);
  state = s;
  endsAt = s.remaining === null ? null : performance.now() + s.remaining;
  if (s.phase === 'lobby') { drawLobby(); show('lobby'); }
  else if (s.phase === 'finished') { drawFinished(); show('finished'); }
  else { drawGame(); show('game'); followTurn(); }
});

const isHost = () => state.you === state.hostId;
const nameOf = (id) => state.players.find((p) => p.id === id)?.name || '';
const possessive = (name) => (/[sxz]$/i.test(name) ? name : `${name}s`);

function drawLobby() {
  $('lobbyCode').textContent = state.code;
  $('link').value = `${location.origin}/?rum=${state.code}`;
  $('lobbyCount').textContent = `Spelare (${state.players.length} av 6)`;
  $('lobbyList').replaceChildren(...state.players.map((p) => {
    const li = el('li');
    const notes = [p.id === state.you && 'du', p.id === state.hostId && 'värd', !p.connected ? 'frånkopplad' : !state.lineup.includes(p.id) && 'tittar på'].filter(Boolean);
    li.append(el('span', 'grow', p.name), el('small', '', notes.join(', ')));
    return li;
  }));
  document.querySelectorAll('[data-rounds]').forEach((b) => {
    b.setAttribute('aria-pressed', Number(b.dataset.rounds) === state.totalRounds);
    b.disabled = !isHost();
  });
  document.querySelectorAll('#lobbyModes .mode').forEach((b) => {
    b.setAttribute('aria-pressed', Number(b.dataset.mode) === state.mode);
    b.disabled = !isHost();
  });
  const need = state.mode || 2;
  const enough = state.players.filter((p) => p.connected).length >= need;
  $('start').hidden = !isHost();
  $('start').disabled = !enough;
  $('lobbyInfo').textContent = !enough ? `${state.mode ? MODE[state.mode] : 'Matchen'} kräver ${state.mode ? '' : 'minst '}${need} spelare. Dela länken så fler kan gå med.` : isHost() ? '' : `Väntar på att ${nameOf(state.hostId)} startar matchen.`;
}

function statusText(me) {
  const watching = !me.playing ? (state.mode ? 'Du tittar på den här matchen.' : 'Du tittar på och är med nästa match.') : me.out ? 'Du är ute och tittar på.' : null;
  switch (state.phase) {
    case 'betting': return watching || (state.betLimits ? 'Lägg din insats' : 'Väntar på de andras insatser');
    case 'dealing': return 'Korten delas ut';
    case 'playing':
      if (state.turn.playerId !== state.you) return `${possessive(nameOf(state.turn.playerId))} tur`;
      return me.hands.length > 1 ? `Din tur, hand ${state.turn.handIndex + 1} av 2` : 'Din tur';
    case 'dealer': return 'Dealern spelar';
    default: {
      if (watching && !me.hands.length) return watching;
      const net = me.hands.reduce((sum, h) => sum + h.result.net, 0);
      return net > 0 ? `Du vann ${num(net)}` : net < 0 ? `Du förlorade ${num(-net)}` : 'Lika, du får tillbaka insatsen';
    }
  }
}

function drawGame() {
  const me = state.players.find((p) => p.id === state.you);
  $('roundInfo').textContent = `${MODE[state.players.filter((p) => p.playing).length] || ''} · Runda ${state.round} av ${state.totalRounds}`.replace(/^ · /, '');
  $('gameCode').textContent = state.code;
  $('board').replaceChildren(...state.standings.map((p) => {
    const li = el('li', `${p.place === 1 ? 'first' : ''}${p.id === state.you ? ' me' : ''}`);
    li.append(el('span', 'place', `${p.place}.`), el('span', 'nm', p.name), el('b', '', num(p.chips)));
    return li;
  }));

  syncCards($('dealerCards'), state.dealer.cards);
  $('dealerValue').textContent = state.dealer.cards.length ? (state.dealer.blackjack ? 'Blackjack' : String(state.dealer.value)) : '';
  $('tableNote').textContent = state.phase === 'betting' && state.reshuffled ? 'Kortleken är omblandad.'
    : ['dealer', 'results'].includes(state.phase) && state.dealer.value > 21 ? 'Dealern gick över 21.' : '';

  drawSeats();
  $('status').textContent = statusText(me);
  $('betBox').hidden = !state.betLimits;
  if (state.betLimits) drawBet();
  $('actions').hidden = !state.actions.length;
  document.querySelectorAll('[data-action]').forEach((b) => { b.hidden = !state.actions.includes(b.dataset.action); });
}

// Med många spelare på en liten skärm: följ med till den som spelar
function followTurn() {
  const id = state.turn?.playerId || (state.phase === 'betting' || state.phase === 'dealer' ? state.phase : shownTurn);
  if (id === shownTurn) return;
  shownTurn = id;
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const seat = state.turn && id !== state.you && document.querySelector(`[data-seat="${CSS.escape(id)}"]`);
  if (seat) seat.scrollIntoView({ block: 'nearest', behavior });
  else window.scrollTo({ top: 0, behavior });
}

function drawSeats() {
  const box = $('seats');
  const players = state.players.filter((p) => p.playing);
  document.querySelector('.felt').dataset.n = players.length;
  const ids = new Set(players.map((p) => p.id));
  [...box.children].forEach((n) => { if (!ids.has(n.dataset.seat)) n.remove(); });
  players.forEach((p, i) => {
    let seat = box.querySelector(`[data-seat="${CSS.escape(p.id)}"]`);
    if (!seat) {
      seat = el('article', 'seat');
      seat.dataset.seat = p.id;
      const head = el('div', 'seat-head');
      head.append(el('span', 'nm'), el('span', 'tag'));
      const plate = el('div', 'plate');
      plate.append(head, el('div', 'money'));
      seat.append(plate, el('div', 'spot'), el('div', 'hands'));
      box.append(seat);
    }
    if (box.children[i] !== seat) box.insertBefore(seat, box.children[i]);
    const turn = state.turn?.playerId === p.id;
    const net = state.phase === 'results' ? p.hands.reduce((sum, h) => sum + h.result.net, 0) : 0;
    seat.className = `seat${net > 0 ? ' won' : ''}${p.hands.length > 1 ? ' split' : ''}${p.id === state.you ? ' me' : ''}${turn ? ' turn' : ''}${p.out ? ' out' : ''}`;
    seat.querySelector('.nm').textContent = p.id === state.you ? `${p.name} (du)` : p.name;
    seat.querySelector('.tag').textContent = p.out ? 'Ute' : !p.connected ? 'Borta' : turn ? 'Spelar'
      : state.phase === 'betting' && p.bet ? 'Klar' : '';
    const saldo = el('span', '', 'Saldo ');
    saldo.append(el('b', '', num(p.balance)));
    const insats = el('span', '', 'Insats ');
    insats.append(el('b', '', p.bet ? num(p.bet) : '–'));
    seat.querySelector('.money').replaceChildren(saldo, insats);

    const spot = seat.querySelector('.spot');
    spot.hidden = p.hands.length > 0;
    const mine = p.id === state.you && state.betLimits;
    if (!mine) drawSpot(p.id, p.bet, false);
    Object.entries(seatSpot(players, p)).forEach(([k, v]) => seat.style.setProperty(k, v));

    const hands = seat.querySelector('.hands');
    while (hands.children.length > p.hands.length) hands.lastChild.remove();
    p.hands.forEach((h, k) => {
      let n = hands.children[k];
      if (!n) {
        n = el('div', 'hand');
        n.append(el('div', 'cards'), el('div', 'hand-info'));
        hands.append(n);
      }
      n.classList.toggle('now', p.hands.length > 1 && turn && state.turn.handIndex === k);
      syncCards(n.firstChild, h.cards);
      const info = [el('span', 'value', valueText(h))];
      if (h.result) {
        const label = { blackjack: 'Blackjack ', bust: 'Över 21 ', push: 'Lika ', win: 'Vinst ', lose: 'Förlust ' }[h.result.outcome];
        info.push(el('span', `res ${h.result.net > 0 ? 'plus' : h.result.net < 0 ? 'minus' : ''}`, label + signed(h.result.net)));
      } else if (h.blackjack) info.push(el('span', '', 'Blackjack'));
      else if (h.value > 21) info.push(el('span', '', 'Över 21'));
      else if (h.doubled) info.push(el('span', '', 'Dubblad'));
      if (!n.dataset.bet || n.dataset.bet !== String(h.bet)) {
        n.dataset.bet = h.bet;
        n.querySelector('.stack')?.remove();
        n.append(chipStack(h.bet));
      }
      n.querySelector('.hand-info').replaceChildren(...info);
    });
  });
}

// På breda skärmar sitter spelarna i en båge, med dig så nära mitten som det går
const SPREAD = { 1: 0, 2: 19, 3: 29, 4: 33, 5: 38, 6: 41 };
function seatSpot(players, p) {
  const n = players.length;
  const me = Math.max(0, players.findIndex((x) => x.id === state.you));
  const slot = (players.indexOf(p) - me + Math.floor((n - 1) / 2) + n) % n;
  const t = n > 1 ? (slot * 2) / (n - 1) - 1 : 0;
  const x = t * SPREAD[n];
  const lift = 45 * (1 - Math.sqrt(1 - (Math.abs(x) / 50) ** 2));
  return { '--x': `${50 + x}%`, '--lift': `${lift.toFixed(1)}%`, '--tilt': `${(-x * 0.36).toFixed(1)}deg` };
}

function drawFinished() {
  const list = state.standings;
  const top = list.filter((p) => p.place === 1);
  $('winner').textContent = !list.length ? 'Matchen är slut'
    : list.every((p) => p.out) ? 'Dealern tog allas marker'
      : top.length > 1 ? `Delad vinst: ${top.map((p) => p.name).join(' och ')}` : `${top[0].name} vann matchen`;
  const steps = list.slice(0, 3);
  $('podium').replaceChildren(...[steps[1], steps[0], steps[2]].filter(Boolean).map((p) => {
    const li = el('li', `p${p.place}`);
    li.append(el('span', 'nm', p.name), el('span', 'chips', `${num(p.chips)} marker`), el('div', 'step-box', p.place));
    return li;
  }));
  $('finalList').replaceChildren(...list.slice(3).map((p) => {
    const li = el('li');
    li.append(el('span', '', `${p.place}.`), el('span', 'grow', p.name), el('small', '', `${num(p.chips)} marker`));
    return li;
  }));
  $('again').hidden = !isHost();
  $('againInfo').textContent = isHost() ? '' : `Väntar på att ${nameOf(state.hostId)} startar en ny match.`;
}

[['A', 'S'], ['K', 'H']].forEach(([rank, suit], id) => $('heroCards').append(makeCard({ id, rank, suit })));

// ---------- ljud ----------
// Jämför förra läget med det nya och spelar det som hände däremellan
function playSounds(prev, next) {
  if (!prev || prev.code !== next.code) return;
  const cards = (s) => [...s.dealer.cards, ...s.players.flatMap((p) => p.hands.flatMap((h) => h.cards))];
  if (!['lobby', 'finished'].includes(next.phase)) {
    const before = new Set(cards(prev).map((c) => c.id));
    cards(next).filter((c) => !before.has(c.id)).slice(0, 3).forEach((_, i) => Sound.play('card', i * 0.16));
    if (prev.dealer.cards[1]?.hidden && next.dealer.cards[1] && !next.dealer.cards[1].hidden) Sound.play('flip');
    const staked = (s) => s.players.reduce((sum, p) => sum + p.bet, 0);
    if (staked(next) > staked(prev) && next.phase !== 'results') Sound.play('chip');
  }
  if (next.phase === 'results' && prev.phase !== 'results') {
    const me = next.players.find((p) => p.id === next.you);
    if (me?.hands.length) {
      const net = me.hands.reduce((sum, h) => sum + h.result.net, 0);
      Sound.play(me.hands.some((h) => h.result.outcome === 'blackjack') ? 'blackjack' : net > 0 ? 'win' : net < 0 ? 'lose' : 'push');
    }
  }
  const mine = (s) => s.phase === 'playing' && s.turn.playerId === s.you;
  if (mine(next) && !mine(prev)) Sound.play('turn', 0.15);
  if (next.phase === 'finished' && prev.phase !== 'finished') Sound.play('fanfare');
}
function drawSoundButton() {
  $('sound').textContent = Sound.on ? '🔊' : '🔇';
  $('sound').setAttribute('aria-label', Sound.on ? 'Stäng av ljudet' : 'Sätt på ljudet');
}
$('sound').onclick = () => { Sound.toggle(); drawSoundButton(); Sound.play('chip'); };
drawSoundButton();

let lastTick = null;
setInterval(() => {
  const left = endsAt === null || !state ? null : Math.max(0, endsAt - performance.now());
  const second = left === null ? null : Math.ceil(left / 1000);
  if (second !== lastTick) {
    lastTick = second;
    if (second > 0 && second <= 5 && (state.actions.length || state.betLimits)) Sound.play('tick');
  }
  $('clock').textContent = left === null ? '' : Math.ceil(left / 1000);
  $('clock').classList.toggle('low', left !== null && left < 6000);
  $('bar').style.transform = `scaleX(${left === null ? 0 : Math.min(1, left / state.phaseMs)})`;
}, 100);
