// Salongen i 3D: baren, borden och kameran. De privata rummen ligger i rooms.js.
// Samma scen används på startsidan, i lobbyn och i spelet.
// play.js lägger spelet ovanpå samma bord. app.js styr den via window.Lounge och klarar sig utan den om WebGL saknas.
import * as T from 'three';

const canvas = document.getElementById('scene');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const V = (x, y, z) => new T.Vector3(x, y, z);
const FELT = [['#17905B', '#0B6B42', '#04301F'], ['#2464B4', '#123F7C', '#071D42'], ['#A82A47', '#761730', '#36060F'], ['#424B5E', '#232936', '#0B0E14'], ['#6642B4', '#40237F', '#1A0B3C']];

const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // inget i rummet flyttar sig utom kameran

const scene = new T.Scene();
scene.background = new T.Color('#05070D');
scene.fog = new T.Fog('#05070D', 10, 24);
const camera = new T.PerspectiveCamera(42, 1, 0.1, 60);
// Allt som hör till baren ligger i en egen grupp, så att den kan bytas mot ett privat rum
const salon = new T.Group();
scene.add(salon);

// ---------- material ----------
function paint(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
// Mässing och marmor behöver något att spegla: ett litet låtsasrum med varma lampor
{
  const env = new T.Scene();
  env.background = new T.Color('#0A0D16');
  const lamp = (color, power, x, y, z, w, h) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  lamp('#FFC879', 9, 0, 4, -6, 9, 1.2); lamp('#FFE2B0', 12, 0, 7, 0, 2.5, 2.5); lamp('#4C7DFF', 3, 8, 2, 2, 2, 6); lamp('#FFB15C', 5, -8, 2, -1, 2, 5); lamp('#FFFFFF', 2, 0, 3, 8, 6, 1);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.03).texture;
  scene.environmentIntensity = 0.55;
}
const std = (color, roughness, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
const brass = std('#D2A04A', 0.24, 1);
const wood = std('#ffffff', 0.38, 0.05, { map: paint(512, 512, (g, w, h) => {
  g.fillStyle = '#3A1D10'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(${i % 2 ? '18,7,3' : '122,66,36'},${0.05 + Math.random() * 0.16})`;
    g.lineWidth = 1 + Math.random() * 3;
    const y = Math.random() * h;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 14, w * 0.6, y - 14, w, y); g.stroke();
  }
}, [2, 1]) });
const marble = std('#ffffff', 0.16, 0.1, { map: paint(1024, 1024, (g, w, h) => {
  g.fillStyle = '#0C0F17'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    g.strokeStyle = `rgba(${i % 4 ? '150,165,195' : '226,180,96'},${0.05 + Math.random() * 0.14})`;
    g.lineWidth = 0.6 + Math.random() * 2;
    let x = Math.random() * w; let y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { x += (Math.random() - 0.35) * 130; y += (Math.random() - 0.5) * 130; g.lineTo(x, y); }
    g.stroke();
  }
  g.strokeStyle = 'rgba(214,165,80,.75)'; g.lineWidth = 5; g.strokeRect(0, 0, w, h);
  g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h / 2); g.closePath(); g.stroke();
}, [9, 9]) });
const leather = std('#2A140C', 0.45);
const dark = std('#0B0E16', 0.6);
const glow = (color, power) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), toneMapped: true });
const halo = paint(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,214,140,1)'); r.addColorStop(0.25, 'rgba(255,190,100,.42)'); r.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
});
function shine(x, y, z, size, opacity = 0.8, parent = salon) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: halo, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity, fog: false }));
  s.position.set(x, y, z);
  s.scale.setScalar(size);
  parent.add(s);
  return s;
}
function mesh(geo, mat, x = 0, y = 0, z = 0, parent = salon) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d, mat, x, y, z, parent) => mesh(new T.BoxGeometry(w, h, d), mat, x, y, z, parent);

// ---------- rummet ----------
{
  const floor = mesh(new T.PlaneGeometry(30, 30), marble);
  floor.rotation.x = -Math.PI / 2;
  const roof = mesh(new T.PlaneGeometry(30, 30), dark, 0, 4.6, 0);
  roof.rotation.x = Math.PI / 2;
  const panel = std('#101B33', 0.55, 0.1);
  box(22, 4.6, 0.2, panel, 0, 2.3, -7.6);
  for (const side of [-1, 1]) {
    box(0.2, 4.6, 24, panel, side * 9.4, 2.3, 2);
    for (let i = 0; i < 6; i++) {
      const z = -5.6 + i * 2.6;
      box(0.05, 3.5, 0.05, brass, side * 9.27, 2.1, z - 1.05);
      box(0.05, 3.5, 0.05, brass, side * 9.27, 2.1, z + 1.05);
      box(0.05, 0.05, 2.1, brass, side * 9.27, 3.85, z);
      shine(side * 9.1, 2.6, z, 1.7, 0.45);
      box(0.12, 0.34, 0.1, glow('#FFCB82', 2.2), side * 9.2, 2.6, z);
    }
  }
  // Sammetsdraperier på var sida om baren
  const velvet = std('#5A0F22', 0.85, 0, { side: T.DoubleSide });
  for (const side of [-1, 1]) {
    const g = new T.PlaneGeometry(3, 4.4, 90, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 17) * 0.09 + Math.sin(p.getX(i) * 7) * 0.05);
    g.computeVertexNormals();
    mesh(g, velvet, side * 7.75, 2.25, -7);
  }
}

// ---------- dörren till de privata rummen ----------
{
  const g = new T.Group();
  box(2.5, 3.3, 0.16, wood, 0, 1.65, 0, g);
  for (const s of [-1, 1]) {
    box(1.05, 2.8, 0.1, std('#0A0D16', 0.3, 0.2), s * 0.54, 1.42, 0.08, g);
    for (const [y, h] of [[0.72, 1.05], [2.05, 1.25]]) {
      for (const k of [-1, 1]) { box(0.02, h, 0.02, brass, s * 0.54 + k * 0.4, y, 0.14, g); box(0.82, 0.02, 0.02, brass, s * 0.54, y + k * h / 2, 0.14, g); }
    }
    mesh(new T.TorusGeometry(0.09, 0.014, 10, 28), brass, s * 0.13, 1.35, 0.17, g);
    box(0.09, 0.3, 0.09, glow('#FFCB82', 2.2), s * 1.42, 2.3, 0.1, g);
    shine(s * 1.42, 2.3, 0.25, 1.3, 0.6, g);
  }
  const sign = paint(512, 96, (c) => { c.textAlign = 'center'; c.font = '700 54px Sora, Georgia, serif'; c.letterSpacing = '18px'; c.shadowColor = '#FFB04A'; c.shadowBlur = 20; c.fillStyle = '#FFE3AE'; c.fillText('PRIVATE', 262, 66); });
  mesh(new T.PlaneGeometry(1.5, 0.28), new T.MeshBasicMaterial({ map: sign, transparent: true, depthWrite: false }), 0, 3.06, 0.1, g).castShadow = false;
  g.position.set(7.5, 0, -6.7);
  g.rotation.y = -0.45;
  salon.add(g);
}

// ---------- baren ----------
{
  box(11.4, 1.02, 0.72, wood, 0, 0.51, -5.2);
  box(11.8, 0.07, 0.98, marble, 0, 1.07, -5.18);
  box(11.8, 0.025, 1, brass, 0, 1.02, -5.18);
  const rod = new T.InstancedMesh(new T.CylinderGeometry(0.035, 0.035, 0.86, 10), wood, 108);
  const m = new T.Matrix4();
  for (let i = 0; i < 108; i++) rod.setMatrixAt(i, m.makeTranslation(-5.65 + i * 0.1055, 0.5, -4.83));
  salon.add(rod);
  const foot = mesh(new T.CylinderGeometry(0.028, 0.028, 11.4, 12), brass, 0, 0.2, -4.6);
  foot.rotation.z = Math.PI / 2;
  box(11.4, 0.02, 0.02, glow('#FFB65C', 3), 0, 0.985, -4.8);
  // Hyllorna lyser bakifrån
  const back = paint(1024, 512, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h);
    l.addColorStop(0, '#3A1B08'); l.addColorStop(0.5, '#C9782A'); l.addColorStop(1, '#5A2A0D');
    g.fillStyle = l; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const y = h * (0.3 + i * 0.32);
      const r = g.createLinearGradient(0, y - 90, 0, y);
      r.addColorStop(0, 'rgba(255,205,120,0)'); r.addColorStop(1, 'rgba(255,222,160,.75)');
      g.fillStyle = r; g.fillRect(0, y - 90, w, 90);
    }
  });
  for (let b = -1; b <= 1; b++) {
    mesh(new T.PlaneGeometry(3.3, 2.2), new T.MeshBasicMaterial({ map: back, color: '#C8B8A8' }), b * 3.6, 2.35, -7.42);
    for (let i = 0; i < 3; i++) box(3.3, 0.035, 0.32, brass, b * 3.6, 1.36 + i * 0.7, -7.25);
    for (const s of [-1, 1]) box(0.1, 2.5, 0.36, wood, b * 3.6 + s * 1.7, 2.4, -7.25);
    box(3.5, 0.12, 0.42, wood, b * 3.6, 3.56, -7.23);
  }
  const profile = [[0, 0], [0.045, 0], [0.05, 0.02], [0.05, 0.2], [0.043, 0.25], [0.017, 0.29], [0.016, 0.37], [0.021, 0.375], [0.021, 0.4], [0, 0.4]].map(([x, y]) => new T.Vector2(x, y));
  const bottle = new T.LatheGeometry(profile, 14);
  const glass = std('#ffffff', 0.08, 0.15, { transparent: true, opacity: 0.86, envMapIntensity: 1.6 });
  const all = new T.InstancedMesh(bottle, glass, 189);
  const tint = ['#7A3B0E', '#C5802B', '#1F4F33', '#E8D9B0', '#5B1720', '#24497A', '#D9A441', '#2A160B'];
  const q = new T.Quaternion();
  let n = 0;
  for (let b = -1; b <= 1; b++) for (let i = 0; i < 3; i++) for (let k = 0; k < 21; k++) {
    const s = 0.86 + Math.random() * 0.38;
    m.compose(V(b * 3.6 - 1.5 + k * 0.15, 1.378 + i * 0.7, -7.22 + (k % 2) * 0.06), q, V(0.9 + Math.random() * 0.45, s, 0.9 + Math.random() * 0.4));
    all.setMatrixAt(n, m);
    all.setColorAt(n++, new T.Color(tint[Math.floor(Math.random() * tint.length)]));
  }
  salon.add(all);
  // Skylten
  const sign = paint(1024, 200, (g) => {
    g.textAlign = 'center'; g.font = '700 108px Sora, Georgia, serif'; g.letterSpacing = '26px';
    g.shadowColor = '#FFB04A'; g.shadowBlur = 40; g.fillStyle = '#FFE3AE';
    g.fillText('BLACKJACK', 512, 135); g.fillText('BLACKJACK', 512, 135);
  });
  const s = mesh(new T.PlaneGeometry(3.7, 0.72), new T.MeshBasicMaterial({ map: sign, transparent: true, depthWrite: false }), 0, 4.02, -7.3);
  s.castShadow = false;
  shine(0, 4, -7.2, 4.4, 0.3);
  for (let i = 0; i < 5; i++) {
    const x = -4.4 + i * 2.2;
    mesh(new T.CylinderGeometry(0.006, 0.006, 1.7, 6), brass, x, 3.7, -5.1);
    mesh(new T.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), brass, x, 2.7, -5.1).material.side = T.DoubleSide;
    mesh(new T.SphereGeometry(0.075, 16, 12), glow('#FFD9A0', 4), x, 2.7, -5.1).castShadow = false;
    shine(x, 2.66, -5.1, 1.5, 0.75);
  }
  // Glas på disken och barstolar framför
  const tumbler = new T.CylinderGeometry(0.045, 0.038, 0.1, 16, 1, true);
  const drink = std('#C8792A', 0.1, 0, { emissive: '#6A3206', emissiveIntensity: 0.7 });
  for (const x of [-4.3, -2.2, -1.9, 0.9, 2.7, 4.6]) {
    mesh(tumbler, glass, x, 1.155, -4.95);
    mesh(new T.CylinderGeometry(0.039, 0.036, 0.045, 16), drink, x, 1.13, -4.95);
  }
  for (let i = 0; i < 7; i++) {
    const g = new T.Group();
    mesh(new T.CylinderGeometry(0.2, 0.18, 0.1, 24), std('#6B1A2C', 0.6), 0, 0.78, 0, g);
    mesh(new T.CylinderGeometry(0.025, 0.025, 0.74, 10), brass, 0, 0.37, 0, g);
    mesh(new T.CylinderGeometry(0.2, 0.22, 0.03, 24), brass, 0, 0.015, 0, g);
    g.position.set(-4.5 + i * 1.5, 0, -4.15);
    salon.add(g);
  }
}

// ---------- blackjackbord ----------
// Stol 1 är längst till höger, precis som korten delas
const RX = 1.7;
const RZ = 1.5;
const seatAngle = (i) => (22 + (i - 1) * 27.2) * Math.PI / 180;
// d: avstånd ut från bordskanten, side: i sidled åt vänster sett från spelaren
const seatAt = (i, d = 0.52, side = 0, y = 0) => {
  const a = seatAngle(i);
  return V(Math.cos(a) * (RX + d) - Math.sin(a) * side, y, -0.5 + Math.sin(a) * (RZ + d) + Math.cos(a) * side);
};
const BOX = { main: -0.27, side: 0.215, cards: -0.62 }; // rutornas plats framför varje stol
function outline(grow) {
  const s = new T.Shape();
  s.moveTo(-RX - grow, -0.5 - grow);
  s.lineTo(RX + grow, -0.5 - grow);
  for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI; s.lineTo(Math.cos(a) * (RX + grow), -0.5 + Math.sin(a) * (RZ + grow)); }
  s.closePath();
  return s;
}
function drawFelt(g, level) {
  const [hi, mid, lo] = FELT[level];
  const W = 2048; const H = 1024; const px = W / 3.5;
  const at = (x, z) => [(x + 1.75) * px, (z + 0.6) * px];
  const r = g.createRadialGradient(W / 2, H * 0.35, 30, W / 2, H * 0.4, W * 0.55);
  r.addColorStop(0, hi); r.addColorStop(0.5, mid); r.addColorStop(1, lo);
  g.fillStyle = r; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(0,0,0,.09)';
  for (let i = 0; i < 26000; i++) g.fillRect(Math.random() * W, Math.random() * H, 1.7, 1.7);
  g.strokeStyle = '#F2C14E'; g.fillStyle = '#FFDF8F'; g.lineWidth = 4;
  for (let i = 1; i <= 6; i++) {
    const ring = (side, radius, text, size) => {
      const p = seatAt(i, BOX.main, side);
      g.save();
      g.translate(...at(p.x, p.z));
      g.beginPath(); g.arc(0, 0, radius * px, 0, 7); g.fillStyle = 'rgba(0,0,0,.16)'; g.fill(); g.stroke();
      g.rotate(-(Math.PI / 2 - seatAngle(i)) * 0.6);
      g.fillStyle = text.length > 1 ? '#FFDF8F' : 'rgba(255,223,143,.42)'; g.font = `700 ${size}px Sora, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 0, 2);
      g.restore();
    };
    g.lineWidth = 5; ring(0, 0.115, String(i), 78);
    g.lineWidth = 3; ring(BOX.side, 0.07, 'PP', 34); ring(-BOX.side, 0.07, '21+3', 26);
  }
  g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  // Texten ryms mellan dealerns och spelarnas kort, så att den aldrig skyms
  g.font = '700 40px Sora, sans-serif'; g.fillStyle = '#FFDF8F';
  g.fillText('BLACKJACK PAYS 3 TO 2', ...at(0, 0.075));
  g.font = '600 24px Sora, sans-serif'; g.fillStyle = '#fff';
  g.fillText('DEALER DRAWS TO 16 AND STANDS ON 17', ...at(0, 0.125));
}
let feltCanvas;
const feltMap = paint(2048, 1024, (g) => { feltCanvas = g; drawFelt(g, 0); });
feltMap.wrapS = feltMap.wrapT = T.RepeatWrapping;
feltMap.repeat.set(1 / 3.5, -1 / 1.75);
feltMap.offset.set(0.5, 1 - 0.6 / 1.75);
const felt = std('#ffffff', 0.92, 0, { map: feltMap, envMapIntensity: 0.3 });

const velvetOf = (color) => std(color, 0.7, 0.02);
const backGeo = new T.CylinderGeometry(0.31, 0.27, 0.46, 28, 1, true, -Math.PI * 0.55, Math.PI * 1.1);
const capGeo = new T.TorusGeometry(0.31, 0.03, 10, 30, Math.PI * 1.1);
const cushGeo = new T.CylinderGeometry(0.27, 0.25, 0.13, 28);
function chair(color) {
  const g = new T.Group();
  const cloth = velvetOf(color);
  cloth.side = T.DoubleSide;
  mesh(cushGeo, cloth, 0, 0.62, 0, g);
  mesh(backGeo, cloth, 0, 0.86, 0, g);
  const cap = mesh(capGeo, cloth, 0, 1.09, 0, g);
  cap.rotation.set(Math.PI / 2, 0, -Math.PI * 0.05);
  mesh(new T.TorusGeometry(0.272, 0.011, 8, 36), brass, 0, 0.555, 0, g).rotation.x = Math.PI / 2;
  mesh(new T.CylinderGeometry(0.03, 0.03, 0.54, 12), brass, 0, 0.28, 0, g);
  mesh(new T.CylinderGeometry(0.2, 0.24, 0.035, 28), brass, 0, 0.018, 0, g);
  g.userData.cloth = cloth;
  return g;
}
const CHIP = ['#1D4ED8', '#B91C1C', '#15803D', '#17171C', '#6D28D9'];
const chipGeo = new T.CylinderGeometry(0.042, 0.042, 0.011, 24);
const chipMats = CHIP.map((c) => {
  const side = std('#ffffff', 0.5, 0, { map: paint(128, 8, (g) => { g.fillStyle = c; g.fillRect(0, 0, 128, 8); g.fillStyle = '#FBF6E9'; for (let i = 0; i < 6; i++) g.fillRect(i * 21.3, 0, 8, 8); }) });
  const top = std('#ffffff', 0.5, 0, { map: paint(128, 128, (g) => {
    g.fillStyle = c; g.fillRect(0, 0, 128, 128); g.translate(64, 64); g.fillStyle = '#FBF6E9';
    for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.fillRect(44, -11, 24, 22); }
    g.strokeStyle = '#F7DE9C'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 36, 0, 7); g.stroke();
  }) });
  return [side, top, top];
});
function chips(parent, x, z, kind, count) {
  for (let i = 0; i < count; i++) {
    const c = mesh(chipGeo, chipMats[kind], x + (Math.random() - 0.5) * 0.006, 0.958 + i * 0.0115, z + (Math.random() - 0.5) * 0.006, parent);
    c.rotation.y = Math.random() * 6;
  }
}
const cardFace = (rank, suit) => paint(128, 180, (g) => {
  g.fillStyle = '#FDFBF5'; g.fillRect(0, 0, 128, 180);
  g.fillStyle = '♥♦'.includes(suit) ? '#B4152F' : '#10182C'; g.textAlign = 'center';
  g.font = '800 46px Sora, sans-serif'; g.fillText(rank, 28, 46); g.font = '34px serif'; g.fillText(suit, 28, 80); g.font = '88px serif'; g.fillText(suit, 82, 158);
});
function card(parent, rank, suit, x, z, turn, y = 0.957) {
  const c = mesh(new T.PlaneGeometry(0.12, 0.168), std('#ffffff', 0.5, 0, { map: cardFace(rank, suit) }), x, y, z, parent);
  c.rotation.set(-Math.PI / 2, 0, turn);
}
const EXTRUDE = { depth: 0.09, bevelEnabled: false, curveSegments: 40 };
const bedGeo = new T.ExtrudeGeometry(outline(0.1), { ...EXTRUDE, depth: 0.12 });
const topGeo = new T.ShapeGeometry(outline(-0.01));
const ring = (grow) => new T.CatmullRomCurve3(outline(grow).getSpacedPoints(110).slice(0, -1).map((p) => V(p.x, 0, p.y)), true);
const railGeo = new T.TubeGeometry(ring(0.055), 160, 0.07, 14, true);
const trimGeo = new T.TubeGeometry(ring(-0.018), 160, 0.012, 8, true);

