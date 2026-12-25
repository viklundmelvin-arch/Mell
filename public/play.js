// Spelet i 3D. Läser samma tillstånd som resten av sidan och ritar kort, marker, dealer och publik
// på bordet från scene.js. Knappar och siffror är vanlig HTML som läggs på rätt plats ovanpå.
import * as T from 'three';
import { V, scene, camera, renderer, paint, std, mesh, seatAt, seatAngle, BOX, chipGeo, chipMats, main, brass, halo, key, sky, lamps, mood, hooks, calm, canvas } from './scene.js';
import * as Face from './dealer.js';

const TOP = 0.956; // filtens höjd
const SHOE = V(1.22, 1.03, -0.3);
const TRASH = V(-1.36, 1.01, -0.4);
const TRAY = V(0, 0.99, -0.4);
const DEALER = V(0, 0.93, -0.7);
const DEALT = V(0, TOP, -0.13);
const ease = (k) => 1 - (1 - k) ** 3;
// Mjuk följning som går lika fort på alla skärmar. share = andel per bild vid 60 bilder i sekunden
let frames = 1;
const soft = (share) => 1 - (1 - share) ** frames;
const mix = (a, b, k) => a + (b - a) * k;
const at = (i, d, side = 0, y = TOP) => seatAt(i, d, side, y);

const world = new T.Group();
world.visible = false;
scene.add(world);
// Kort, marker och glas. De ligger för sig, så att bordet alltid kan dukas av helt på en gång
const loose = new T.Group();
world.add(loose);

// ---------- rörelser ----------
const moves = new Set();
function move(ms, fn, { delay = 0, done } = {}) {
  const m = { start: performance.now() + delay, ms: calm.matches ? 1 : ms, fn, done };
  moves.add(m);
  return m;
}
function runMoves(t) {
  for (const m of moves) {
    const k = Math.min(1, (t - m.start) / m.ms);
    if (k < 0) continue;
    m.fn(k);
    if (k === 1) { moves.delete(m); m.done?.(); }
  }
}

// ---------- kort ----------
const W = 0.205;
const H = 0.287;
const cardGeo = (() => {
  const s = new T.Shape();
  const r = 0.016; const x = W / 2; const y = H / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T.ShapeGeometry(s, 5);
  const p = g.attributes.position; const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5);
  const front = g.clone().rotateX(-Math.PI / 2);
  const back = g.clone().rotateX(-Math.PI / 2).rotateZ(Math.PI);
  return { front, back };
})();
// Korten ska gå att läsa i alla ljus, så trycket påverkas inte av lamporna
const paper = (map) => new T.MeshBasicMaterial({ map, color: '#F0E9DB', toneMapped: false });
const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const faces = new Map();
function face(c) {
  const name = c.rank + c.suit;
  if (!faces.has(name)) {
    const red = c.suit === 'H' || c.suit === 'D';
    const map = paint(320, 448, (g) => {
      const sheet = g.createLinearGradient(0, 0, 320, 448);
      sheet.addColorStop(0, '#FFFFFF'); sheet.addColorStop(1, '#EFEADD');
      g.fillStyle = sheet; g.fillRect(0, 0, 320, 448);
      g.fillStyle = red ? '#B4152F' : '#10182C';
      g.textAlign = 'center';
      g.font = `800 ${c.rank === '10' ? 122 : 142}px Sora, sans-serif`;
      if (c.rank === '10') g.letterSpacing = '-12px';
      g.fillText(c.rank, c.rank === '10' ? 80 : 74, 128);
      g.letterSpacing = '0px';
      g.font = '92px serif'; g.fillText(SUIT[c.suit], 72, 214);
      if (!'JQK'.includes(c.rank)) { g.font = '210px serif'; g.fillText(SUIT[c.suit], 208, 412); }
    });
    if ('JQK'.includes(c.rank)) {
      const img = new Image();
      img.onload = () => { map.image.getContext('2d').drawImage(img, 128, 158, 178, 273); map.needsUpdate = true; };
      img.src = `data:image/svg+xml,${encodeURIComponent(CardArt.court(c.rank, red).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="552" '))}`;
    }
    faces.set(name, paper(map));
  }
  return faces.get(name);
}
// Förlorade kort tonas ner när rundan är avgjord
const dull = new Map();
function shadeOf(m) {
  if (!dull.has(m)) { const d = m.clone(); d.color.multiplyScalar(0.5); dull.set(m, d); }
  return dull.get(m);
}
const backMap = paint(300, 420, (g) => { g.fillStyle = '#0F2352'; g.fillRect(0, 0, 300, 420); });
const backMat = paper(backMap);
function setBack(url) {
  const img = new Image();
  img.onload = () => {
    const g = backMap.image.getContext('2d');
    g.fillStyle = '#FBF6E9'; g.fillRect(0, 0, 300, 420);
    g.drawImage(img, 12, 12, 276, 396);
    backMap.needsUpdate = true;
  };
  img.src = url.replace(/^url\("|"\)$/g, '').replace('%3Csvg%20', '%3Csvg%20width%3D%22300%22%20height%3D%22420%22%20');
}
const blank = paper(paint(8, 8, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8); }));
const cards = new Map(); // id → { g, front, to, open }
function pose(c, p, turn, flip) {
  c.g.position.copy(p);
  c.g.rotation.set(0, turn, flip, 'YXZ');
}
function send(c, to, ms, opts = {}) {
  const from = { p: c.g.position.clone(), turn: c.g.rotation.y, flip: c.g.rotation.z };
  const lift = opts.lift ?? 0.14;
  c.to = to;
  c.move && moves.delete(c.move);
  c.move = move(ms, (k) => {
    const e = ease(k);
    const f = opts.flipLate ? T.MathUtils.smoothstep(k, 0.5, 1) : e;
    const p = from.p.clone().lerp(to.p, e);
    p.y += Math.sin(Math.min(1, k * 1.05) * Math.PI) * lift;
    pose(c, p, mix(from.turn, to.turn, e), mix(from.flip, to.flip, f));
  }, opts);
}
function syncCards(list, quick) {
  const ids = new Set(list.map((x) => x.card.id));
  let gone = 0;
  for (const [id, c] of cards) {
    if (ids.has(id)) continue;
    cards.delete(id);
    const drop = () => loose.remove(c.g);
    if (quick) drop();
    else send(c, { p: TRASH.clone(), turn: 0.2, flip: Math.PI }, 620, { delay: gone++ * 35, lift: 0.1, done: drop });
  }
  let fresh = 0;
  for (const { card, p, turn, size, lost } of list) {
    let c = cards.get(card.id);
    const flip = card.hidden ? Math.PI : 0;
    const isNew = !c;
    if (isNew) {
      const g = new T.Group();
      const front = mesh(cardGeo.front, blank, 0, 0, 0, g);
      mesh(cardGeo.back, backMat, 0, 0, 0, g);
      loose.add(g);
      c = { g, front, to: null };
      cards.set(card.id, c);
      pose(c, SHOE, -0.5, Math.PI);
    }
    if (!card.hidden) c.front.material = lost ? shadeOf(face(card)) : face(card);
    c.g.scale.setScalar(size);
    const to = { p, turn, flip };
    if (c.to && c.to.p.distanceTo(p) < 0.001 && Math.abs(c.to.turn - turn) < 0.001 && c.to.flip === flip) continue;
    if (quick) { c.to = to; c.move && moves.delete(c.move); pose(c, p, turn, flip); }
    else if (isNew) send(c, to, 780, { delay: fresh++ * 380, flipLate: true });
    else send(c, to, c.to.flip !== flip ? 700 : 420, { lift: c.to.flip !== flip ? 0.2 : 0.02 });
  }
}

