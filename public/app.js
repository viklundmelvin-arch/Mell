'use strict';
const $ = (id) => document.getElementById(id);
const socket = io();
const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const EMOJIS = ['👏', '😂', '😱', '😭', '🔥', '🍀'];
const KEY = 'blackjack-session';

let state = null;
let session = null;
let endsAt = null;
const wanted = { main: 0, pairs: 0, plus3: 0 }; // 0 = inga marker framlagda än
let target = 'main';
let betting = false;
let shownTurn = null;
let animate = false; // första läget efter anslutning ritas utan animation
let newCards = 0;
let seen = new Set();

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
// Stora belopp kortas så att de får plats: 1,250,000 blir 1.25M
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const num = (n) => (Math.abs(n) >= 100000 ? compact.format(n) : n.toLocaleString('en-US'));
const tiny = (n) => (n >= 1000 ? compact.format(n) : String(n));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const TOURNAMENT = 1;
const MODE = { 0: 'Open table', 1: 'Tournament', 2: '1v1', 3: '1v1v1', 4: '1v1v1v1', 5: '5 players', 6: '6 players' };
const isBankMode = () => [2, 3, 4].includes(state.mode);
const MODE_INFO = [
  [1, 'Tournament', '5 rounds, then the lowest player is out and the stacks grow. The last two play a best of 3 final.'],
  [2, 'Duel', 'One deals, one plays. You swap every round.'],
  [3, 'Three-way', 'One deals against two. The role moves on.'],
  [4, 'Four-way', 'One deals against three. The role moves on.'],
  [0, 'Casino table', 'Everyone against the house dealer.'],
];
const signed = (n) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '±0');

// ---------- profil ----------
const PROFILE = 'blackjack-profil';
let profile = null;
try { profile = JSON.parse(localStorage.getItem(PROFILE)); } catch { /* privat läge */ }
profile = { name: typeof profile?.name === 'string' ? profile.name : '', avatar: profile?.avatar ? Avatar.clean(profile.avatar) : Avatar.random() };
function saveProfile() { try { localStorage.setItem(PROFILE, JSON.stringify(profile)); } catch { /* privat läge */ } }
// svg() bygger bara på kontrollerade heltal, aldrig på text från andra spelare
function paintAvatar(node, avatar) {
  const key = JSON.stringify(avatar || null);
  if (node.dataset.key === key) return node;
  node.dataset.key = key;
  node.innerHTML = avatar ? Avatar.svg(avatar) : '';
  node.style.setProperty('--pc', avatar ? Avatar.color(avatar) : '');
  return node;
}
const avatarEl = (avatar, cls = '') => paintAvatar(el('span', `avatar ${cls}`), avatar);

let draft = null;
let part = 'hair';
function openEditor() {
  draft = { ...profile.avatar };
  $('editorName').value = $('home').hidden ? profile.name : $('name').value;
  drawEditor();
  $('editor').showModal();
}
function drawEditor() {
  paintAvatar($('editorPreview'), draft);
  $('editorTabs').replaceChildren(...Avatar.PARTS.map((p) => {
    const b = el('button', 'tab', p.label);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', p.key === part);
    b.onclick = () => { part = p.key; drawEditor(); $('editorTabs').querySelector('[aria-selected=true]').scrollIntoView({ inline: 'center', block: 'nearest' }); };
    return b;
  }));
  const p = Avatar.PARTS.find((x) => x.key === part);
  $('editorOptions').replaceChildren(...Array.from({ length: p.count }, (_, i) => {
    const b = el('button', p.colors ? 'swatch' : 'thumb');
    b.type = 'button';
    b.setAttribute('aria-label', `${p.label} ${i + 1}`);
    b.setAttribute('aria-pressed', draft[part] === i);
    if (p.colors) b.style.background = p.colors[i];
    else b.append(avatarEl({ ...draft, [part]: i }));
    b.onclick = () => { draft[part] = i; drawEditor(); };
    return b;
  }));
}
$('editorRandom').onclick = () => { draft = Avatar.random(); drawEditor(); };
$('editorCancel').onclick = () => $('editor').close();
$('editorForm').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('editorName').value.trim();
  if (session) {
    const res = await call('profile', { name, avatar: draft });
    if (!res.ok) return;
    session.name = name;
    store.save(session);
  }
  profile = { name, avatar: draft };
  saveProfile();
  drawProfile();
  $('editor').close();
};
function drawProfile() {
  $('name').value = profile.name;
  paintAvatar($('homeAvatar'), profile.avatar);
}
$('homeAvatar').onclick = openEditor;
$('homeEdit').onclick = openEditor;

// ?rum= finns i äldre länkar
{ const q = new URLSearchParams(location.search); $('code').value = (q.get('room') || q.get('rum') || '').slice(0, 4).toUpperCase(); }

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
      const r = err ? { ok: false, error: 'The server is not responding.' } : res;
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
  history.replaceState(null, '', `?room=${res.code}`);
}

function goHome(message) {
  store.clear();
  session = null;
  state = null;
  setChatLog([]);
  toggleChat(false);
  $('resume').hidden = true;
  awake?.release();
  show('home');
  if (message) toast(message);
}

socket.on('connect', async () => {
  $('offline').hidden = true;
  const own = session || store.read(sessionStorage);
  if (own) {
    const res = await call('resume', own);
    if (res.status === 'resumed') enter(res);
    else if (res.ok) { session = own; goHome('That room no longer exists.'); }
    return;
  }
  const old = store.read(localStorage);
  const invited = $('code').value;
  if (old && (!invited || invited.toUpperCase() === old.code)) {
    const res = await call('resume', { ...old, onlyIfAway: true });
    if (res.status === 'resumed') return enter(res);
    if (res.status === 'busy') {
      $('resume').textContent = `Continue as ${res.name}`;
      $('resume').hidden = false;
      $('resume').onclick = async () => {
        const r = await call('resume', old);
        if (r.status === 'resumed') enter(r);
        else goHome('That room no longer exists.');
      };
    }
  }
  if (!state) show('home');
});
let replaced = false;
socket.on('replaced', () => { replaced = true; });
socket.on('disconnect', () => {
  if (replaced) {
    $('offline').textContent = 'The game is open in another tab.';
    try { sessionStorage.removeItem(KEY); } catch { /* privat läge */ }
  }
  $('offline').hidden = false;
});

// ---------- startsida och lobby ----------

async function submitHome(event, data) {
  if (!$('name').value.trim()) { $('name').focus(); return toast('Enter your name first.'); }
  profile.name = $('name').value.trim();
  saveProfile();
  const res = await call(event, { ...profile, ...data });
  if (res.ok) enter(res);
}
$('homeForm').onsubmit = (e) => {
  e.preventDefault();
  if (!$('code').value.trim()) return toast('Choose a game or enter a room code.');
  if ($('code').value.trim().length !== 4) { $('code').focus(); return toast('The code has 4 characters.'); }
  submitHome('join', { code: $('code').value });
};
function modeCards(box, onPick) {
  for (const [mode, title, text] of MODE_INFO) {
    const b = el('button', 'mode');
    b.type = 'button';
    b.dataset.mode = mode;
    const seats = el('span', 'seats-icon');
    seats.setAttribute('aria-hidden', 'true');
    const n = mode > 1 ? mode - 1 : 6;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? (i * 2) / (n - 1) - 1 : 0;
      const dot = el('i', mode < 2 && i > 1 ? 'maybe' : '');
      dot.style.left = `${50 + t * 42}%`;
      dot.style.top = `${74 - t * t * 46}%`;
      seats.append(dot);
    }
    if (mode > 1) seats.append(el('u'));
    if (mode === TOURNAMENT) b.classList.add('wide');
    b.append(seats, el('b', '', title), el('span', 'vs', mode > 1 ? MODE[mode] : '2–6 players'), el('small', '', text));
    b.onclick = () => onPick(mode);
    box.append(b);
  }
}
$('quick').onclick = () => {
  // Direkt till bordet, även utan namn
  if (!$('name').value.trim()) $('name').value = 'Player';
  submitHome('create', { mode: 0, bots: 3 });
};
$('rulesBtn').onclick = () => $('rules').showModal();
modeCards($('homeModes'), (mode) => submitHome('create', { mode }));
modeCards($('lobbyModes'), (mode) => call('mode', { mode }));
if ($('code').value) $('homeForm').insertBefore($('joinBox'), $('newBox')); // inbjuden: koden först