function table(colors, detail) {
  const g = new T.Group();
  const bed = mesh(bedGeo, wood, 0, 0.945, 0, g);
  bed.rotation.x = Math.PI / 2;
  const top = mesh(topGeo, felt, 0, 0.95, 0, g);
  top.rotation.x = Math.PI / 2;
  top.material.side = T.DoubleSide;
  mesh(railGeo, leather, 0, 0.965, 0, g);
  mesh(trimGeo, brass, 0, 0.962, 0, g);
  mesh(new T.CylinderGeometry(0.34, 0.46, 0.8, 32), wood, 0, 0.42, 0.05, g);
  mesh(new T.CylinderGeometry(0.6, 0.66, 0.06, 40), brass, 0, 0.03, 0.05, g);
  const chairs = [];
  const decor = new T.Group(); // korten och markerna som bara är pynt i lobbyn
  for (let i = 1; i <= 6; i++) {
    const c = chair(colors);
    c.position.copy(seatAt(i));
    // Ryggstödet ska vara vänt bort från bordet
    c.rotation.y = Math.atan2(c.position.x, c.position.z + 0.3);
    g.add(c);
    chairs.push(c);
  }
  if (detail) {
    box(0.86, 0.035, 0.16, dark, 0, 0.96, -0.4, g);
    for (let i = 0; i < 9; i++) for (const row of [-0.035, 0.035]) chips(g, -0.36 + i * 0.09, -0.4 + row, i % 5, 4 + (i * 3) % 5);
    const shoe = box(0.2, 0.13, 0.3, std('#15151B', 0.25, 0.3), 1.36, 1.01, -0.4, g);
    shoe.rotation.y = -0.5;
    box(0.2, 0.05, 0.26, std('#15151B', 0.25, 0.3), -1.36, 0.97, -0.4, g); // lådan för spelade kort
    g.add(decor);
    card(decor, 'A', '♠', -0.09, -0.16, 0.05); card(decor, 'K', '♥', 0.06, -0.15, -0.06, 0.959);
    card(decor, 'Q', '♠', -0.04, 0.42, 0.1); card(decor, 'J', '♦', 0.03, 0.44, -0.05, 0.959);
    [[3, 0, 6], [3, 3, 4], [4, 1, 7], [2, 2, 5], [5, 3, 3], [1, 4, 4]].forEach(([i, k, n]) => {
      const p = seatAt(i, BOX.main);
      chips(decor, p.x + (k - 1.5) * 0.03, p.z, k, n);
    });
  }
  return { g, chairs, decor };
}
const main = table('#8A4B22', true);
scene.add(main.g);
for (const [x, z, turn, color] of [[-5.9, -1.3, 0.5, '#1E3A72'], [5.9, -1.5, -0.5, '#0F5B43'], [-5.9, 4.2, 0.9, '#7A1530'], [5.7, 4, -0.9, '#1E3A72']]) {
  const t = table(color, false).g;
  t.position.set(x, 0, z);
  t.rotation.y = turn;
  salon.add(t);
  mesh(new T.CylinderGeometry(0.005, 0.005, 1.9, 6), brass, x, 3.65, z);
  mesh(new T.ConeGeometry(0.34, 0.26, 28, 1, true), brass, x, 2.75, z);
  mesh(new T.SphereGeometry(0.07, 14, 10), glow('#FFD9A0', 4), x, 2.66, z).castShadow = false;
  shine(x, 2.6, z, 1.6, 0.6);
  const pool = mesh(new T.CircleGeometry(1.7, 32), new T.MeshBasicMaterial({ map: halo, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false }), x, 0.985, z);
  pool.rotation.x = -Math.PI / 2;
  pool.castShadow = false;
}
// Ljuskronan. Den släcks ur bilden i lobbyn, där kameran tittar ner uppifrån.
let chandelier;
{
  const c = new T.Group();
  for (const [r, y] of [[0.75, 0], [0.45, 0.32]]) {
    mesh(new T.TorusGeometry(r, 0.018, 10, 64), brass, 0, y, 0, c).rotation.x = Math.PI / 2;
    const n = r > 0.5 ? 16 : 10;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      mesh(new T.SphereGeometry(0.032, 10, 8), glow('#FFE0AC', 4.5), Math.cos(a) * r, y + 0.06, Math.sin(a) * r, c).castShadow = false;
      const drop = mesh(new T.OctahedronGeometry(0.035), std('#ffffff', 0.02, 0.2, { transparent: true, opacity: 0.75 }), Math.cos(a) * r, y - 0.08, Math.sin(a) * r, c);
      drop.scale.y = 1.8;
      drop.castShadow = false;
    }
  }
  mesh(new T.CylinderGeometry(0.012, 0.012, 1.2, 8), brass, 0, 0.7, 0, c);
  c.position.set(0, 3.95, -1.5);
  salon.add(c);
  chandelier = c;
  shine(0, 4.05, -1.5, 3.4, 0.5);
}