// ---------- marker ----------
const VALUES = [[10, 3], [5, 1], [2, 2], [1, 0]]; // antal minsta insatser → färg
const piles = new Map(); // nyckel → { g, amount, p, gone }
function pileOf(amount, min) {
  const kinds = [];
  let rest = amount;
  for (const [x, kind] of VALUES) for (; rest >= x * min && kinds.length < 12; rest -= x * min) kinds.push(kind);
  if (!kinds.length && amount) kinds.push(0);
  const g = new T.Group();
  kinds.forEach((kind, i) => {
    const m = mesh(chipGeo, chipMats[kind], (Math.random() - 0.5) * 0.008, 0.008 + i * 0.0165, (Math.random() - 0.5) * 0.008, g);
    m.scale.set(1.45, 1.45, 1.45);
    m.rotation.y = Math.random() * 6;
  });
  return g;
}
function slide(g, from, to, ms, opts = {}) {
  g.position.copy(from);
  return move(ms, (k) => {
    const e = ease(k);
    g.position.lerpVectors(from, to, e);
    g.position.y += Math.sin(k * Math.PI) * (opts.lift ?? 0.08);
  }, opts);
}
function setPile(name, amount, p, from, min, quick) {
  const old = piles.get(name);
  if (old && old.amount === amount && old.p.distanceTo(p) < 0.001) return;
  if (old) loose.remove(old.g);
  if (!amount) { piles.delete(name); return; }
  const g = pileOf(amount, min);
  loose.add(g);
  piles.set(name, { g, amount, p });
  if (quick || (old && old.amount >= amount && old.p.distanceTo(p) < 0.001)) g.position.copy(p);
  else if (old && old.amount < amount) { // fler marker: bara den översta faller ner
    g.position.copy(p);
    const last = g.children.at(-1); const y = last.position.y;
    move(260, (k) => { last.position.y = y + (1 - ease(k)) * 0.16; });
  } else slide(g, old ? old.p : from, p, 420);
}
// Vinster betalas från dealerns låda, förluster dras in
function settlePile(name, home, net, min) {
  const pile = piles.get(name);
  if (!pile) return;
  piles.delete(name);
  const { g, p } = pile;
  const away = () => loose.remove(g);
  if (net < 0) return slide(g, p, TRAY, 620, { delay: 900, done: away });
  if (net > 0) {
    const win = pileOf(net, min);
    win.visible = false;
    loose.add(win);
    const next = p.clone().add(V(0.1, 0, 0));
    move(1, () => { win.visible = true; }, { delay: 1000 });
    slide(win, TRAY, next, 620, { delay: 1000 });
    move(560, (k) => { win.position.lerpVectors(next, home, ease(k)); }, { delay: 2300, done: () => loose.remove(win) });
  }
  slide(g, p, home, 560, { delay: net > 0 ? 2300 : 1500, lift: 0.03, done: away });
}