$('share').onclick = async () => {
  const url = $('link').value;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: 'Blackjack', text: `Play blackjack with me! Code: ${state.code}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  // Urklipp kräver https, så över wifi med http används den äldre metoden
  let copied = false;
  try { await navigator.clipboard.writeText(url); copied = true; } catch {
    $('link').select();
    copied = document.execCommand('copy');
  }
  toast(copied ? 'Link copied.' : 'Select the link and copy it.');
};
document.querySelectorAll('[data-rounds]').forEach((b) => { b.onclick = () => call('rounds', { rounds: Number(b.dataset.rounds) }); });
$('start').onclick = () => call('start');
$('again').onclick = () => call('again');
document.querySelectorAll('.leave').forEach((b) => {
  b.onclick = async () => {
    const midGame = !['lobby', 'finished'].includes(state.phase) && state.players.find((p) => p.id === state.you)?.playing;
    if (midGame && !confirm('Leave the match? You lose your seat and your chips.')) return;
    if ((await call('leave')).ok) { history.replaceState(null, '', '/'); $('code').value = ''; goHome(); }
  };
});

// ---------- satsa och spela ----------
const CHIPS = [[10, 'c100'], [5, 'c50'], [2, 'c20'], [1, '']];
function chipStack(amount) {
  const stack = el('div', 'stack');
  let rest = amount;
  for (const [x, cls] of CHIPS) {
    const worth = x * state.stakes.min;
    for (; rest >= worth && stack.children.length < 6; rest -= worth) stack.append(el('span', `chip ${cls}`));
  }
  [...stack.children].forEach((c, i) => { c.style.zIndex = i; });
  stack.setAttribute('aria-hidden', 'true');
  return stack;
}
const chipWorth = (b) => Number(b.dataset.x) * state.stakes.min;
const totalBet = () => wanted.main + wanted.pairs + wanted.plus3;
const roomFor = (t) => {
  const { max, side, balance } = state.betLimits;
  const { min } = state.stakes;
  const rest = Math.floor((balance - (totalBet() - wanted[t])) / min) * min;
  return Math.max(0, Math.min(t === 'main' ? max : side, rest));
};
function drawBet() {
  for (const t of ['pairs', 'plus3', 'main']) wanted[t] = Math.min(wanted[t], roomFor(t));
  document.querySelectorAll('[data-target]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.target === target);
    b.querySelector('b').textContent = wanted[b.dataset.target] ? num(wanted[b.dataset.target]) : '–';
  });
  $('betGo').textContent = wanted.main ? `Bet ${num(totalBet())}` : 'Choose a bet';
  $('betGo').disabled = !wanted.main;
  $('betClear').disabled = !totalBet();
  $('betMax').disabled = wanted[target] >= roomFor(target);
  document.querySelectorAll('[data-x]').forEach((b) => {
    b.textContent = tiny(chipWorth(b));
    b.setAttribute('aria-label', `Add ${num(chipWorth(b))}`);
    b.disabled = wanted[target] + chipWorth(b) > roomFor(target);
  });
  drawSpots(state.you, { bet: wanted.main, side: wanted }, true);
}
function setBet(v) { if (v > wanted[target]) Sound.play('chip'); wanted[target] = v; drawBet(); }
document.querySelectorAll('[data-target]').forEach((b) => { b.onclick = () => { target = b.dataset.target; drawBet(); }; });
document.querySelectorAll('[data-x]').forEach((b) => {
  b.onclick = () => {
    setBet(wanted[target] + chipWorth(b));
    const spot = document.querySelector(`.seat.me .${{ main: 'spot', pairs: 'pp', plus3: 'p3' }[target]}`);
    Fx.fly(b.getBoundingClientRect(), spot?.getBoundingClientRect(), { n: 1, cls: b.className.replace('chip', ''), size: 40 });
  };
});
$('betClear').onclick = () => { Object.assign(wanted, { main: 0, pairs: 0, plus3: 0 }); target = 'main'; drawBet(); };
$('betMax').onclick = () => setBet(roomFor(target));
$('oddsBtn').onclick = () => $('odds').showModal();

// Rutorna på filten där markerna ligger
function drawSpots(id, p, pending) {
  const seat = document.querySelector(`.seats [data-seat="${CSS.escape(id)}"]`);
  if (!seat) return;
  for (const [cls, amount] of [['spot', p.bet], ['pp', p.side.pairs], ['p3', p.side.plus3]]) {
    const spot = seat.querySelector(`.${cls}`);
    if (spot.dataset.amount === String(amount)) continue;
    spot.dataset.amount = amount;
    spot.replaceChildren(...(amount ? [chipStack(amount)] : cls === 'spot' ? [] : [el('small', '', cls === 'pp' ? 'PP' : '21+3')]));
    spot.classList.toggle('pending', !!pending);
  }
}
$('betGo').onclick = () => {
  if (betting) return;
  betting = true;
  call('bet', { amount: wanted.main, pairs: wanted.pairs, plus3: wanted.plus3 }).then((r) => {
    betting = false;
    // Sidospelen ligger inte kvar av misstag till nästa runda
    if (r.ok) { wanted.pairs = wanted.plus3 = 0; target = 'main'; }
  });
};
$('promptBtn').onclick = () => call('deal');
$('readyBtn').onclick = () => call('ready');
$('rebuyBtn').onclick = () => call('rebuy');
$('passBtn').onclick = () => call('sitout');
const KEYS = { h: 'hit', s: 'stand', d: 'double', p: 'split' };
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || $('game').hidden || e.target.closest('input, dialog')) return;
  const b = document.querySelector(`[data-action="${KEYS[e.key.toLowerCase()]}"]`);
  if (b && !b.hidden && !$('actions').hidden) b.click();
});
document.querySelectorAll('[data-action]').forEach((b) => {
  b.onclick = () => call('action', { action: b.dataset.action, seq: state.seq });
});

for (const emoji of EMOJIS) {
  const b = el('button', '', emoji);
  b.type = 'button';
  b.setAttribute('aria-label', `Send ${emoji}`);
  b.onclick = () => socket.emit('react', { emoji });
  $('reactions').append(b);
}
socket.on('reaction', ({ id, emoji }) => {
  const seat = document.querySelector(`#game [data-seat="${CSS.escape(id)}"]`);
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
  const rank = card.rank;
  const corner = (cls) => {
    const n = el('span', `ix ${cls}${rank.length > 1 ? ' two' : ''}`);
    n.append(el('b', '', rank), el('i', '', SUIT[card.suit]));
    return n;
  };
  const art = el('span', 'art');
  if ('JQK'.includes(rank)) { art.classList.add('court'); art.innerHTML = CardArt.court(rank, red); }
  else if (rank === 'A') { art.classList.add('ace'); art.append(el('i', '', SUIT[card.suit])); }
  else {
    for (const [x, y] of CardArt.PIPS[rank]) {
      const pip = el('i', y > 50 ? 'turned' : '', SUIT[card.suit]);
      pip.style.cssText = `left:${x}%;top:${y}%`;
      art.append(pip);
    }
  }
  face.replaceChildren(corner('tl'), art, corner('br'), el('span', 'big-suit', SUIT[card.suit]));
}
function makeCard(card) {
  const n = el('div', `card${card.hidden ? ' down' : ''}`);
  n.dataset.id = card.id;
  if (card.hidden) n.dataset.hidden = '1';
  const inner = el('div', 'inner');
  const face = el('div', 'face');
  if (!card.hidden) paintFace(face, card);
  inner.append(face, el('div', 'back'));
  n.append(inner);
  return n;
}
// Nya kort glider från kortskon till höger, landar med baksidan upp och vänds
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function flyIn(n, delay, reveal) {
  if (calm.matches || !n.animate) return;
  const shoe = $('shoe').getBoundingClientRect();
  const felt = document.querySelector('.felt').getBoundingClientRect();
  const from = shoe.width ? shoe : { left: felt.right - 40, top: felt.top, width: 0, height: 0 };
  const to = n.getBoundingClientRect();
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const tilt = (parseFloat(getComputedStyle(n).getPropertyValue('--tilt')) || 0) * -Math.PI / 180;
  const x = dx * Math.cos(tilt) - dy * Math.sin(tilt);
  const y = dx * Math.sin(tilt) + dy * Math.cos(tilt);
  n.animate([{ transform: `translate(${x}px, ${y}px) rotate(14deg)` }, { transform: 'none' }], { duration: 780, delay, easing: 'cubic-bezier(.22,.7,.3,1)', fill: 'backwards' });
  if (reveal) {
    setTimeout(() => n.classList.remove('down'), delay + 700);
  }
}
// Ett kort som bytt hand glider från sin gamla plats
let oldRects = new Map();
function slideFrom(n, old) {
  if (calm.matches || !n.animate) return;
  const now = n.getBoundingClientRect();
  n.animate([{ transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.22,.7,.3,1)' });
}
// Behåller kort som redan ligger på bordet, så att bara nya kort animeras
function syncCards(box, cards, info) {
  const ids = new Set(cards.map((c) => String(c.id)));
  [...box.children].forEach((n) => { if (!ids.has(n.dataset.id)) n.remove(); });
  let fresh = 0;
  cards.forEach((c, i) => {
    let n = box.children[i];
    if (!n || n.dataset.id !== String(c.id)) {
      const isNew = animate && !seen.has(c.id);
      n = makeCard(c);
      if (isNew && !calm.matches && n.animate) n.classList.add('down'); // med baksidan upp redan från start
      box.insertBefore(n, box.children[i] || null);
      if (isNew) flyIn(n, newCards++ * 380, !c.hidden);
      if (isNew && !c.hidden) fresh = newCards;
      if (!isNew && oldRects.has(String(c.id))) moved.push([n, oldRects.get(String(c.id))]);
    } else if (!c.hidden && n.dataset.hidden) {
      paintFace(n.querySelector('.face'), c);
      delete n.dataset.hidden;
      n.classList.remove('down');
      fresh = 1;
    }
  });
  // Värdet visas först när kortet har vänts
  if (fresh && info && !calm.matches) info.animate([{ opacity: 0 }, { opacity: 0, offset: 0.92 }, { opacity: 1 }], { duration: 800 + fresh * 380 });
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', cards.map((c) => (c.hidden ? 'hidden card' : c.rank + SUIT[c.suit])).join(', ') || 'no cards');
}
const valueText = (h) => (!h.cards.length ? '' : h.soft && h.value < 21 && !h.done ? `${h.value - 10} / ${h.value}` : String(h.value));

// ---------- rita ----------
function show(id) {
  const changed = $(id).hidden;
  for (const p of ['home', 'lobby', 'game', 'finished']) $(p).hidden = p !== id;
  if (changed) window.scrollTo(0, 0);
}

let moved = [];
const handCount = (s) => s.players.reduce((sum, p) => sum + p.hands.length, 0);
socket.on('state', (s) => {
  const split = state?.phase === 'playing' && s.phase === 'playing' && handCount(s) > handCount(state);
  oldRects = new Map(split ? [...document.querySelectorAll('#seats .card')].map((n) => [n.dataset.id, n.getBoundingClientRect()]) : []);
  moved = [];
  if (state && (state.code !== s.code || state.stakes.min !== s.stakes.min)) Object.assign(wanted, { main: 0, pairs: 0, plus3: 0 });
  playSounds(state, s);
  const prev = state && state.code === s.code ? state : null;
  const level = LEVELS.indexOf(s.stakes.name);
  document.documentElement.dataset.level = Math.max(0, level);
  animate = !!state && state.code === s.code && !document.hidden;
  seen = new Set(state ? cardsIn(state).map((c) => c.id) : []);
  newCards = 0;
  state = s;
  endsAt = s.remaining === null ? null : performance.now() + s.remaining;
  if (s.phase === 'lobby') { drawLobby(); show('lobby'); }
  else if (s.phase === 'finished') { drawFinished(); show('finished'); }
  else { drawGame(); show('game'); followTurn(); }
  moved.forEach(([n, old]) => slideFrom(n, old));
  if (animate) effects(prev, s);
  track(prev, s);
  if (['lobby', 'finished'].includes(s.phase)) awake?.release();
  else keepAwake();
  placeChat();
});

// Bordet byter färg med insatsnivån
const LEVELS = ['Casual', 'Regular', 'High roller', 'VIP', 'Legend'];
const rectOf = (n) => { const r = n?.getBoundingClientRect(); return r?.width ? r : null; };
const seatOf = (id) => document.querySelector(`.seats [data-seat="${CSS.escape(id)}"]`);
const COLORS = ['c100', 'c50', '', 'c20'];
function effects(prev, next) {
  if (!prev || next.phase === 'lobby') return;
  if (next.phase === 'finished') { if (prev.phase !== 'finished') Fx.rain(); return; }
  const tray = rectOf(document.querySelector('.tray')) || rectOf($('dealerAvatar'));
  for (const p of next.players) {
    const seat = seatOf(p.id);
    const was = prev.players.find((x) => x.id === p.id);
    if (!seat || !was) continue;
    const home = rectOf(seat.querySelector('.plate .avatar'));
    // Insats läggs, dubblas eller delas
    if (p.bet > was.bet && ['betting', 'playing'].includes(next.phase) && !(p.id === next.you && next.phase === 'betting')) {
      Fx.fly(home, rectOf(seat.querySelector('.spot')) || rectOf(seat.querySelector('.hands')), { n: 3, cls: COLORS });
    }
    if (next.phase === 'side' && prev.phase !== 'side') {
      for (const x of p.sideResults || []) {
        const spot = rectOf(seat.querySelector(x.type === 'pairs' ? '.pp' : '.p3'));
        if (x.net > 0) { Fx.fly(tray, spot, { n: 6, cls: COLORS }); Fx.fly(spot, home, { n: 6, delay: 1100, cls: COLORS }); if (spot) { const m = Fx.mid(spot); Fx.burst(m.x, m.y, { sparks: 26, coins: 8, delay: 0.7, power: 380 }); } }
        else Fx.fly(spot, tray, { n: 2, cls: COLORS });
      }
    }
    if (next.phase === 'results' && prev.phase !== 'results') {
      p.hands.forEach((h, k) => {
        const stack = seat.querySelectorAll('.hand')[k]?.querySelector('.stack');
        const spot = rectOf(stack) || rectOf(seat.querySelector('.hands'));
        const net = h.result?.net || 0;
        const take = (ms) => stack && setTimeout(() => stack.classList.add('gone'), ms);
        if (net > 0) {
          Fx.fly(tray, spot, { n: 5, delay: 500, cls: COLORS });
          Fx.fly(spot, home, { n: 7, delay: 1700, cls: COLORS });
          take(1800);
        } else if (net < 0) { Fx.fly(spot, tray, { n: 4, delay: 500, cls: COLORS }); take(550); }
        else { Fx.fly(spot, home, { n: 3, delay: 1100, cls: COLORS }); take(1150); }
      });
    }
    // En blackjack syns direkt när den delats ut
    p.hands.forEach((h, k) => {
      if (!h.blackjack || was.hands[k]?.blackjack) return;
      const at = rectOf(seat.querySelectorAll('.hand')[k]);
      if (at) { const m = Fx.mid(at); Fx.burst(m.x, m.y, { sparks: 60, coins: 16, delay: 1.5 }); }
    });
  }
  if (next.phase === 'results' && prev.phase !== 'results') {
    const me = next.players.find((p) => p.id === next.you);
    const at = rectOf($('banner'));
    if (at && me.roundNet > 0) {
      const m = Fx.mid(at);
      const big = me.hands.some((h) => h.result?.outcome === 'blackjack') || me.roundNet >= next.stakes.max;
      Fx.burst(m.x, m.y, { coins: big ? 70 : 28, sparks: big ? 70 : 24, power: big ? 820 : 560, delay: 1 });
    }
  }
  if (next.phase === 'stage' && prev.phase !== 'stage') {
    const at = rectOf($('stage'));
    if (at) { const m = Fx.mid(at); Fx.burst(m.x, m.y, { sparks: 80, power: 700, delay: 0.5 }); }
  }
  if (next.phase === 'betting' && next.reshuffled && prev.phase !== 'betting') riffle();
}
// Ny kortlek: korten bläddras ner i kortskon
function riffle() {
  const shoe = $('shoe');
  if (calm.matches || !shoe.animate || !shoe.offsetWidth) return;
  for (let i = 0; i < 12; i++) {
    const c = el('span', 'riffle');
    shoe.append(c);
    const side = i % 2 ? 1 : -1;
    c.animate([{ transform: `translate(${side * 70}px, 90px) rotate(${side * 35}deg)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: i * 75, easing: 'ease-in', fill: 'both' }).onfinish = () => c.remove();
  }
}

const cardsIn = (s) => [...s.dealer.cards, ...s.players.flatMap((p) => p.hands.flatMap((h) => h.cards))];
const isHost = () => state.you === state.hostId;
const nameOf = (id) => state.players.find((p) => p.id === id)?.name || '';
const possessive = (name) => `${name}'s`;

function drawLobby() {
  $('lobbyCode').textContent = state.code;
  $('link').value = `${location.origin}/?room=${state.code}`;
  $('lobbyCount').textContent = `Players (${state.players.length} of 6)`;
  $('lobbyList').replaceChildren(...state.players.map((p) => {
    const li = el('li');
    const notes = [p.bot && 'bot', p.id === state.you && 'you', p.id === state.hostId && 'host', !p.connected ? 'offline' : !state.lineup.includes(p.id) && 'watching'].filter(Boolean);
    li.append(avatarEl(p.avatar), el('span', 'grow', p.name), el('small', '', notes.join(', ')));
    if (p.id === state.you) {
      const b = el('button', 'btn small', 'Edit');
      b.type = 'button';
      b.onclick = openEditor;
      li.append(b);
    }
    if (p.bot && isHost()) {
      const b = el('button', 'btn small', 'Remove');
      b.type = 'button';
      b.setAttribute('aria-label', `Remove ${p.name}`);
      b.onclick = () => call('removebot', { id: p.id });
      li.append(b);
    }
    return li;
  }), ...Array.from({ length: Math.max(0, 6 - state.players.length) }, (_, i) => {
    const li = el('li', 'open');
    li.append(el('span', 'avatar'), el('span', 'grow', 'Open seat'));
    if (i === 0 && isHost()) {
      const b = el('button', 'btn small', 'Add bot');
      b.type = 'button';
      b.onclick = () => call('addbot');
      li.append(b);
    }
    return li;
  }));
  $('levels').replaceChildren(...state.levels.map((l, i) => {
    const b = el('button', 'level');
    b.dataset.felt = i;
    b.type = 'button';
    b.append(el('b', '', l.name), el('span', '', `${tiny(l.min)}–${tiny(l.max)}`), el('small', '', `Buy-in ${tiny(l.buyIn)}`));
    b.setAttribute('aria-pressed', i === state.level);
    b.disabled = !isHost();
    b.onclick = () => call('stakes', { level: i });
    return b;
  }));
  $('rounds').hidden = state.mode === TOURNAMENT;
  $('ladder').hidden = !state.ladder;
  if (state.ladder) {
    $('ladder').replaceChildren(el('h2', '', 'How it goes'), ...state.ladder.map((x, i) => {
      const row = el('p');
      const final = i === state.ladder.length - 1;
      row.append(el('b', '', final ? 'Final' : `Stage ${i + 1}`), el('span', '', `${x.players} players, ${tiny(x.buyIn)} chips each`), el('small', '', final ? 'Best of 3 hands' : '5 rounds, last place is out'));
      return row;
    }));
  }
  document.querySelectorAll('[data-rounds]').forEach((b) => {
    b.setAttribute('aria-pressed', Number(b.dataset.rounds) === state.totalRounds);
    b.disabled = !isHost();
  });
  document.querySelectorAll('#lobbyModes .mode').forEach((b) => {
    b.setAttribute('aria-pressed', Number(b.dataset.mode) === state.mode);
    b.disabled = !isHost();
  });
  const need = Math.max(2, state.mode);
  const enough = state.players.filter((p) => p.connected).length >= need;
  $('start').hidden = !isHost();
  $('start').disabled = !enough;
  $('lobbyInfo').textContent = !enough ? `${state.mode > 1 ? MODE[state.mode] : 'The match'} needs ${state.mode > 1 ? '' : 'at least '}${need} players. Share the link or add bots.` : isHost() ? '' : `Waiting for ${nameOf(state.hostId)} to start the match.`;
}

function statusText(me) {
  const bank = state.bankId === state.you;
  const t = state.tournament;
  const watching = me.eliminated ? 'You are out of the tournament. Enjoy the show.'
    : !me.playing ? (state.mode ? 'You are watching this match.' : 'You are watching and join the next match.')
      : me.rebought ? 'You are back in from the next round.' : me.out ? 'You are out of chips.' : null;
  switch (state.phase) {
    case 'stage': return t.final ? 'The final starts soon' : 'The next stage starts soon';
    case 'rebuy': return state.rebuy ? 'You are out of chips. Buy in again?' : 'Waiting for players to buy in again';
    case 'betting': return watching || (t?.final ? 'Same bet for both. Win the hand!' : bank ? 'You are the dealer. Waiting for bets.' : state.betLimits ? 'Place your bet' : 'Waiting for the other bets');
    case 'dealing': return state.prompt ? (bank ? 'You are the dealer' : `${state.dealer.name} is about to deal`) : 'Dealing the cards';
    case 'side': return 'Settling the side bets';
    case 'playing':
      if (state.turn.playerId !== state.you) return `${possessive(nameOf(state.turn.playerId))} turn`;
      return `Your turn: ${me.hands.length > 1 ? `hand ${state.turn.handIndex + 1} of 2, ` : ''}${valueText(me.hands[state.turn.handIndex])} against ${state.dealer.value}`;
    case 'dealer': return bank ? 'Your turn as dealer' : `${possessive(state.dealer.name)} turn`;
    default: return watching && !me.hands.length ? watching : 'Next round starts soon';
  }
}

// Vad dealern säger. Samma replik hela fasen, så att den inte byts vid varje kort.
const LINES = {
  betting: ['Place your bets.', 'Your bets, please.', 'Who feels lucky?', 'New cards, new chances.'],
  dealing: ['No more bets.', 'Good luck!', 'Here we go.'],
  side: ["Let's check the side bets."],
  playing: ['Hit or stand?', 'Take your time.', 'What will it be?'],
  dealer: ["My turn now.", "Let's see what I have."],
  rebuy: ['Anyone buying in again?'],
};
function speech() {
  const t = state.tournament;
  if (state.phase === 'betting' && t?.final) return t.replay ? 'That was a push. We play it again.' : 'No side bets, just the hand.';
  if (state.phase === 'betting' && t?.tie) return 'Tied for last place. One more round.';
  if (state.phase === 'betting' && state.dealer.isNew) return state.bankId ? 'New dealer this round.' : `Hi, I'm ${state.dealer.name}. I'm taking over the table.`;
  if (state.phase === 'betting' && state.reshuffled) return 'The cards are freshly shuffled.';
  if (state.phase === 'betting' && t && state.round === state.totalRounds) return 'Last round of the stage.';
  if (state.phase === 'results') {
    if (state.dealer.blackjack) return 'Blackjack!';
    return state.dealer.value > 21 ? `${state.dealer.value}, I went over.` : `Dealer has ${state.dealer.value}.`;
  }
  const lines = LINES[state.phase] || [''];
  return lines[(state.round * 7 + (state.phase === 'playing' ? state.seq : 0)) % lines.length];
}

// Mellan turneringens steg: vem som åkte ut och vad som gäller nu
function drawStage() {
  $('stage').hidden = state.phase !== 'stage';
  if (state.phase !== 'stage') return;
  const t = state.tournament;
  const players = state.players.filter((p) => p.playing && !p.eliminated);
  const parts = [];
  if (t.lastOut) {
    const out = el('div', 'stage-out');
    out.append(avatarEl(t.lastOut.avatar), el('p', '', t.lastOut.id === state.you ? `You are out in ${ordinal(t.lastOut.place)} place` : `${t.lastOut.name} is out`));
    parts.push(out);
  }
  parts.push(el('h2', '', t.final ? 'The final' : `Stage ${t.stage}`));
  if (t.final) {
    const vs = el('div', 'stage-vs');
    vs.append(avatarEl(players[0].avatar), el('b', '', `${players[0].name} vs ${players[1].name}`), avatarEl(players[1].avatar));
    parts.push(vs, el('p', '', 'Best of 3 hands. The dealer role swaps every hand.'));
  } else {
    parts.push(el('p', 'stage-stack', `Everyone gets ${num(state.stakes.buyIn)}`), el('p', '', `Bets ${num(state.stakes.min)}–${num(state.stakes.max)}. 5 rounds, then last place is out.`));
  }
  $('stage').replaceChildren(...parts);
}
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n] || 'th'}`;
const finalScore = () => state.standings.filter((p) => !p.eliminated).map((p) => p.wins).sort((a, b) => b - a).join('–');

function drawBanner(me) {
  const show = state.phase === 'results' && me.playing && (me.hands.length || state.bankId === me.id);
  $('banner').hidden = !show;
  if (!show) return;
  const net = me.roundNet;
  const bj = me.hands.some((h) => h.result?.outcome === 'blackjack');
  $('banner').className = `banner ${net > 0 ? 'plus' : net < 0 ? 'minus' : 'even'}${net > 0 && bj ? ' bj' : ''}`;
  $('banner').firstChild.textContent = net > 0 ? (bj ? 'Blackjack!' : 'You win') : net < 0 ? 'You lose' : 'Push';
  const sum = $('banner').lastChild;
  if (net && !state.tournament?.final) {
    if (sum.dataset.round !== String(state.round)) Fx.count(sum, net, signed, { from: animate && net > 0 ? 0 : net, delay: 1000 });
    sum.dataset.round = state.round;
  } else { sum._to = undefined; delete sum.dataset.round; sum.textContent = state.tournament?.final ? (net ? finalScore() : 'Play it again') : 'Your bet is returned'; }
}

// ---------- tips ----------
let tipsOn = false;
try { tipsOn = localStorage.getItem('blackjack-tips') === '1'; } catch { /* privat läge */ }
function drawTip(me) {
  $('tips').setAttribute('aria-pressed', tipsOn);
  $('tips').setAttribute('aria-label', tipsOn ? 'Turn tips off' : 'Turn tips on');
  let best = null;
  if (tipsOn && state.actions.length) {
    const h = me.hands[state.turn.handIndex];
    best = Strategy.best({ value: h.value, soft: h.soft, rank: h.cards[0].rank }, state.dealer.value, state.actions);
  }
  document.querySelectorAll('[data-action]').forEach((b) => {
    b.classList.toggle('tip', b.dataset.action === best);
    b.setAttribute('aria-label', b.firstChild.textContent + (b.dataset.action === best ? ', recommended' : ''));
  });
}
$('tips').onclick = () => {
  tipsOn = !tipsOn;
  try { localStorage.setItem('blackjack-tips', tipsOn ? '1' : '0'); } catch { /* privat läge */ }
  toast(tipsOn ? 'Tips on. The best move is marked on your turn.' : 'Tips off.');
  if (state) drawTip(state.players.find((p) => p.id === state.you));
};

// ---------- karriär ----------
function drawCareer() {
  const { n, have, need, title } = Career.level();
  const bar = el('span', 'xp');
  bar.append(el('i'));
  bar.firstChild.style.width = `${(have / need) * 100}%`;
  $('career').replaceChildren(el('b', 'lvl', n), el('span', 'career-title', title), el('span', 'career-count', `🏆 ${Career.stats.trophies.length} of ${Career.TROPHIES.length}`), bar);
  $('career').setAttribute('aria-label', `Level ${n}, ${title}. Show your trophies`);
}
$('career').onclick = () => {
  const c = Career.stats;
  const { n, have, need, title } = Career.level();
  $('careerTitle').textContent = `Level ${n} · ${title}`;
  $('careerStats').replaceChildren(...[[c.rounds, 'rounds'], [c.won, 'won'], [c.blackjacks, 'blackjacks'], [c.best, 'best streak'], [c.matches, 'matches won'], [need - have, 'XP to next level']].map(([value, label]) => {
    const box = el('p');
    box.append(el('b', '', num(value)), el('small', '', label));
    return box;
  }));
  $('trophies').replaceChildren(...Career.TROPHIES.map((t) => {
    const li = el('li', c.trophies.includes(t.id) ? 'got' : '');
    const text = el('div');
    text.append(el('b', '', t.name), el('small', '', t.how));
    li.append(el('span', 'icon', t.icon), text);
    return li;
  }));
  $('careerBox').showModal();
};
// En i taget, efter att rundans egna effekter har fått synas
const prizes = [];
let prizeTimer = null;
function award(res, wait) {
  if (!res) return;
  prizes.push(...res.trophies.map((t) => [t.icon, t.name, t.how]));
  if (res.level) prizes.push(['⭐', `Level ${res.level.n}`, res.level.title]);
  drawCareer();
  if (prizes.length && !prizeTimer) prizeTimer = setTimeout(nextPrize, wait);
}
function nextPrize() {
  const p = prizes.shift();
  $('trophy').hidden = true;
  if (!p) { prizeTimer = null; return; }
  const text = el('div');
  text.append(el('b', '', p[1]), el('small', '', p[2]));
  $('trophy').replaceChildren(el('span', 'icon', p[0]), text);
  void $('trophy').offsetWidth; // startar om animationen
  $('trophy').hidden = false;
  Sound.play('side');
  prizeTimer = setTimeout(nextPrize, 3400);
}
function track(prev, next) {
  if (!prev) return;
  if (next.phase === 'results' && prev.phase !== 'results') award(Career.round(next), 2600);
  if (next.phase === 'finished' && prev.phase !== 'finished') award(Career.match(next, next.mode === TOURNAMENT), 1800);
}

// Skärmen ska inte slockna mitt i en hand
let awake = null;
async function keepAwake() {
  if (awake || document.hidden || !navigator.wakeLock) return;
  try { awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => { awake = null; }); } catch { /* inte tillåtet, spelet fungerar ändå */ }
}

const shownChips = new Map();
function drawGame() {
  const me = state.players.find((p) => p.id === state.you);
  const t = state.tournament;
  $('roundInfo').textContent = t?.final ? `Final · ${finalScore()}` : t ? `Stage ${t.stage} · Round ${Math.max(1, state.round)} of ${state.totalRounds}`
    : `${isBankMode() ? `${MODE[state.mode]} · ` : ''}Round ${state.round} of ${state.totalRounds}`;
  $('gameCode').textContent = state.code;
  const tops = new Map([...$('board').children].map((n) => [n.dataset.id, n.getBoundingClientRect()]));
  const most = Math.max(1, ...state.standings.map((p) => p.chips));
  $('board').replaceChildren(...state.standings.map((p) => {
    const li = el('li', `${p.place === 1 ? 'first' : ''}${p.id === state.you ? ' me' : ''}${p.out ? ' gone' : ''}`);
    li.dataset.id = p.id;
    li.style.setProperty('--w', p.eliminated ? 0 : p.chips / most);
    const chips = el('b');
    if (p.eliminated || t?.final) chips.textContent = p.eliminated ? 'Out' : plural(p.wins, 'win');
    else {
      Fx.count(chips, p.chips, num, { from: animate ? shownChips.get(p.id) : p.chips });
      shownChips.set(p.id, p.chips);
    }
    const dots = el('span', 'dots');
    dots.setAttribute('aria-hidden', 'true');
    p.history.forEach((h) => dots.append(el('i', h)));
    li.append(el('span', 'place', `${p.place}.`), avatarEl(p.avatar), el('span', 'nm', p.name), chips);
    if (p.rebuys) li.append(el('small', '', plural(p.rebuys, 'rebuy')));
    li.append(dots);
    return li;
  }));
  // Byter någon plats i listan glider raden dit
  if (animate && !calm.matches) {
    for (const li of $('board').children) {
      const old = tops.get(li.dataset.id);
      const now = li.getBoundingClientRect();
      if (old && (Math.abs(old.top - now.top) > 2 || Math.abs(old.left - now.left) > 2)) li.animate([{ transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  const bank = state.players.find((p) => p.id === state.bankId);
  if (bank) $('dealer').dataset.seat = bank.id;
  else delete $('dealer').dataset.seat;
  paintAvatar($('dealerAvatar'), state.dealer.avatar);
  $('dealerName').textContent = bank ? `${bank.name}${bank.id === state.you ? ' (you)' : ''}` : state.dealer.name;
  $('dealer').classList.toggle('mine', bank?.id === state.you);
  $('dealerMoney').textContent = bank ? `Dealer · Balance ${num(bank.balance)}${bank.connected ? '' : ' · Away'}` : `Bets ${tiny(state.stakes.min)}–${tiny(state.stakes.max)}`;
  $('speech').textContent = speech();
  $('dealerValue').textContent = state.dealer.cards.length ? (state.dealer.blackjack ? 'Blackjack' : String(state.dealer.value)) : '';
  syncDealt();

  $('dealer').classList.toggle('turn', state.phase === 'dealer');
  $('dealer').classList.toggle('bust', state.dealer.value > 21);
  $('game').classList.toggle('my-turn', state.phase === 'playing' && state.turn.playerId === state.you);
  drawBanner(me);
  drawStage();
  $('rebuyBox').hidden = !state.rebuy;
  if (state.rebuy) {
    $('rebuyBtn').textContent = `Rebuy for ${num(state.rebuy.cost)}`;
    $('passBtn').hidden = !state.rebuy.canPass;
  }
  $('status').textContent = statusText(me);
  $('betBox').hidden = !state.betLimits;
  document.querySelector('.dock').classList.toggle('betting', !!state.betLimits);
  $('game').classList.toggle('betting-open', !!state.betLimits);
  if (state.betLimits) drawBet();
  $('actions').hidden = !state.actions.length;
  document.querySelectorAll('[data-action]').forEach((b) => { b.hidden = !state.actions.includes(b.dataset.action); });
  drawTip(me);
  const wait = state.rebuy ? null : state.ready;
  $('readyBtn').hidden = !wait;
  if (wait) {
    $('readyBtn').disabled = wait.mine;
    $('readyBtn').textContent = wait.mine ? `Waiting for ${plural(wait.left, 'player')}` : state.phase === 'stage' ? 'Continue' : state.round >= state.totalRounds && !t ? 'See the results' : 'Next hand';
  }
  $('promptBtn').hidden = !state.prompt?.mine;
  if (state.prompt) $('promptBtn').textContent = { deal: 'Deal the cards', flip: 'Flip your card', draw: 'Draw a card' }[state.prompt.type];
}
function syncDealt() {
  drawSeats();
  syncCards($('dealerCards'), state.dealer.cards, $('dealerValue'));
  // Ljuskäglan följer den som spelar
  const lit = state.phase === 'playing' ? seatOf(state.turn.playerId) : null;
  const beam = $('beam');
  beam.className = `beam${lit ? ' on' : state.phase === 'dealer' ? ' on dealer-lit' : ''}`;
  beam.style.left = lit ? lit.style.getPropertyValue('--x') : '50%';
  beam.style.bottom = lit ? lit.style.getPropertyValue('--lift') : '';
}

// Med många spelare på en liten skärm: följ med till den som spelar
function followTurn() {
  const id = state.turn?.playerId || (state.phase === 'betting' || state.phase === 'dealer' ? state.phase : shownTurn);
  if (id === shownTurn) return;
  shownTurn = id;
  const behavior = calm.matches ? 'auto' : 'smooth';
  const seat = state.turn && id !== state.you && document.querySelector(`.seats [data-seat="${CSS.escape(id)}"]`);
  if (seat) seat.scrollIntoView({ block: 'nearest', behavior });
  else window.scrollTo({ top: 0, behavior });
}

function drawSeats() {
  const box = $('seats');
  const players = state.players.filter((p) => p.playing && !p.eliminated && p.id !== state.bankId);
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
      const text = el('div', 'plate-text');
      text.append(head, el('div', 'money'));
      const ring = el('span', 'ring');
      ring.append(el('span', 'avatar'));
      const saldo = el('span');
      saldo.append(el('i', 'lbl', 'Balance '), el('b', 'bal'));
      const insats = el('span', '', 'Bet ');
      insats.append(el('b', 'stake'));
      text.lastChild.append(saldo, insats);
      plate.append(ring, text);
      const sides = el('div', 'sides');
      sides.append(el('div', 'side pp'), el('div', 'side p3'));
      const area = el('div', 'area');
      area.append(el('div', 'spot'), el('div', 'hands'), sides);
      seat.append(plate, area, el('div', 'side-res'));
      box.append(seat);
    }
    if (box.children[i] !== seat) box.insertBefore(seat, box.children[i]);
    const turn = state.turn?.playerId === p.id;
    const net = state.phase === 'results' ? p.roundNet : 0;
    paintAvatar(seat.querySelector('.avatar'), p.avatar);
    seat.style.setProperty('--pc', Avatar.color(p.avatar));
    seat.className = `seat${net > 0 ? ' won' : ''}${p.hands.length > 1 ? ' split' : ''}${p.id === state.you ? ' me' : ''}${turn ? ' turn' : ''}${p.out ? ' out' : ''}`;
    seat.querySelector('.nm').textContent = p.id === state.you ? `${p.name} (you)` : p.name;
    seat.querySelector('.tag').textContent = p.rebought ? 'Back soon' : p.out ? 'Out' : !p.connected ? 'Away' : turn ? 'Playing'
      : state.phase === 'betting' && p.bet ? 'Ready' : p.bot ? 'Bot' : '';
    Fx.count(seat.querySelector('.bal'), p.balance, num, { delay: state.phase === 'results' ? 1900 : 0 });
    seat.querySelector('.stake').textContent = p.bet ? num(p.bet) : '–';

    const dealt = p.hands.filter((h) => h.cards.length); // rutan med marker ligger kvar tills första kortet kommer
    seat.querySelector('.spot').hidden = dealt.length > 0;
    const mine = p.id === state.you && state.betLimits;
    if (!mine) drawSpots(p.id, p, false);
    for (const [cls, type] of [['pp', 'pairs'], ['p3', 'plus3']]) {
      const res = p.sideResults?.find((x) => x.type === type);
      seat.querySelector(`.${cls}`).classList.toggle('hit', !!res && res.net > 0);
      seat.querySelector(`.${cls}`).classList.toggle('miss', !!res && res.net <= 0);
    }
    seat.querySelector('.sides').classList.toggle('none', dealt.length > 0 && !p.side.pairs && !p.side.plus3);
    seat.querySelector('.side-res').replaceChildren(...(state.phase === 'side' ? (p.sideResults || []).map((x) => (x.net > 0
      ? el('span', '', `${x.name} ${x.odds}:1 ${signed(x.net)}`)
      : el('span', 'no', `${x.type === 'pairs' ? 'No pair' : 'No 21+3'} ${signed(x.net)}`))) : []));
    Object.entries(seatSpot(players, p)).forEach(([k, v]) => seat.style.setProperty(k, v));

    const hands = seat.querySelector('.hands');
    while (hands.children.length > dealt.length) hands.lastChild.remove();
    dealt.forEach((h, k) => {
      let n = hands.children[k];
      if (!n) {
        n = el('div', 'hand');
        n.append(el('div', 'cards'), el('div', 'hand-info'));
        hands.append(n);
      }
      const out = h.result?.outcome;
      for (const [cls, on] of [['good', out === 'win' || out === 'blackjack'], ['bad', out === 'lose' || out === 'bust'], ['natural', h.blackjack], ['over', h.value > 21]]) n.classList.toggle(cls, !!on);
      n.classList.toggle('now', p.hands.length > 1 && turn && state.turn.handIndex === k);
      const info = [el('span', 'value', valueText(h))];
      if (h.result) {
        const label = { blackjack: 'Blackjack ', bust: 'Bust ', push: 'Push ', win: 'Win ', lose: 'Lose ' }[h.result.outcome];
        info.push(el('span', `res ${h.result.net > 0 ? 'plus' : h.result.net < 0 ? 'minus' : ''}`, label + signed(h.result.net)));
      } else if (h.blackjack) info.push(el('span', '', 'Blackjack'));
      else if (h.value > 21) info.push(el('span', '', 'Bust'));
      else if (h.doubled) info.push(el('span', '', 'Doubled'));
      if (!n.dataset.bet || n.dataset.bet !== String(h.bet)) {
        n.dataset.bet = h.bet;
        n.querySelector('.stack')?.remove();
        n.append(chipStack(h.bet));
      }
      n.querySelector('.hand-info').replaceChildren(...info);
      syncCards(n.firstChild, h.cards, n.querySelector('.hand-info'));
    });
  });
}

// På breda skärmar sitter spelarna i en båge. Första platsen är längst till höger, precis
// som på ett riktigt bord, så att korten delas ut från höger till vänster.
const SPREAD = { 1: 0, 2: 19, 3: 29, 4: 36, 5: 38, 6: 41 };
function seatSpot(players, p) {
  const n = players.length;
  const t = n > 1 ? 1 - (players.indexOf(p) * 2) / (n - 1) : 0;
  const x = t * SPREAD[n];
  const lift = 45 * (1 - Math.sqrt(1 - (Math.abs(x) / 50) ** 2));
  return { '--x': `${50 + x}%`, '--lift': `${lift.toFixed(1)}%`, '--tilt': `${(-x * 0.36).toFixed(1)}deg` };
}

const andList = (ps) => new Intl.ListFormat('en').format(ps.map((p) => p.name));
function awardsFor(list) {
  const top = (key) => {
    const best = Math.max(...list.map((p) => p.stats[key]));
    return best > 0 ? [list.filter((p) => p.stats[key] === best), best] : null;
  };
  return [
    ['won', 'Most rounds won', (n) => plural(n, 'round')],
    ['best', 'Biggest win', signed],
    ['blackjacks', 'Most blackjacks', (n) => plural(n, 'blackjack')],
    ['side', 'Best at side bets', signed],
    ['rebuys', 'Most rebuys', (n) => plural(n, 'rebuy')],
  ].map(([key, title, fmt]) => [title, top(key), fmt]).filter(([, t]) => t)
    .map(([title, [ps, n], fmt]) => ({ title, who: andList(ps), value: fmt(n), avatar: ps[0].avatar }));
}

function drawFinished() {
  const list = state.standings;
  const top = list.filter((p) => p.place === 1);
  const me = list.find((p) => p.id === state.you);
  const cup = state.mode === TOURNAMENT;
  const broke = !cup && list.length > 0 && list.every((p) => p.out);
  $('winner').textContent = !list.length ? 'The match is over'
    : broke ? 'The house won' : top.length > 1 ? 'Shared win' : me?.place === 1 ? 'You won!' : `${top[0].name} won!`;
  const score = list[1] && !list[1].eliminated ? `Beat ${list[1].name} ${top[0].wins}–${list[1].wins} in the final` : 'Last player standing';
  $('winnerSub').textContent = !list.length ? '' : broke ? 'Everyone ran out of chips.' : cup ? score
    : top.length > 1 ? `${andList(top)} finished level.`
      : `Finished ${signed(top[0].net)}${list[1] ? `, ${num(top[0].net - list[1].net)} ahead of ${list[1].name}` : ''}`;
  $('champAvatar').replaceChildren(...(broke ? [] : top.slice(0, 3).map((p) => avatarEl(p.avatar))));

  const steps = list.length > 2 ? list.slice(0, 3) : [];
  $('podium').hidden = !steps.length;
  $('podium').replaceChildren(...[steps[1], steps[0], steps[2]].filter(Boolean).map((p) => {
    const li = el('li', `p${p.place}`);
    li.append(avatarEl(p.avatar), el('span', 'nm', p.name), el('div', 'step-box', p.place));
    return li;
  }));
  $('awards').replaceChildren(...awardsFor(list).map((a) => {
    const li = el('li');
    const text = el('div');
    text.append(el('small', '', a.title), el('b', '', a.who), el('span', '', a.value));
    li.append(avatarEl(a.avatar), text);
    return li;
  }));
  $('finalList').replaceChildren(...list.map((p) => {
    const li = el('li', p.id === state.you ? 'me' : '');
    const diff = p.net;
    const text = el('div', 'grow');
    text.append(el('b', '', p.name), el('small', '', `${p.stats.won} won, ${p.stats.lost} lost${p.stats.push ? `, ${p.stats.push} push` : ''}${p.stats.rebuys ? `, ${plural(p.stats.rebuys, 'rebuy')}` : ''}`));
    const sum = el('div', 'sum');
    if (cup) sum.append(el('b', '', p.place === 1 ? 'Winner' : !p.eliminated ? 'Finalist' : `Stage ${p.eliminated}`));
    else sum.append(el('b', '', num(p.chips)), el('small', diff > 0 ? 'plus' : diff < 0 ? 'minus' : '', signed(diff)));
    li.append(el('span', 'place', `${p.place}.`), avatarEl(p.avatar), text, sum);
    return li;
  }));
  $('again').hidden = !isHost();
  $('againInfo').textContent = isHost() ? '' : `Waiting for ${nameOf(state.hostId)} to start a new match.`;

}

// ---------- chatt ----------
const wideChat = matchMedia('(min-width: 1200px) and (min-height: 700px)');
let unread = 0;
let chatOpen = false;
// På stora skärmar ligger chatten alltid framme under topplistan
const chatDocked = () => wideChat.matches && !$('game').hidden;
function placeChat() {
  const docked = chatDocked();
  const parent = docked ? document.querySelector('.board') : document.body;
  if ($('chat').parentElement !== parent) { parent.append($('chat')); scrollChat(); }
  $('chat').classList.toggle('docked', docked);
  $('chat').hidden = !docked && !chatOpen;
  $('chatFab').hidden = !session || !$('game').hidden || chatOpen;
  document.querySelector('.top .chat-btn').hidden = docked;
  if (!$('chat').hidden) unread = 0;
  document.querySelectorAll('.chat-btn i').forEach((n) => { n.hidden = !unread; n.textContent = unread > 9 ? '9+' : unread; });
}
function scrollChat() { $('chatLog').scrollTop = $('chatLog').scrollHeight; }
function toggleChat(open) {
  chatOpen = open;
  placeChat();
  if (open) { scrollChat(); $('chatInput').focus(); }
}
document.querySelectorAll('.chat-btn').forEach((b) => { b.onclick = () => toggleChat(!chatOpen); });
$('chatClose').onclick = () => toggleChat(false);
wideChat.addEventListener('change', placeChat);
$('chat').addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleChat(false); });

function chatLine(m) {
  const li = el('li', m.id === state?.you ? 'mine' : '');
  const text = el('p');
  text.append(el('b', '', m.name), document.createTextNode(m.text));
  li.append(avatarEl(m.avatar), text);
  return li;
}
function setChatLog(list) {
  $('chatLog').replaceChildren(...(list.length ? list.map(chatLine) : [el('li', 'empty', 'No messages yet. Say hi!')]));
  scrollChat();
}
socket.on('chatlog', setChatLog);
socket.on('chat', (m) => {
  $('chatLog').querySelector('.empty')?.remove();
  $('chatLog').append(chatLine(m));
  while ($('chatLog').children.length > 100) $('chatLog').firstChild.remove();
  scrollChat();
  if (m.id !== state?.you) {
    Sound.play('chat');
    if ($('chat').hidden) unread++;
  }
  placeChat();
  if (m.id === state?.you) return;
  // Pratbubbla vid platsen, så att man ser det utan att öppna chatten
  const who = document.querySelector(`.seats [data-seat="${CSS.escape(m.id)}"] .plate, #dealer[data-seat="${CSS.escape(m.id)}"] .dealer-who`);
  if (!who) return;
  who.querySelector('.say')?.remove();
  const say = el('span', 'say', m.text.length > 70 ? `${m.text.slice(0, 68)}…` : m.text);
  who.append(say);
  setTimeout(() => say.remove(), 5000);
});
$('chatForm').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text) return;
  $('chatInput').value = '';
  const res = await call('chat', { text });
  if (!res.ok && !$('chatInput').value) $('chatInput').value = text;
};

setChatLog([]);
drawProfile();
drawCareer();
['10', 'J', 'Q', 'K', 'A'].forEach((rank, id) => {
  const c = makeCard({ id, rank, suit: 'S' });
  c.style.setProperty('--i', id - 2);
  $('heroCards').append(c);
});
// Korten på startsidan lutar lätt efter muspekaren
if (matchMedia('(hover: hover)').matches && !calm.matches) {
  $('home').addEventListener('pointermove', (e) => {
    $('heroCards').style.setProperty('--rx', `${(0.5 - e.clientY / innerHeight) * 14}deg`);
    $('heroCards').style.setProperty('--ry', `${(e.clientX / innerWidth - 0.5) * 18}deg`);
  });
}

// ---------- ljud ----------
// Jämför förra läget med det nya och spelar det som hände däremellan
function playSounds(prev, next) {
  if (!prev || prev.code !== next.code) return;
  if (!['lobby', 'finished'].includes(next.phase)) {
    const before = new Set(cardsIn(prev).map((c) => c.id));
    cardsIn(next).filter((c) => !before.has(c.id)).slice(0, 3).forEach((_, i) => Sound.play('card', i * 0.38, 0.25));
    if (prev.dealer.cards[1]?.hidden && next.dealer.cards[1] && !next.dealer.cards[1].hidden) Sound.play('flip');
    const staked = (s) => s.players.reduce((sum, p) => sum + p.bet, 0);
    if (staked(next) > staked(prev) && next.phase !== 'results') Sound.play('bet');
    if (next.phase === 'betting' && prev.phase !== 'betting' && (next.reshuffled || next.round === 1)) Sound.play('shuffle');
  }
  if (next.phase === 'side' && prev.phase !== 'side' && next.players.some((p) => p.sideResults?.some((r) => r.net > 0))) Sound.play('side');
  if (next.phase === 'results' && prev.phase !== 'results') {
    const me = next.players.find((p) => p.id === next.you);
    if (me?.hands.length || next.bankId === next.you) {
      Sound.play(me.hands.some((h) => h.result.outcome === 'blackjack') ? 'blackjack' : me.roundNet > 0 ? 'win' : me.roundNet < 0 ? 'lose' : 'push');
    }
  }
  const mine = (s) => (s.phase === 'playing' && s.turn.playerId === s.you) || !!s.prompt?.mine;
  if (mine(next) && !mine(prev)) Sound.play('turn', 0.15);
  if (next.phase === 'finished' && prev.phase !== 'finished') Sound.play('fanfare');
  if (next.phase === 'stage' && prev.phase !== 'stage') Sound.play('stage');
}
function drawSoundButton() {
  $('sound').textContent = Sound.on ? '🔊' : '🔇';
  $('sound').setAttribute('aria-label', Sound.on ? 'Mute' : 'Unmute');
}
$('sound').onclick = () => { Sound.toggle(); drawSoundButton(); Sound.play('chip'); };
drawSoundButton();

let lastTick = null;
setInterval(() => {
  const left = endsAt === null || !state ? null : Math.max(0, endsAt - performance.now());
  const second = left === null ? null : Math.ceil(left / 1000);
  if (second !== lastTick) {
    lastTick = second;
    if (second > 0 && second <= 3 && (state.actions.length || state.betLimits)) Sound.play('tick');
  }
  $('clock').textContent = left === null ? '' : Math.ceil(left / 1000);
  $('clock').classList.toggle('low', left !== null && left < 6000);
  $('game').style.setProperty('--left', left === null ? 0 : Math.min(1, left / state.phaseMs).toFixed(3));
  $('bar').style.transform = `scaleX(${left === null ? 0 : Math.min(1, left / state.phaseMs)})`;
}, 100);