// ---------- ljus ----------
const sky = new T.HemisphereLight('#5872B0', '#1A0E08', 0.55);
const lamps = [];
scene.add(sky);
const key = new T.SpotLight('#FFE1B4', 95, 12, 0.62, 0.75, 1.8);
key.position.set(0.3, 4.4, -0.4);
key.target.position.set(0, 0.8, 0.35);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.02;
key.shadow.radius = 4;
scene.add(key, key.target);
for (const [color, power, x, y, z, far] of [['#FFB160', 26, -2.8, 2.5, -5.6, 9], ['#FFB160', 26, 2.8, 2.5, -5.6, 9], ['#FFC98A', 16, -5.8, 2.5, 1.6, 8], ['#FFC98A', 16, 5.8, 2.5, 1.4, 8], ['#4F7DFF', 14, 0, 3, 7.5, 12]]) {
  const l = new T.PointLight(color, power, far, 1.9);
  l.position.set(x, y, z);
  scene.add(l);
  lamps.push(l);
}
// Damm som svävar i ljuset
const dust = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ map: halo, size: 0.035, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false }));
{
  const a = new Float32Array(260 * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = (Math.random() - 0.5) * 12; a[i + 1] = 0.6 + Math.random() * 3; a[i + 2] = -5 + Math.random() * 12; }
  dust.geometry.setAttribute('position', new T.BufferAttribute(a, 3));
  scene.add(dust);
}