// ---------- dealern ----------
const load = (svg, done) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = 768; c.height = 804;
    c.getContext('2d').drawImage(img, 0, 0, 768, 804);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    done(t);
  };
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
};
const dealer = { key: null, map: null, g: new T.Group(), lean: 0, reach: 0 };
dealer.g.position.copy(DEALER);
dealer.g.add(Face.body);
world.add(dealer.g);
function setDealer(d) {
  const name = Number.isInteger(d.house) ? `h${d.house}` : `p${JSON.stringify(d.avatar)}`;
  if (dealer.key === name) return;
  dealer.key = name;
  const wear = (map, house) => {
    if (dealer.key !== name) { map.dispose(); return; }
    Face.wear(map, house);
    dealer.map?.dispose();
    dealer.map = map;
  };
  if (Number.isInteger(d.house)) {
    Face.photo(d.house, (map) => wear(map, d.house), () => load(Portrait.svg(d.house, { body: true }), (map) => wear(map, null)));
    return;
  }
  if (!d.avatar) { Face.body.visible = false; return; }
  // En spelare som är dealer: spelarens egen avatar ovanför dealerns väst
  const inner = Avatar.svg(d.avatar).replace('<svg ', '<svg x="38" y="20" width="124" height="124" ');
  load(Portrait.svg(0, { body: true, face: `<defs><clipPath id="round"><circle cx="100" cy="82" r="62"/></clipPath></defs><g clip-path="url(#round)">${inner}</g><circle cx="100" cy="82" r="62" fill="none" stroke="#D2A04A" stroke-width="4"/>` }), (map) => wear(map, null));
}
function moveDealer(t) {
  dealer.lean += (dealer.reach - dealer.lean) * soft(0.07);
  dealer.g.quaternion.copy(camera.quaternion);
  dealer.g.scale.setScalar(small(bounds) ? 0.86 : 1);
  Face.live(t, { reach: dealer.reach * 1.1, lean: dealer.lean * 0.5, level: Voice.level, calm: calm.matches });
  Face.shade(1 - dim * 0.12);
}

