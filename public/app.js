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
const num = (n) => n.toLocaleString('sv-SE');
const MODE = { 0: 'Öppet bord', 2: '1v1', 3: '1v1v1', 4: '1v1v1v1', 5: '5 spelare', 6: '6 spelare' };
const isBankMode = () => [2, 3, 4].includes(state.mode);
const MODE_INFO = [
  [2, 'Duell', 'En är dealer, en spelar. Ni byter varje runda.'],
  [3, 'Trekamp', 'En är dealer mot två. Rollen går runt.'],
  [4, 'Fyrkamp', 'En är dealer mot tre. Rollen går runt.'],
  [0, 'Casinobord', 'Alla mot husets dealer.'],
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
  profile.name = $('name').value.trim();
  saveProfile();
  const res = await call(event, { ...profile, ...data });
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
    const n = mode ? mode - 1 : 6;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? (i * 2) / (n - 1) - 1 : 0;
      const dot = el('i', !mode && i > 1 ? 'maybe' : '');
      dot.style.left = `${50 + t * 42}%`;
      dot.style.top = `${74 - t * t * 46}%`;
      seats.append(dot);
    }
    if (mode) seats.append(el('u'));
    b.append(seats, el('b', '', title), el('span', 'vs', mode ? MODE[mode] : '2–6 st'), el('small', '', text));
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
const totalBet = () => wanted.main + wanted.pairs + wanted.plus3;
const roomFor = (t) => {
  const { max, side, balance } = state.betLimits;
  const rest = Math.floor((balance - (totalBet() - wanted[t])) / 10) * 10;
  return Math.max(0, Math.min(t === 'main' ? max : side, rest));
};
function drawBet() {
  for (const t of ['pairs', 'plus3', 'main']) wanted[t] = Math.min(wanted[t], roomFor(t));
  document.querySelectorAll('[data-target]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.target === target);
    b.querySelector('b').textContent = wanted[b.dataset.target] ? num(wanted[b.dataset.target]) : '–';
  });
  $('betGo').textContent = wanted.main ? `Satsa ${num(totalBet())}` : 'Välj insats';
  $('betGo').disabled = !wanted.main;
  $('betClear').disabled = !totalBet();
  $('betMax').disabled = wanted[target] >= roomFor(target);
  document.querySelectorAll('[data-chip]').forEach((b) => { b.disabled = wanted[target] + Number(b.dataset.chip) > roomFor(target); });
  drawSpots(state.you, { bet: wanted.main, side: wanted }, true);
}
function setBet(v) { if (v > wanted[target]) Sound.play('chip'); wanted[target] = v; drawBet(); }
document.querySelectorAll('[data-target]').forEach((b) => { b.onclick = () => { target = b.dataset.target; drawBet(); }; });
document.querySelectorAll('[data-chip]').forEach((b) => { b.onclick = () => setBet(wanted[target] + Number(b.dataset.chip)); });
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
  const rank = RANK[card.rank] || card.rank;
  face.replaceChildren(el('span', rank.length > 1 ? 'two' : '', rank), el('span', 's1', SUIT[card.suit]), el('span', 's2', SUIT[card.suit]));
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
  animate = !!state && state.code === s.code && !document.hidden;
  seen = new Set(state ? cardsIn(state).map((c) => c.id) : []);
  newCards = 0;
  state = s;
  endsAt = s.remaining === null ? null : performance.now() + s.remaining;
  if (s.phase === 'lobby') { drawLobby(); show('lobby'); }
  else if (s.phase === 'finished') { drawFinished(); show('finished'); }
  else { drawGame(); show('game'); followTurn(); }
});

const cardsIn = (s) => [...s.dealer.cards, ...s.players.flatMap((p) => p.hands.flatMap((h) => h.cards))];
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
    li.append(avatarEl(p.avatar), el('span', 'grow', p.name), el('small', '', notes.join(', ')));
    if (p.id === state.you) {
      const b = el('button', 'btn small', 'Ändra');
      b.type = 'button';
      b.onclick = openEditor;
      li.append(b);
    }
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
  const bank = state.bankId === state.you;
  const watching = !me.playing ? (state.mode ? 'Du tittar på den här matchen.' : 'Du tittar på och är med nästa match.') : me.out ? 'Du är ute och tittar på.' : null;
  switch (state.phase) {
    case 'betting': return watching || (bank ? 'Du är dealer. Väntar på insatser.' : state.betLimits ? 'Lägg din insats' : 'Väntar på de andras insatser');
    case 'dealing': return state.prompt ? (bank ? 'Du är dealer' : `${state.dealer.name} ska dela ut`) : 'Korten delas ut';
    case 'side': return 'Sidospelen avgörs';
    case 'playing':
      if (state.turn.playerId !== state.you) return `${possessive(nameOf(state.turn.playerId))} tur`;
      return me.hands.length > 1 ? `Din tur, hand ${state.turn.handIndex + 1} av 2` : 'Din tur';
    case 'dealer': return bank ? 'Din tur som dealer' : `${possessive(state.dealer.name)} tur`;
    default: return watching && !me.hands.length ? watching : 'Nästa runda börjar strax';
  }
}