// ---------- kameran ----------
const HOME = { pos: V(-1.5, 1.7, 7.6), look: V(0.1, 1.45, -4) };
const aim = V(0, 0.75, 0.42);
// På smala skärmar tittar vi mer rakt uppifrån, då får namnen vid stolarna plats
const lobbyDir = () => ((area?.width || canvas.clientWidth) < 600 ? V(0, 0.95, 0.24) : V(0, 0.83, 0.56)).normalize();
let view = 'home';
let area = null; // den del av skärmen som inte täcks av paneler
let flight = null;
let running = false;
let frameId = 0;
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
const now = { pos: HOME.pos.clone(), look: HOME.look.clone() };

function lobbyPos() {
  const h = canvas.clientHeight || 1;
  const a = area || { width: canvas.clientWidth, height: h };
  const unit = Math.tan(camera.fov * Math.PI / 360) * 2 / h; // meter per bildpunkt på en meters håll
  const need = Math.max(6 / (a.width * unit), 4.1 / (a.height * unit));
  return aim.clone().addScaledVector(lobbyDir(), need);
}
function layout() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, w < 700 ? 1.6 : 1.5) * quality);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const a = area || { left: 0, top: 0, width: w, height: h };
  camera.setViewOffset(w, h, w / 2 - (a.left + a.width / 2), h / 2 - (a.top + a.height / 2), w, h);
  camera.updateProjectionMatrix();
}
const hooks = { camera: null, tick: null, room: null, roomTick: null }; // fylls i av play.js och rooms.js
// Ljuset i rummet just nu. rooms.js byter ut det, play.js utgår från det i finalen
const mood = { sky: sky.intensity, key: key.intensity, lamps: lamps.map((l) => l.intensity), pitch: 0.58, no: 0 };
let level = 0;
let room = 0; // rummet som syns: 0 = baren, annars nivån
const PRIVATE = 2; // från och med den här nivån spelar man i ett eget rum
const roomFor = () => (view !== 'home' && level >= PRIVATE && hooks.room ? level : 0);
function enter(n) {
  if (n === room) return;
  room = n;
  salon.visible = !n;
  hooks.room?.show(n);
  renderer.shadowMap.needsUpdate = true;
}
// En kort svart ridå mellan rummen
let veil = null;
function curtain(ms, change) {
  if (calm.matches || document.hidden || !running) { change(); return; }
  if (veil) veil.change();
  veil = { start: performance.now(), ms, change: () => { if (!veil?.done) { if (veil) veil.done = true; change(); } } };
}
const smooth = (k) => k * k * k * (k * (6 * k - 15) + 10);
let roll = 0;
let shade = 0;
let landed = null;
function land() { const f = landed; landed = null; f?.(); }
const curve = (list) => new T.CatmullRomCurve3(list, false, 'centripetal');
// Ankomsten till ett privat rum: varje rum har sin egen kamerabana
function arrive(fade = true) {
  enter(level);
  const a = hooks.room.arrival(level);
  flight = { start: performance.now(), ms: a.ms, done: land, fade, step: a.step, path: curve([...a.path, lobbyPos()]), looks: curve([...a.looks, aim.clone(), aim.clone()]) };
}
function place(t) {
  roll = 0;
  chandelier.visible = view === 'home' && !(flight && !flight.gate && t - flight.start > flight.ms * 0.55);
  let dark = 0;
  if (veil) {
    const k = (t - veil.start) / veil.ms;
    dark = Math.max(0, 1 - Math.abs(k - 0.5) * 2.6);
    if (k >= 0.5) veil.change();
    if (k >= 1) veil = null;
  }
  if (flight) {
    // Bildens tidsstämpel kan vara lite äldre än starten, därför aldrig under 0
    const k = Math.max(0, Math.min(1, (t - flight.start) / flight.ms));
    const e = flight.gate ? k * k * (1.6 - 0.6 * k) : smooth(k);
    flight.path.getPoint(e, now.pos);
    flight.looks.getPoint(e, now.look);
    flight.step?.(k);
    if (flight.gate) dark = Math.max(0, (k - 0.78) / 0.2);
    else if (flight.fade) dark = Math.max(0, 1 - k * 9);
    if (k === 1) {
      const { done } = flight;
      flight = null;
      if (done !== land) { done(); dark = 1; } else { view = 'lobby'; land(); if (room !== roomFor()) curtain(900, () => enter(roomFor())); }
    }
  } else if (view === 'play' && hooks.camera) {
    roll = hooks.camera(now, t, area) || 0;
  } else if (view === 'lobby') {
    now.pos.copy(lobbyPos());
    now.look.copy(aim);
  } else {
    pointer.sx += (pointer.x - pointer.sx) * 0.04;
    pointer.sy += (pointer.y - pointer.sy) * 0.04;
    const s = calm.matches ? 0 : t / 1000;
    now.pos.copy(HOME.pos).add(V(Math.sin(s * 0.13) * 0.55 + pointer.sx * 0.35, Math.sin(s * 0.19) * 0.08 - pointer.sy * 0.12, Math.cos(s * 0.1) * 0.35));
    now.look.copy(HOME.look);
  }
  if (dark !== shade) { shade = dark; canvas.style.opacity = dark ? Math.max(0, 1 - dark).toFixed(3) : ''; }
  camera.position.copy(now.pos);
  camera.lookAt(now.look);
  if (roll) camera.rotateZ(roll);
  camera.updateMatrixWorld();
}
function render(t = performance.now()) {
  place(t);
  if (view === 'play') hooks.tick?.(t);
  hooks.roomTick?.(t);
  dust.rotation.y = t / 90000;
  dust.position.y = Math.sin(t / 5000) * 0.1;
  renderer.render(scene, camera);
  if (view === 'play') hooks.after?.(t);
}
// Orkar inte telefonen sänks upplösningen i två steg, så att rörelsen håller sig mjuk
let quality = 1;
let slow = 0;
let last = 0;
function loop(t) {
  frameId = 0;
  if (!running || document.hidden) return;
  const gap = t - last;
  last = t;
  if (gap > 30 && gap < 250) slow++;
  else slow = Math.max(0, slow - 1);
  if (slow > 40 && quality > 0.5) { quality -= 0.25; slow = 0; layout(); }
  render(t);
  frameId = requestAnimationFrame(loop);
}
const wake = () => { if (running && !frameId && !document.hidden) frameId = requestAnimationFrame(loop); };
document.addEventListener('visibilitychange', wake);
addEventListener('resize', () => { layout(); if (running) render(); });
if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { pointer.x = e.clientX / innerWidth - 0.5; pointer.y = e.clientY / innerHeight - 0.5; }, { passive: true });