// ---------- ljuset på den som spelar ----------
const pool = new T.Mesh(new T.CircleGeometry(0.42, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: halo, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
pool.renderOrder = 1;
world.add(pool);
let poolTo = null;

// ---------- glasen ----------
const clear = new T.MeshPhysicalMaterial({ color: '#E8F1FF', roughness: 0.05, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false });
const liquid = (color) => std(color, 0.15, 0, { emissive: color, emissiveIntensity: 0.35 });
const tube = (a, b, h, y, mat, open = true) => { const m = new T.Mesh(new T.CylinderGeometry(a, b, h, 24, 1, open), mat); m.position.y = y; return m; };
const GLASS = {
  water: () => [tube(0.045, 0.038, 0.13, 0.065, clear), tube(0.04, 0.036, 0.09, 0.05, liquid('#A9D3F5'), false)],
  espresso: () => [tube(0.04, 0.026, 0.05, 0.035, std('#F5F1E8', 0.3)), tube(0.036, 0.034, 0.006, 0.055, liquid('#2A1409'), false), tube(0.06, 0.05, 0.008, 0.006, std('#F5F1E8', 0.3), false)],
  beer: () => [tube(0.05, 0.043, 0.15, 0.075, clear), tube(0.045, 0.04, 0.11, 0.06, liquid('#E59A17'), false), tube(0.047, 0.046, 0.025, 0.128, std('#FFF8E6', 0.9), false)],
  whiskey: () => [tube(0.05, 0.045, 0.08, 0.04, clear), tube(0.045, 0.042, 0.035, 0.022, liquid('#B4601A'), false)],
  martini: () => [tube(0.068, 0.004, 0.06, 0.125, clear), tube(0.052, 0.004, 0.044, 0.118, liquid('#DDE6B0'), false), tube(0.004, 0.004, 0.09, 0.05, clear), tube(0.038, 0.04, 0.005, 0.003, clear, false)],
  champagne: () => [tube(0.026, 0.018, 0.12, 0.13, clear), tube(0.023, 0.017, 0.09, 0.12, liquid('#F3D27A'), false), tube(0.004, 0.004, 0.07, 0.035, clear), tube(0.032, 0.034, 0.005, 0.003, clear, false)],
};
const glasses = new Map();
function setGlass(p, quick) {
  const name = p.glass ? `${p.glass}${p.drinks}` : null;
  const old = glasses.get(p.id);
  if ((old?.name || null) === name) return;
  if (old) { loose.remove(old.g); glasses.delete(p.id); }
  if (!name || !GLASS[p.glass]) return;
  const g = new T.Group();
  g.add(...GLASS[p.glass]());
  loose.add(g);
  glasses.set(p.id, { g, name });
  const to = at(p.seat, -0.12, -0.27);
  if (quick) g.position.copy(to);
  else slide(g, at(p.seat, 0.9, -0.6, 1.3), to, 900);
}

// ---------- publiken i finalen ----------
const crowd = { g: new T.Group(), people: [], heat: 0, want: 0, flash: 0 };
function buildCrowd() {
  if (crowd.people.length) return;
  const looks = [0, 1, 2, 3].map((n) => paint(160, 260, (g) => {
    const rim = g.createLinearGradient(0, 0, 160, 0);
    rim.addColorStop(0, '#6B4A2C'); rim.addColorStop(0.25, '#1A1624'); rim.addColorStop(0.75, '#141827'); rim.addColorStop(1, '#31507F');
    g.fillStyle = rim;
    g.beginPath(); g.ellipse(80, 62, 30, 38, 0, 0, 7); g.fill();
    if (n === 1) { g.beginPath(); g.ellipse(80, 70, 42, 52, 0, 0, 7); g.fill(); }
    if (n === 2) { g.beginPath(); g.ellipse(80, 20, 18, 16, 0, 0, 7); g.fill(); }
    g.beginPath(); g.moveTo(66, 90); g.lineTo(94, 90); g.bezierCurveTo(100, 112, 152, 108, 154, 170); g.lineTo(158, 260); g.lineTo(2, 260); g.lineTo(6, 170); g.bezierCurveTo(8, 108, 60, 112, 66, 90); g.fill();
    if (n === 3) { g.lineWidth = 24; g.lineCap = 'round'; g.strokeStyle = '#1C1A28'; g.beginPath(); g.moveTo(24, 150); g.lineTo(18, 60); g.moveTo(136, 150); g.lineTo(144, 52); g.stroke(); }
    const fade = g.createLinearGradient(0, 170, 0, 260);
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, '#000');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(0, 170, 160, 90);
  }));
  for (let row = 0; row < 3; row++) {
    const n = 16 + row * 4;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (1.02 + (i + (row % 2) * 0.5) / n * 0.96);
      const r = 3 + row * 0.62;
      const s = new T.Sprite(new T.SpriteMaterial({ map: looks[(i * 7 + row) % 4], transparent: true, depthWrite: false }));
      s.scale.set(0.62, 1.01, 1);
      s.position.set(Math.cos(a) * r * 1.25, 0.42 + row * 0.27, Math.sin(a) * r * 0.62 - 0.45);
      s.userData = { y: s.position.y, beat: Math.random() * 6, speed: 0.7 + Math.random() * 0.7 };
      crowd.g.add(s);
      crowd.people.push(s);
    }
  }
  crowd.bulb = new T.Sprite(new T.SpriteMaterial({ map: halo, color: '#DCE8FF', blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  crowd.bulb.scale.setScalar(1.5);
  crowd.g.add(crowd.bulb);
  scene.add(crowd.g);
}
function moveCrowd(t) {
  crowd.heat += (crowd.want - crowd.heat) * soft(0.04);
  crowd.g.visible = !!st?.tournament?.final && world.visible;
  if (!crowd.g.visible) return;
  const s = t / 1000;
  if (!calm.matches) for (const p of crowd.people) p.position.y = p.userData.y + Math.abs(Math.sin(s * p.userData.speed * (1.4 + crowd.heat * 3) + p.userData.beat)) * (0.015 + crowd.heat * 0.13);
  // Kamerablixtar, glest så att det aldrig blir ett blinkande ljus
  if (!calm.matches && t > crowd.flash) {
    crowd.flash = t + 1500 + Math.random() * 3500;
    const p = crowd.people[Math.floor(Math.random() * crowd.people.length)];
    crowd.bulb.position.copy(p.position).add(V(0.2, 0.2, 0.1));
    move(420, (k) => { crowd.bulb.material.opacity = (1 - k) * 0.7; });
  }
}
let dim = 0;
let lit = 0; // vilket rums ljus som gäller
function light() {
  const final = world.visible && st?.tournament?.final ? 1 : 0;
  if (dim === final && lit === mood.no) return;
  lit = mood.no;
  dim += (final - dim) * soft(0.05);
  if (Math.abs(dim - final) < 0.002) dim = final;
  sky.intensity = mood.sky * (1 - dim * 0.65);
  key.intensity = mood.key * (1 + dim * 0.5);
  lamps.forEach((l, i) => { l.intensity = mood.lamps[i] * (1 - dim * 0.6); });
}

// ---------- kameran ----------
let st = null;
let me = null;
let first = true;
let view = 0; // hur mycket korten vrids mot den egna platsen (mobil)
let tipsy = 0;
let tipsyTo = 0;
let pitch = 0.85;
const eye = { aim: V(0, 1, 0), yaw: 0, zoom: 1 };
const small = (a) => (a?.width || canvas.clientWidth) < 640;
const lean = (i) => Math.PI / 2 - seatAngle(i);
// Den som är dealer eller tittar på ser mitten av dem som spelar
const mySeat = () => {
  const here = st.players.filter((p) => p.playing && !p.eliminated && p.id !== st.bankId);
  if (here.includes(me)) return me.seat;
  return here.length ? here.reduce((sum, p) => sum + p.seat, 0) / here.length : 3.5;
};
let lastFrame = 0;
hooks.camera = (now, t, a) => {
  frames = Math.min(90, Math.max(0.2, (t - lastFrame) / 16.7));
  lastFrame = t;
  if (!st) return 0;
  const phone = small(a);
  const s = t / 1000;
  const seat = mySeat();
  view = phone ? lean(seat) * 0.3 : 0;
  const active = st.phase === 'playing' ? st.players.find((p) => p.id === st.turn.playerId) : null;
  const final = !!st.tournament?.final;
  const dealing = st.phase === 'dealer' || st.phase === 'results';
  let aim; let yaw = view; let zoom = 1; let wide = 0;
  if (phone) {
    const at0 = active && active.id !== st.you ? active.seat : seat;
    yaw = lean(at0) * 0.3;
    wide = Math.abs(lean(at0)) * 0.42; // hörnplatserna behöver mer i bild
    const p = at(at0, -0.52);
    aim = V(p.x * 0.58, 1.29, mix(-0.5, p.z, 0.52)); // högt nog för att dealerns ansikte ska synas under ledartavlan
    if (final) { aim.y += 0.16; zoom = 1.1; }
    if (dealing) zoom *= 0.96;
    // Luta dig fram när det är dags att satsa, så att cirklarna blir lätta att träffa
    if (st.betLimits) { const q = at(seat, -0.36); aim = V(q.x * 0.94, 0.97, q.z - 0.12); yaw = lean(seat) * 0.62; wide = 0; zoom = 0.68; }
  } else {
    aim = V(0, 0.99, 0.22);
    if (active) aim.add(V(at(active.seat, -0.4).x * 0.1, 0, 0));
    if (final) aim.y += 0.1;
    if (dealing) { aim.z -= 0.08; zoom = 0.95; }
    yaw += Math.sin(s * 0.11) * 0.02;
  }
  if (final && !calm.matches) {
    yaw += Math.sin(s * 0.23) * (phone ? 0.05 : 0.11);
    zoom *= (st.phase === 'dealer' ? 0.86 : 0.95);
  }
  if (st.phase === 'stage') { yaw += calm.matches ? 0 : s * 0.12 % 6.28; zoom = 1.12; }
  const speed = first ? 1 : soft(0.045);
  first = false;
  eye.aim.lerp(aim, speed);
  let turn = yaw - eye.yaw;
  turn -= Math.round(turn / 6.283) * 6.283;
  eye.yaw += turn * speed;
  eye.zoom += (zoom - eye.zoom) * speed;
  const h = canvas.clientHeight || 1;
  const unit = Math.tan(camera.fov * Math.PI / 360) * 2 / h;
  const w = a?.width || canvas.clientWidth;
  const tall = a?.height || h;
  const need = Math.max((phone ? 1.62 + wide : 4.35) / (w * unit), (phone ? 2.2 : 2.62) / (tall * unit)) * eye.zoom;
  pitch += ((phone ? (final ? 0.74 : mood.no ? 0.82 : 0.9) : final ? 0.55 : mood.pitch) - pitch) * speed; // lägre kamera i finalen, så att publiken syns
  const dir = V(Math.sin(eye.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(eye.yaw) * Math.cos(pitch));
  now.look.copy(eye.aim);
  now.pos.copy(eye.aim).addScaledVector(dir, need);
  // Några glas för mycket: rummet gungar, men långsamt och lagom
  tipsy += (tipsyTo - tipsy) * soft(0.012);
  if (tipsy < 0.01 || calm.matches) return 0;
  now.look.x += Math.sin(s * 0.63) * 0.12 * tipsy;
  now.look.z += Math.sin(s * 0.47 + 1) * 0.06 * tipsy;
  now.pos.addScaledVector(dir, Math.sin(s * 0.38) * 0.22 * tipsy);
  return Math.sin(s * 0.8) * 0.075 * tipsy;
};

// ---------- HTML ovanpå bordet ----------
const felt = document.querySelector('.felt');
const probe = V(0, 0, 0);
let bounds = null;
function screen(p) {
  probe.copy(p).project(camera);
  return [(probe.x + 1) / 2 * canvas.clientWidth - bounds.left, (1 - probe.y) / 2 * canvas.clientHeight - bounds.top];
}
// keep: så långt från kanterna i sidled måste mitten ligga
const put = (n, p, keep = 0, low = 1e4, high = -1e4) => {
  if (!n) return;
  const [x, y] = screen(p);
  n.style.setProperty('--px', `${(keep ? Math.max(keep, Math.min(bounds.width - keep, x)) : x).toFixed(1)}px`);
  n.style.setProperty('--py', `${Math.max(high, Math.min(low, y)).toFixed(1)}px`);
};
const ui = new Map(); // spelare → deras HTML
let dealerUi = null;
function findUi() {
  ui.clear();
  for (const p of st.players) {
    const n = document.querySelector(`#seats [data-seat="${CSS.escape(p.id)}"]`);
    if (n) ui.set(p.id, { n, plate: n.querySelector('.plate'), spot: n.querySelector('.spot'), pp: n.querySelector('.pp'), p3: n.querySelector('.p3'), res: n.querySelector('.side-res'), hands: [...n.querySelectorAll('.hand')] });
  }
  dealerUi = { banner: document.getElementById('banner'), value: document.getElementById('dealerValue'), who: document.querySelector('.dealer-who') };
  // Måtten läses bara när något har ändrats, inte i varje bild
  const size = (n) => ({ n, w: n.offsetWidth, h: n.offsetHeight });
  for (const u of ui.values()) { u.tags = u.hands.map(size); u.half = u.plate.offsetWidth / 2 + 8; }
  dealerUi.tag = size(dealerUi.value);
}
// Summorna knuffar isär varandra åt det håll där det är kortast väg, så att ingen skymmer en annan
function spread(tags) {
  for (let round = 0; round < 12; round++) {
    let calmNow = true;
    for (let i = 0; i < tags.length; i++) for (let j = i + 1; j < tags.length; j++) {
      const a = tags[i]; const b = tags[j];
      const dx = (a.w + b.w) / 2 + 3 - Math.abs(a.x - b.x);
      const dy = (a.h + b.h) / 2 + 3 - Math.abs(a.y - b.y);
      if (dx <= 0.5 || dy <= 0.5) continue;
      calmNow = false;
      const axis = dx < dy ? 'x' : 'y';
      const way = (a[axis] <= b[axis] ? 1 : -1) * Math.min(dx, dy);
      const share = a.fixed ? 0 : b.fixed ? 1 : 0.5;
      a[axis] -= way * share;
      b[axis] += way * (1 - share);
    }
    if (calmNow) break;
  }
}
// Delade händer ligger bredvid varandra i två smala kolumner, så att de ryms framför den egna platsen
const handSide = (p, k) => (p.hands.length > 1 ? (k - 0.5) * (small(bounds) ? 0.23 : 0.2) : 0);
function placeUi() {
  if (!bounds || !st) return;
  const phone = small(bounds);
  const [ax] = screen(DEALT); const [bx] = screen(DEALT.clone().add(V(Math.cos(eye.yaw), 0, -Math.sin(eye.yaw))));
  const meter = Math.hypot(bx - ax);
  felt.style.setProperty('--m', `${meter.toFixed(1)}px`);
  const tags = [];
  for (const p of st.players) {
    const u = ui.get(p.id);
    if (!u) continue;
    u.n.classList.toggle('pinned', phone && p.id === st.you);
    put(u.plate, at(p.seat, phone ? 0.2 : 0.16 + Math.max(0, Math.abs(p.seat - 3.5) - 1.5) * 0.44, 0, 1), phone ? (p.id === st.you ? 106 : 0) : u.half, phone ? bounds.height - 72 : 1e4);
    put(u.spot, at(p.seat, BOX.main)); put(u.pp, at(p.seat, BOX.main, BOX.side)); put(u.p3, at(p.seat, BOX.main, -BOX.side));
    put(u.res, at(p.seat, BOX.cards - 0.16), 70);
    u.tags.forEach((g, k) => { [g.x, g.y] = screen(at(p.seat, BOX.cards + 0.16, handSide(p, k))); tags.push(g); });
  }
  const n = st.dealer.cards.length;
  const right = V(Math.cos(eye.yaw), 0, -Math.sin(eye.yaw));
  const total = DEALT.clone().addScaledVector(right, (n * dealerStep(n)) / 2 + (phone ? 0.13 : 0.17));
  put(dealerUi.value, total);
  put(dealerUi.banner, TRAY); // resultatet ligger över markerna, så att alla kort syns
  if (dealerUi.tag.w) {
    const [x, y] = screen(total);
    tags.push(Object.assign(dealerUi.tag, { x: x + dealerUi.tag.w / 2, y, fixed: true }));
  }
  spread(tags);
  for (const g of tags) {
    if (g.fixed) continue;
    g.n.style.setProperty('--px', `${g.x.toFixed(1)}px`);
    g.n.style.setProperty('--py', `${g.y.toFixed(1)}px`);
  }
  // På mobilen ligger repliken som en undertext över västen
  if (phone) put(dealerUi.who, V(DEALER.x, 1.13, DEALER.z), 150, 1e4, 100);
  else put(dealerUi.who, V(DEALER.x, 1.72, DEALER.z).addScaledVector(right, 0.36));
}
const dealerStep = (n) => (n > 4 ? 0.13 : n > 2 ? 0.17 : 0.225);

// Avbryter alla rörelser och tar bort allt löst, även kort som var på väg bort
function wipe() {
  moves.clear();
  loose.clear();
  if (crowd.bulb) crowd.bulb.material.opacity = 0;
  cards.clear(); piles.clear(); glasses.clear();
}

// ---------- vinnande händer ----------
const glowGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function shineOn(p, turn, natural) {
  const g = new T.Mesh(glowGeo, new T.MeshBasicMaterial({ map: halo, color: natural ? '#FFE08A' : '#F2B84A', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
  g.position.copy(p).setY(TOP + 0.002);
  g.rotation.y = turn;
  g.scale.set(0.72, 1, 0.74);
  g.renderOrder = 2;
  loose.add(g);
  move(3600, (k) => { g.material.opacity = Math.min(1, k * 7, (1 - k) * 4) * (0.85 + Math.sin(k * 26) * 0.15); }, { delay: 900, done: () => { loose.remove(g); g.material.dispose(); } });
}
// Med ess eller tio uppe kikar dealern på det dolda kortet innan någon får spela
function peek() {
  const hole = st.dealer.cards[1];
  const c = hole?.hidden && cards.get(hole.id);
  if (!c?.to || !['A', '10', 'J', 'Q', 'K'].includes(st.dealer.cards[0].rank)) return;
  const { p, turn, flip } = c.to;
  c.move && moves.delete(c.move);
  c.move = move(1300, (k) => {
    const lift = Math.min(1, Math.sin(k * Math.PI) * 1.5);
    pose(c, p, turn, flip);
    c.g.position.y += lift * 0.05;
    c.g.rotation.x = lift * 0.42;
  });
}

// ---------- tillståndet ----------
function update(next, bets) {
  const prev = st && st.code === next.code ? st : null;
  st = next;
  me = st.players.find((p) => p.id === st.you);
  if (!world.visible) return;
  if (!prev) wipe();
  const quick = !prev || document.hidden;
  if (st.tournament?.final) buildCrowd();
  setDealer(st.dealer);
  const phone = small(bounds);
  view = phone ? lean(mySeat()) * 0.3 : 0;
  const min = st.stakes.min;
  const list = [];
  const size = phone ? 1.12 : 1;
  const n = st.dealer.cards.length;
  st.dealer.cards.forEach((card, j) => list.push({ card, size, turn: view, p: DEALT.clone().add(V(Math.cos(view), 0, -Math.sin(view)).multiplyScalar((j - (n - 1) / 2) * dealerStep(n) * size)).setY(TOP + j * 0.0025) }));
  for (const p of st.players) {
    if (!p.playing || p.eliminated || p.id === st.bankId) continue;
    const turn = view + (lean(p.seat) - view) * 0.4;
    const right = V(Math.cos(turn), 0, -Math.sin(turn));
    const up = V(-Math.sin(turn), 0, -Math.cos(turn));
    const split = p.hands.length > 1;
    p.hands.forEach((h, k) => {
      const c = h.cards.length;
      const step = c > 5 ? 0.042 : c > 4 ? 0.055 : c > 2 ? 0.078 : 0.1;
      const down = Math.min(0.07, 0.2 / Math.max(1, c - 1)); // delad hand: nästa kort läggs närmare spelaren, så att alla siffror syns
      const base = at(p.seat, BOX.cards, handSide(p, k));
      const lost = st.phase === 'results' && h.result?.net < 0;
      h.cards.forEach((card, j) => list.push({ card, lost, turn, size: split ? 0.8 : size, p: (split ? base.clone().addScaledVector(up, (c - 1 - j) * down) : base.clone().addScaledVector(right, (j - (c - 1) / 2) * step).addScaledVector(up, j * 0.012)).setY(TOP + j * 0.0025) }));
      if (prev && prev.phase !== 'results' && st.phase === 'results' && h.result?.net > 0) shineOn(base, turn, h.result.outcome === 'blackjack');
    });
    const mine = p.id === st.you && bets;
    const from = at(p.seat, 0.05);
    const settling = st.phase === 'results';
    if (settling && prev?.phase !== 'results' && prev) {
      p.hands.forEach((h, k) => settlePile(`${p.id}m${k}`, from, h.result?.net || 0, min));
    } else if (!settling) {
      const main0 = mine ? bets.main : p.hands.length ? p.hands[0].bet : p.bet;
      setPile(`${p.id}m0`, main0, at(p.seat, BOX.main, split ? handSide(p, 0) : 0), from, min, quick);
      setPile(`${p.id}m1`, split ? p.hands[1].bet : 0, at(p.seat, BOX.main, split ? handSide(p, 1) : 0), from, min, quick);
    }
    for (const [type, side] of [['pairs', BOX.side], ['plus3', -BOX.side]]) {
      const name = `${p.id}${type}`;
      const res = p.sideResults?.find((x) => x.type === type);
      if (res && prev && st.phase === 'side' && prev.phase !== 'side') settlePile(name, from, res.net, min);
      else if (!p.sideResults) setPile(name, mine ? bets[type] : p.side[type], at(p.seat, BOX.main, side), from, min, quick);
    }
    setGlass(p, quick);
  }
  const here = new Set(st.players.filter((p) => p.playing && !p.eliminated && p.id !== st.bankId).map((p) => p.id));
  for (const [name, pile] of piles) if (![...here].some((id) => name.startsWith(id))) { loose.remove(pile.g); piles.delete(name); }
  for (const [id, x] of glasses) if (!here.has(id)) { loose.remove(x.g); glasses.delete(id); }
  syncCards(list, quick);
  if (!quick && st.phase === 'playing' && ['dealing', 'side'].includes(prev.phase)) peek();

  const active = st.phase === 'playing' ? st.players.find((p) => p.id === st.turn.playerId) : null;
  poolTo = active ? at(active.seat, -0.48, handSide(active, st.turn.handIndex), TOP + 0.004) : st.phase === 'dealer' ? DEALT.clone().setY(TOP + 0.004) : null;
  dealer.reach = active ? at(active.seat, -0.4).x * 0.8 : 0;
  crowd.want = { dealing: 0.35, playing: 0.55, dealer: 1, results: 1, stage: 0.7 }[st.phase] || 0.2;
  tipsyTo = Math.min(1, (me?.tipsy || 0) / 6);
  main.chairs.forEach((c, i) => {
    const p = st.players.find((x) => x.seat === i + 1 && x.playing && !x.eliminated);
    c.visible = !small(bounds) || !p || p.id !== st.you;
    c.userData.cloth.color.set(p ? Avatar.chair(p.avatar) : '#4A3A33');
  });
  findUi();
  placeUi();
}

// Dubbelseende: en genomskinlig kopia av bilden som glider iväg
const ghost = document.getElementById('ghost');
const ink = ghost.getContext('2d');
hooks.tick = (t) => {
  runMoves(t);
  moveDealer(t);
  moveCrowd(t);
  light();
  if (poolTo) pool.position.lerp(poolTo, soft(0.12));
  pool.material.opacity += ((poolTo ? 0.5 + Math.sin(t / 420) * 0.1 : 0) - pool.material.opacity) * soft(0.08);
  if (moves.size) renderer.shadowMap.needsUpdate = true;
  placeUi();
};
hooks.after = (t) => {
  const show = tipsy > 0.2 && !calm.matches;
  ghost.hidden = !show;
  if (!show) return;
  const w = Math.round(canvas.width / 2); const h = Math.round(canvas.height / 2);
  if (ghost.width !== w || ghost.height !== h) { ghost.width = w; ghost.height = h; }
  ink.drawImage(canvas, 0, 0, w, h);
  const s = t / 1000;
  ghost.style.opacity = (tipsy - 0.1) * 0.42;
  ghost.style.transform = `translate(${(Math.sin(s * 0.9) * 26 * tipsy).toFixed(1)}px, ${(Math.cos(s * 0.7) * 9 * tipsy).toFixed(1)}px) scale(${(1 + tipsy * 0.02).toFixed(3)})`;
};

window.Play = {
  // Bordets yta på skärmen
  open() {
    bounds = felt.getBoundingClientRect();
    felt.classList.toggle('tight', bounds.width < 1000);
    if (!world.visible) { world.visible = true; first = true; st = null; }
    window.Lounge.play();
    window.Lounge.frame({ left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height });
    if (st) { findUi(); placeUi(); }
  },
  close() {
    world.visible = false;
    crowd.g.visible = false;
    ghost.hidden = true;
    st = null;
    wipe();
    main.chairs.forEach((c) => { c.visible = true; });
    dim = 0;
    sky.intensity = mood.sky; key.intensity = mood.key; lamps.forEach((l, i) => { l.intensity = mood.lamps[i]; });
    renderer.shadowMap.needsUpdate = true;
  },
  update,
  back: setBack,
};
window.dispatchEvent(new Event('play3d'));