// Vad dealern säger. Samma replik hela fasen, så att den inte byts vid varje kort.
const LINES = {
  betting: ['Lägg era insatser.', 'Var så goda att satsa.', 'Vem känner sig lycklig?', 'Nya kort, nya chanser.'],
  dealing: ['Inga fler insatser.', 'Lycka till!', 'Då kör vi.'],
  side: ['Då ser vi på sidospelen.'],
  playing: ['Kort eller stanna?', 'Ta god tid på dig.', 'Vad blir det?'],
  dealer: ['Då är det min tur.', 'Nu vänder jag.'],
};
function speech() {
  if (state.phase === 'betting' && state.dealer.isNew) return state.bankId ? 'Ny dealer den här rundan.' : `Hej, jag heter ${state.dealer.name}. Jag tar över bordet.`;
  if (state.phase === 'betting' && state.reshuffled) return 'Kortleken är omblandad.';
  if (state.phase === 'results') {
    if (state.dealer.blackjack) return 'Blackjack!';
    return state.dealer.value > 21 ? `${state.dealer.value}, jag gick över.` : `Dealern har ${state.dealer.value}.`;
  }
  const lines = LINES[state.phase] || [''];
  return lines[(state.round * 7 + (state.phase === 'playing' ? state.seq : 0)) % lines.length];
}

function drawBanner(me) {
  const show = state.phase === 'results' && me.playing && (me.hands.length || state.bankId === me.id);
  $('banner').hidden = !show;
  if (!show) return;
  const net = me.roundNet;
  const bj = me.hands.some((h) => h.result?.outcome === 'blackjack');
  $('banner').className = `banner ${net > 0 ? 'plus' : net < 0 ? 'minus' : 'even'}`;
  $('banner').firstChild.textContent = net > 0 ? (bj ? 'Blackjack!' : 'Du vann') : net < 0 ? 'Du förlorade' : 'Push';
  $('banner').lastChild.textContent = net ? signed(net) : 'Insatsen tillbaka';
}

function drawGame() {
  const me = state.players.find((p) => p.id === state.you);
  $('roundInfo').textContent = `${isBankMode() ? `${MODE[state.mode]} · ` : ''}Runda ${state.round} av ${state.totalRounds}`;
  $('gameCode').textContent = state.code;
  $('board').replaceChildren(...state.standings.map((p) => {
    const li = el('li', `${p.place === 1 ? 'first' : ''}${p.id === state.you ? ' me' : ''}`);
    const dots = el('span', 'dots');
    dots.setAttribute('aria-hidden', 'true');
    p.history.forEach((h) => dots.append(el('i', h)));
    li.append(el('span', 'place', `${p.place}.`), avatarEl(p.avatar), el('span', 'nm', p.name), el('b', '', num(p.chips)), dots);
    return li;
  }));

  const bank = state.players.find((p) => p.id === state.bankId);
  if (bank) $('dealer').dataset.seat = bank.id;
  else delete $('dealer').dataset.seat;
  paintAvatar($('dealerAvatar'), state.dealer.avatar);
  $('dealerName').textContent = bank ? `${bank.name}${bank.id === state.you ? ' (du)' : ''}` : state.dealer.name;
  $('dealer').classList.toggle('mine', bank?.id === state.you);
  $('dealerMoney').textContent = bank ? `Dealer · Saldo ${num(bank.balance)}${bank.connected ? '' : ' · Borta'}` : 'Dealer';
  $('speech').textContent = speech();
  $('dealerValue').textContent = state.dealer.cards.length ? (state.dealer.blackjack ? 'Blackjack' : String(state.dealer.value)) : '';
  syncDealt();

  drawBanner(me);
  $('status').textContent = statusText(me);
  $('betBox').hidden = !state.betLimits;
  document.querySelector('.dock').classList.toggle('betting', !!state.betLimits);
  if (state.betLimits) drawBet();
  $('actions').hidden = !state.actions.length;
  document.querySelectorAll('[data-action]').forEach((b) => { b.hidden = !state.actions.includes(b.dataset.action); });
  $('promptBtn').hidden = !state.prompt?.mine;
  if (state.prompt) $('promptBtn').textContent = { deal: 'Dela ut korten', flip: 'Vänd kortet', draw: 'Dra ett kort' }[state.prompt.type];
}
function syncDealt() {
  drawSeats();
  syncCards($('dealerCards'), state.dealer.cards, $('dealerValue'));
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
  const players = state.players.filter((p) => p.playing && p.id !== state.bankId);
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
      plate.append(el('span', 'avatar'), text);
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
    seat.querySelector('.nm').textContent = p.id === state.you ? `${p.name} (du)` : p.name;
    seat.querySelector('.tag').textContent = p.out ? 'Ute' : !p.connected ? 'Borta' : turn ? 'Spelar'
      : state.phase === 'betting' && p.bet ? 'Klar' : '';
    const saldo = el('span', '', 'Saldo ');
    saldo.append(el('b', '', num(p.balance)));
    const insats = el('span', '', 'Insats ');
    insats.append(el('b', '', p.bet ? num(p.bet) : '–'));
    seat.querySelector('.money').replaceChildren(saldo, insats);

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
      : el('span', 'no', `${x.type === 'pairs' ? 'Inget par' : 'Ingen 21+3'} ${signed(x.net)}`))) : []));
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
      n.classList.toggle('now', p.hands.length > 1 && turn && state.turn.handIndex === k);
      const info = [el('span', 'value', valueText(h))];
      if (h.result) {
        const label = { blackjack: 'Blackjack ', bust: 'Över 21 ', push: 'Push ', win: 'Vinst ', lose: 'Förlust ' }[h.result.outcome];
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
      syncCards(n.firstChild, h.cards, n.querySelector('.hand-info'));
    });
  });
}