window.Lounge = {
  start() { running = true; wake(); },
  stop() { running = false; },
  // rect: ytan där bordet ska synas, i bildpunkter räknat från scenens hörn
  frame(rect) { area = rect; layout(); if (running) render(); },
  home() { view = 'home'; flight = null; landed = null; main.decor.visible = true; enter(0); },
  play() { const cut = view !== 'play'; view = 'play'; flight = null; land(); main.decor.visible = false; if (cut) enter(roomFor()); },
  lobby() { view = 'lobby'; flight = null; land(); main.decor.visible = true; enter(roomFor()); if (running) render(); },
  get flying() { return !!flight; },
  // Från dörren, längs baren och runt till bordet
  fly() {
    return new Promise((done) => {
      const end = lobbyPos();
      if (calm.matches || document.hidden) { this.lobby(); done(); return; }
      landed = done;
      if (level >= PRIVATE && hooks.room) {
        flight = {
          start: performance.now(), ms: 2300, gate: true, done: () => { view = 'lobby'; arrive(); },
          path: curve([now.pos.clone(), V(1.2, 1.65, 4.4), V(4.1, 1.7, 0.6), V(6.6, 1.6, -4.6)]),
          looks: curve([now.look.clone(), V(4.6, 1.5, -6), V(7.2, 1.5, -6.6), V(7.5, 1.5, -6.7)]),
        };
        return;
      }
      flight = {
        start: performance.now(), ms: 4600, done: land,
        path: new T.CatmullRomCurve3([now.pos.clone(), V(-2.9, 1.5, 3.4), V(-3.5, 1.45, 0), V(-1.6, 1.5, -3), V(2.3, 1.75, -2.7), V(3.7, 2.7, 0.6), end], false, 'centripetal'),
        looks: new T.CatmullRomCurve3([now.look.clone(), V(-0.4, 1.4, -5), V(0.6, 1.5, -6.6), V(3.4, 1.7, -6.8), V(1.6, 1.1, -1.5), aim.clone(), aim.clone()], false, 'centripetal'),
      };
    });
  },
  skip() { if (flight?.gate) { view = 'lobby'; arrive(false); } if (flight) flight.start = -1e9; },
  level(n) {
    level = n;
    drawFelt(feltCanvas, n);
    feltMap.needsUpdate = true;
    if (view === 'home' || flight || roomFor() === room) return;
    if (view === 'lobby' && roomFor() && running && !calm.matches && !document.hidden) curtain(700, () => { if (view === 'lobby' && !flight) { if (roomFor()) arrive(); else enter(0); } });
    else curtain(1400, () => enter(roomFor()));
  },
  // En färg per stol, eller null för en ledig
  chairs(colors) { colors.forEach((c, i) => main.chairs[i].userData.cloth.color.set(c || '#4A3A33')); },
  // Var stol i (1–6) hamnar på skärmen
  spot(i) {
    const keep = [camera.position.clone(), camera.quaternion.clone()];
    camera.position.copy(lobbyPos());
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    const p = seatAt(i, 0.56).setY(0.95).project(camera);
    camera.position.copy(keep[0]);
    camera.quaternion.copy(keep[1]);
    camera.updateMatrixWorld();
    return { x: (p.x + 1) / 2 * canvas.clientWidth, y: (1 - p.y) / 2 * canvas.clientHeight };
  },
};
// Texterna på filten och skylten ritas om när typsnittet har laddats
document.fonts?.load('700 40px Sora').then(() => { drawFelt(feltCanvas, Number(document.documentElement.dataset.level) || 0); feltMap.needsUpdate = true; }).catch(() => {});
renderer.shadowMap.needsUpdate = true;
layout();
window.dispatchEvent(new Event('lounge'));

export { pointer, salon, mood, box, shine, glow, wood, marble, leather, dark, V, scene, camera, renderer, paint, std, mesh, seatAt, seatAngle, BOX, chipGeo, chipMats, main, brass, halo, key, sky, lamps, hooks, calm, canvas };