// På breda skärmar sitter spelarna i en båge. Första platsen är längst till höger, precis
// som på ett riktigt bord, så att korten delas ut från höger till vänster.
const SPREAD = { 1: 0, 2: 19, 3: 29, 4: 33, 5: 38, 6: 41 };
function seatSpot(players, p) {
  const n = players.length;
  const t = n > 1 ? 1 - (players.indexOf(p) * 2) / (n - 1) : 0;
  const x = t * SPREAD[n];
  const lift = 45 * (1 - Math.sqrt(1 - (Math.abs(x) / 50) ** 2));
  return { '--x': `${50 + x}%`, '--lift': `${lift.toFixed(1)}%`, '--tilt': `${(-x * 0.36).toFixed(1)}deg` };
}

const andList = (ps) => new Intl.ListFormat('sv').format(ps.map((p) => p.name));
function awardsFor(list) {
  const top = (key) => {
    const best = Math.max(...list.map((p) => p.stats[key]));
    return best > 0 ? [list.filter((p) => p.stats[key] === best), best] : null;
  };
  return [
    ['won', 'Flest vunna rundor', (n) => `${n} st`],
    ['best', 'Största vinsten', signed],
    ['blackjacks', 'Flest blackjack', (n) => `${n} st`],
    ['side', 'Bäst på sidospel', signed],
  ].map(([key, title, fmt]) => [title, top(key), fmt]).filter(([, t]) => t)
    .map(([title, [ps, n], fmt]) => ({ title, who: andList(ps), value: fmt(n), avatar: ps[0].avatar }));
}

let endKey = '';
function drawFinished() {
  const list = state.standings;
  const top = list.filter((p) => p.place === 1);
  const me = list.find((p) => p.id === state.you);
  const broke = list.length > 0 && list.every((p) => p.out);
  $('winner').textContent = !list.length ? 'Matchen är slut'
    : broke ? 'Huset vann' : top.length > 1 ? 'Delad seger' : me?.place === 1 ? 'Du vann!' : `${top[0].name} vann!`;
  $('winnerSub').textContent = !list.length ? '' : broke ? 'Alla blev av med sina marker.'
    : top.length > 1 ? `${andList(top)} har ${num(top[0].chips)} marker var.`
      : `${num(top[0].chips)} marker${list[1] ? `, ${num(top[0].chips - list[1].chips)} mer än ${list[1].name}` : ''}`;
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
    const diff = p.chips - 1000;
    const text = el('div', 'grow');
    text.append(el('b', '', p.name), el('small', '', `${p.stats.won} vunna, ${p.stats.lost} förlorade${p.stats.push ? `, ${p.stats.push} push` : ''}`));
    const sum = el('div', 'sum');
    sum.append(el('b', '', num(p.chips)), el('small', diff > 0 ? 'plus' : diff < 0 ? 'minus' : '', signed(diff)));
    li.append(el('span', 'place', `${p.place}.`), avatarEl(p.avatar), text, sum);
    return li;
  }));
  $('again').hidden = !isHost();
  $('againInfo').textContent = isHost() ? '' : `Väntar på att ${nameOf(state.hostId)} startar en ny match.`;

  const key = `${state.code}${state.round}${state.seq}`;
  if (key !== endKey) {
    endKey = key;
    $('confetti').replaceChildren(...(broke || calm.matches ? [] : Array.from({ length: 46 }, (_, i) => {
      const n = el('i');
      n.style.cssText = `left:${Math.random() * 100}%;background:${['#F2C14E', '#3B82F6', '#F4F6FB', '#B91C1C'][i % 4]};animation-delay:${Math.random() * 2.5}s;animation-duration:${3 + Math.random() * 2.5}s;rotate:${Math.random() * 180}deg`;
      return n;
    })));
  }
}

drawProfile();
[['A', 'S'], ['K', 'H']].forEach(([rank, suit], id) => $('heroCards').append(makeCard({ id, rank, suit })));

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
    if (second > 0 && second <= 3 && (state.actions.length || state.betLimits)) Sound.play('tick');
  }
  $('clock').textContent = left === null ? '' : Math.ceil(left / 1000);
  $('clock').classList.toggle('low', left !== null && left < 6000);
  $('bar').style.transform = `scaleX(${left === null ? 0 : Math.min(1, left / state.phaseMs)})`;
}, 100);
