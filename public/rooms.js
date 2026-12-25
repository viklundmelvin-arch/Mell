// De privata rummen för de höga insatserna: ett bibliotek (High roller), en takvåning (VIP) och ett guldvalv (Legend).
// Bordet är detsamma som i baren. Här byts allt runt omkring, ljuset och turen in. Varje rum byggs först när det behövs.
import * as T from 'three';
import { V, scene, camera, paint, std, mesh, box, shine, glow, wood, marble, leather, dark, brass, halo, key, sky, lamps, hooks, mood, calm } from './scene.js';

const gold = std('#E8B54A', 0.2, 1, { envMapIntensity: 1.7 });
const steel = std('#7C8593', 0.3, 1, { envMapIntensity: 1.3 });
const flat = (map, more = {}) => new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...more });
// Väggarna syns bara inifrån, så att kameran kan stå utanför rummet och titta in
function wall(w, h, mat, x, y, z, turn, g) {
  const m = mesh(new T.PlaneGeometry(w, h), mat, x, y, z, g);
  m.rotation.y = turn;
  m.castShadow = false;
  return m;
}
function floor(w, d, mat, g, y = 0, x = 0, z = 0) {
  const m = mesh(new T.PlaneGeometry(w, d), mat, x, y, z, g);
  m.rotation.x = -Math.PI / 2;
  m.castShadow = false;
  return m;
}
function roof(w, d, mat, g, y, z = 0) {
  const m = floor(w, d, mat, g, y, 0, z);
  m.rotation.x = Math.PI / 2;
  return m;
}
const tiles = (mat, x, y) => { const m = mat.clone(); m.map = mat.map.clone(); m.map.repeat.set(x, y); return m; };
function armchair(g, x, z, turn, color) {
  const c = new T.Group();
  const cloth = std(color, 0.42, 0.05);
  box(0.62, 0.2, 0.62, cloth, 0, 0.36, 0.02, c);
  const back = box(0.78, 0.72, 0.16, cloth, 0, 0.72, -0.32, c);
  back.rotation.x = -0.14;
  for (const s of [-1, 1]) {
    box(0.14, 0.42, 0.7, cloth, s * 0.38, 0.42, 0, c);
    const arm = mesh(new T.CylinderGeometry(0.085, 0.085, 0.7, 16), cloth, s * 0.38, 0.64, 0, c);
    arm.rotation.x = Math.PI / 2;
    for (const k of [-1, 1]) mesh(new T.CylinderGeometry(0.025, 0.018, 0.22, 10), brass, s * 0.36, 0.11, k * 0.28, c);
  }
  c.position.set(x, 0, z);
  c.rotation.y = turn;
  g.add(c);
}
function sideTable(g, x, z) {
  mesh(new T.CylinderGeometry(0.22, 0.22, 0.03, 28), marble, x, 0.55, z, g);
  mesh(new T.CylinderGeometry(0.018, 0.018, 0.54, 10), brass, x, 0.27, z, g);
  mesh(new T.CylinderGeometry(0.14, 0.16, 0.025, 24), brass, x, 0.012, z, g);
}

// ---------- High roller: biblioteket ----------
function library() {
  const g = new T.Group();
  const tick = [];
  const parquet = std('#ffffff', 0.4, 0.05, { map: paint(512, 512, (c) => {
    c.fillStyle = '#2A140B'; c.fillRect(0, 0, 512, 512);
    for (let y = -1; y < 9; y++) for (let x = -1; x < 9; x++) {
      c.save(); c.translate(x * 64 + (y % 2) * 32, y * 64); c.rotate((x + y) % 2 ? Math.PI / 4 : -Math.PI / 4);
      c.fillStyle = `hsl(20,${42 + Math.random() * 14}%,${13 + Math.random() * 8}%)`; c.fillRect(-14, -46, 27, 91);
      c.restore();
    }
  }, [6, 6]) });
  floor(12, 13, parquet, g, 0, 0, 2.4);
  // Äkta matta under bordet
  floor(7, 5.4, std('#ffffff', 0.95, 0, { map: paint(1024, 790, (c, w, h) => {
    c.fillStyle = '#4A0E1A'; c.fillRect(0, 0, w, h);
    [['#D2A04A', 14, 6], ['#0F1E3D', 46, 44], ['#D2A04A', 78, 4], ['#D2A04A', 100, 2]].forEach(([color, inset, width]) => { c.strokeStyle = color; c.lineWidth = width; c.strokeRect(inset, inset, w - inset * 2, h - inset * 2); });
    c.strokeStyle = 'rgba(226,180,96,.55)'; c.lineWidth = 3;
    for (let x = 0; x < 13; x++) for (let y = 0; y < 9; y++) { c.save(); c.translate(130 + x * 64, 130 + y * 66); c.rotate(Math.PI / 4); c.strokeRect(-14, -14, 28, 28); c.strokeRect(-6, -6, 12, 12); c.restore(); }
    c.fillStyle = 'rgba(210,160,74,.8)'; for (let x = 0; x < 30; x++) for (const y of [46, h - 46]) { c.beginPath(); c.arc(40 + x * 32.5, y, 7, 0, 7); c.fill(); }
  }) }), g, 0.012, 0, 0.35);
  const panel = std('#4A2A18', 0.45, 0.05, { map: wood.map });
  const paper = std('#12261F', 0.75);
  wall(12, 4.6, paper, 0, 2.3, -3.9, 0, g);
  for (const s of [-1, 1]) wall(13, 4.6, paper, s * 5.6, 2.3, 2.4, -s * Math.PI / 2, g);
  wall(12, 4.6, panel, 0, 2.3, 8.6, Math.PI, g);
  roof(12, 13, std('#1B0F09', 0.7), g, 4.6, 2.4);
  for (let i = -2; i <= 2; i++) { box(11.2, 0.16, 0.18, panel, 0, 4.5, i * 2.2 + 1, g); box(0.18, 0.16, 12.4, panel, i * 2.2, 4.5, 2.4, g); }
  // Bokhyllor: baksidan mellan eldstäderna, ytterst och längs sidorna
  const books = [];
  const tints = ['#5B1720', '#173A2B', '#1B2C55', '#6B4420', '#2B1A12', '#7A5A22', '#3A2A4A', '#8A6A3A'];
  function shelf(x, z, width, turn) {
    const s = new T.Group();
    s.position.set(x, 0, z); s.rotation.y = turn;
    box(width, 0.72, 0.36, panel, 0, 0.36, 0, s);
    for (const k of [-1, 1]) box(0.07, 3.9, 0.36, panel, k * width / 2, 1.95, 0, s);
    box(width + 0.16, 0.14, 0.44, panel, 0, 3.93, 0, s);
    box(width, 3.2, 0.04, dark, 0, 2.32, -0.15, s);
    for (let i = 0; i < 6; i++) {
      const y = 0.74 + i * 0.53;
      box(width, 0.035, 0.34, panel, 0, y, 0, s);
      box(width - 0.08, 0.012, 0.012, glow('#FFB65C', 1.6), 0, y + 0.49, 0.15, s).castShadow = false;
      if (i === 5) continue;
      let at = -width / 2 + 0.06;
      while (at < width / 2 - 0.1) {
        const w = 0.03 + Math.random() * 0.035; const h = 0.28 + Math.random() * 0.14;
        if (Math.random() < 0.94) books.push([V(at + w / 2, y + 0.02 + h / 2, 0.04).applyAxisAngle(V(0, 1, 0), turn).add(V(x, 0, z)), turn, w * 0.94, h, 0.2]);
        at += w;
      }
    }
    g.add(s);
  }
  shelf(0, -3.7, 2.7, 0); shelf(-4.45, -3.7, 2, 0); shelf(4.45, -3.7, 2, 0);
  for (const s of [-1, 1]) { shelf(s * 5.4, -1.9, 3, -s * Math.PI / 2); shelf(s * 5.4, 1.4, 3, -s * Math.PI / 2); shelf(s * 5.4, 4.7, 3, -s * Math.PI / 2); }
  const all = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), std('#ffffff', 0.6), books.length);
  const m = new T.Matrix4(); const q = new T.Quaternion();
  books.forEach(([p, turn, w, h, d], i) => { all.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(V(0, 1, 0), turn), V(w, h, d))); all.setColorAt(i, new T.Color(tints[Math.floor(Math.random() * tints.length)])); });
  g.add(all);
  // Två öppna spisar som brinner
  const flame = paint(128, 192, (c) => {
    const l = c.createRadialGradient(64, 150, 4, 64, 120, 90);
    l.addColorStop(0, 'rgba(255,246,200,1)'); l.addColorStop(0.3, 'rgba(255,180,70,.85)'); l.addColorStop(0.7, 'rgba(230,70,15,.35)'); l.addColorStop(1, 'rgba(120,20,0,0)');
    c.fillStyle = l; c.beginPath(); c.moveTo(64, 0); c.bezierCurveTo(90, 60, 124, 100, 104, 158); c.bezierCurveTo(90, 196, 38, 196, 24, 158); c.bezierCurveTo(6, 104, 50, 70, 64, 0); c.fill();
  });
  const painting = (s) => paint(384, 432, (c, w, h) => {
    const l = c.createLinearGradient(0, 0, 0, h);
    (s < 0 ? ['#1D2B4E', '#A5533A', '#F0B45C', '#2B3A55'] : ['#26443F', '#7C8A5A', '#E8C878', '#3A2F22']).forEach((color, i) => l.addColorStop([0, 0.36, 0.56, 1][i], color));
    c.fillStyle = l; c.fillRect(0, 0, w, h);
    c.fillStyle = '#FFE9B8'; c.beginPath(); c.arc(w * (0.5 - s * 0.16), h * 0.5, 20, 0, 7); c.fill();
    [['rgba(52,38,62,.85)', 0.52, 46], ['rgba(24,22,38,.95)', 0.6, 60]].forEach(([color, y, a], n) => { c.fillStyle = color; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 8) c.lineTo(x, h * y - Math.abs(Math.sin(x / (46 + n * 20) + s + n * 2)) * a); c.lineTo(w, h); c.fill(); });
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,214,150' : '20,14,24'},${Math.random() * 0.12})`; c.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 26, 2 + Math.random() * 3); }
    c.fillStyle = 'rgba(255,205,120,.35)'; for (let i = 0; i < 26; i++) c.fillRect(w * (0.5 - s * 0.16) - 40 + Math.random() * 70, h * (0.66 + Math.random() * 0.3), 10 + Math.random() * 30, 3);
  });
  const pictures = { '-1': painting(-1), 1: painting(1) };
  const canvasOf = (s) => pictures[s];
  for (const s of [-1, 1]) {
    const x = s * 2.4;
    box(1.9, 1.35, 0.34, marble, x, 0.675, -3.75, g);
    box(1.15, 0.92, 0.02, new T.MeshBasicMaterial({ color: '#0A0402' }), x, 0.5, -3.57, g);
    box(2.1, 0.1, 0.52, marble, x, 1.4, -3.68, g);
    box(1.24, 0.03, 0.03, gold, x, 0.98, -3.56, g);
    for (const k of [-1, 1]) box(0.03, 0.98, 0.03, gold, x + k * 0.61, 0.49, -3.56, g);
    for (let i = 0; i < 3; i++) { const log = mesh(new T.CylinderGeometry(0.055, 0.06, 0.72, 10), std('#1B0D06', 0.95, 0, { emissive: '#FF4A10', emissiveIntensity: 0.35 }), x, 0.12 + (i === 2 ? 0.1 : 0), -3.42 + (i % 2) * 0.12, g); log.rotation.set(0, i * 0.35 - 0.3, Math.PI / 2); }
    const fire = [];
    for (let i = 0; i < 6; i++) {
      const f = new T.Sprite(new T.SpriteMaterial({ map: flame, transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: '#FFC890' }));
      f.center.set(0.5, 0.1);
      f.position.set(x - 0.32 + i * 0.128, 0.12, -3.38 + (i % 2) * 0.04);
      g.add(f); fire.push(f);
    }
    const heat = shine(x, 0.45, -3.2, 2.6, 0.55, g);
    tick.push((t) => {
      fire.forEach((f, i) => { const k = calm.matches ? 0.6 : 0.5 + 0.28 * Math.sin(t / 130 + i * 2.1) + 0.2 * Math.sin(t / 71 + i * 4.7); f.scale.set(0.24 + k * 0.08, 0.4 + k * 0.38, 1); });
      heat.material.opacity = 0.5 + (calm.matches ? 0 : Math.sin(t / 90) * 0.05 + Math.sin(t / 37) * 0.04);
    });
    // Förgylld spegel, kandelabrar och fåtöljer framför elden
    box(1.35, 1.5, 0.05, gold, x, 2.45, -3.86, g);
    // Oljemålning: hav och berg i skymning
    box(1.18, 1.33, 0.05, std('#ffffff', 0.45, 0, { emissive: '#ffffff', emissiveIntensity: 0.35, emissiveMap: canvasOf(s), map: canvasOf(s) }), x, 2.45, -3.84, g);
    box(0.5, 0.03, 0.06, glow('#FFD9A0', 3), x, 3.26, -3.78, g).castShadow = false;
    for (const k of [-0.75, 0.75]) { mesh(new T.CylinderGeometry(0.02, 0.05, 0.3, 12), gold, x + k, 1.6, -3.62, g); mesh(new T.CylinderGeometry(0.016, 0.016, 0.16, 8), std('#FBF1DC', 0.6), x + k, 1.83, -3.62, g); shine(x + k, 1.95, -3.6, 0.5, 0.9, g); }
    armchair(g, s * 3.75, -2.15, -s * 0.75, '#5A1D12'); sideTable(g, s * 3.15, -2.6);
    const glassy = std('#C8792A', 0.1, 0, { emissive: '#6A3206', emissiveIntensity: 0.8 });
    mesh(new T.CylinderGeometry(0.04, 0.035, 0.08, 16), glassy, s * 3.12, 0.61, -2.56, g);
  }
  // Jordglob
  const globe = mesh(new T.SphereGeometry(0.33, 32, 20), std('#ffffff', 0.5, 0.1, { map: paint(256, 128, (c) => { c.fillStyle = '#7A5A2C'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#C9A25A'; for (let i = 0; i < 26; i++) { c.beginPath(); c.ellipse(Math.random() * 256, 20 + Math.random() * 88, 8 + Math.random() * 26, 5 + Math.random() * 14, Math.random() * 3, 0, 7); c.fill(); } }) }), 4.35, 0.95, -0.35, g);
  mesh(new T.TorusGeometry(0.38, 0.018, 10, 44), brass, 4.35, 0.95, -0.35, g);
  mesh(new T.CylinderGeometry(0.03, 0.2, 0.58, 14), wood, 4.35, 0.29, -0.35, g);
  tick.push((t) => { if (!calm.matches) globe.rotation.y = t / 9000; });
  return {
    g, tick,
    light: { sky: ['#6A5A50', '#1A0B05', 0.5], key: ['#FFDCA8', 92], lamps: [['#FF8A34', 20, -2.4, 0.9, -2.9, 8], ['#FF8A34', 20, 2.4, 0.9, -2.9, 8], ['#FFC27A', 13, -4.3, 2.6, 1.4, 8], ['#FFC27A', 13, 4.3, 2.6, 1.4, 8], ['#FFB070', 7, 0, 3.2, -2.9, 6]] },
    flicker: [0, 1],
    arrival: () => ({ ms: 5600, path: [V(-4.2, 1.25, 6.8), V(-3.9, 1.3, 2.4), V(-3.3, 1.25, 0.1), V(-1.9, 2.1, 0.7), V(1.4, 2.9, 1.6), V(1.6, 3.9, 3.8)], looks: [V(-2.4, 1, -3.9), V(-2.4, 0.9, -3.9), V(-2.2, 1, -3.9), V(1.2, 1.2, -3.9), V(1.4, 1.1, -2), V(0.2, 0.95, -0.4)] }),
  };
}

// ---------- VIP: takvåningen ----------
function penthouse() {
  const g = new T.Group();
  const tick = [];
  const stone = std('#ffffff', 0.12, 0.1, { map: paint(1024, 1024, (c, w, h) => {
    c.fillStyle = '#C9CCD6'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      c.strokeStyle = `rgba(${i % 3 ? '90,98,118' : '196,150,72'},${0.06 + Math.random() * 0.16})`; c.lineWidth = 0.8 + Math.random() * 3;
      let x = Math.random() * w; let y = Math.random() * h; c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (Math.random() - 0.3) * 160; y += (Math.random() - 0.5) * 160; c.lineTo(x, y); }
      c.stroke();
    }
    c.strokeStyle = 'rgba(190,146,70,.9)'; c.lineWidth = 4; c.strokeRect(0, 0, w, h);
  }, [6, 6]), color: '#8F96A8' });
  floor(14, 12.4, stone, g, 0, 0, 2.2);
  // Utsikten är en stor böjd bild utanför glaset, med horisonten i ögonhöjd
  const view = new T.TextureLoader().load('stad.webp', () => { sheet.visible = true; });
  view.colorSpace = T.SRGBColorSpace;
  view.wrapS = T.MirroredRepeatWrapping;
  view.repeat.x = -1.6;
  const sheet = new T.Mesh(new T.CylinderGeometry(19, 19, 25, 64, 1, true, Math.PI * 0.36, Math.PI * 1.28), new T.MeshBasicMaterial({ map: view, side: T.BackSide, fog: false, color: '#D9DCEC', toneMapped: false }));
  sheet.position.set(0, -0.6, 0);
  sheet.visible = false;
  g.add(sheet);
  const pane = new T.MeshPhysicalMaterial({ color: '#9FB8E8', roughness: 0.03, transparent: true, opacity: 0.07, side: T.DoubleSide, depthWrite: false });
  const frame = std('#1A1D26', 0.3, 0.9);
  const glassWall = (w, x, z, turn) => {
    const s = new T.Group(); s.position.set(x, 0, z); s.rotation.y = turn;
    const p = mesh(new T.PlaneGeometry(w, 4.5), pane, 0, 2.25, 0, s); p.castShadow = p.receiveShadow = false;
    const n = Math.round(w / 1.75);
    for (let i = 0; i <= n; i++) box(0.05, 4.5, 0.08, frame, -w / 2 + i * w / n, 2.25, 0, s);
    box(w, 0.06, 0.1, brass, 0, 0.03, 0, s); box(w, 0.05, 0.08, frame, 0, 1.02, 0, s); box(w, 0.1, 0.12, brass, 0, 4.45, 0, s);
    g.add(s);
  };
  glassWall(14, 0, -4, 0); glassWall(7, -7, -0.5, Math.PI / 2); glassWall(7, 7, -0.5, Math.PI / 2);
  const inner = std('#1B2030', 0.5, 0.1);
  for (const s of [-1, 1]) wall(5.4, 4.6, inner, s * 7, 2.3, 5.7, -s * Math.PI / 2, g);
  wall(14, 4.6, inner, 0, 2.3, 8.4, Math.PI, g);
  // Bakväggen: räfflat valnötsträ, konst och en upplyst bar
  for (let i = 0; i < 46; i++) box(0.16, 4.5, 0.08, wood, -6.9 + i * 0.307, 2.25, 8.34, g).castShadow = false;
  const art = paint(512, 512, (c) => { c.fillStyle = '#0E1A3A'; c.fillRect(0, 0, 512, 512); ['#D2A04A', '#3B82F6', '#F2E6CC', '#D2A04A', '#16264E'].forEach((color, i) => { c.strokeStyle = color; c.lineWidth = 34 - i * 5; c.beginPath(); c.arc(256 + Math.cos(i * 2.1) * 60, 256 + Math.sin(i * 2.1) * 60, 60 + i * 34, i, i + 3.6); c.stroke(); }); });
  for (const x of [-4.4, 4.4]) { box(2.3, 2.3, 0.06, gold, x, 2.4, 8.26, g); box(2.2, 2.2, 0.06, std('#ffffff', 0.5, 0, { map: art, emissive: '#ffffff', emissiveMap: art, emissiveIntensity: 0.5 }), x, 2.4, 8.23, g); }
  box(3.6, 1.05, 0.55, tiles(marble, 1, 0.4), 0, 0.525, 7.6, g); box(3.8, 0.06, 0.7, gold, 0, 1.08, 7.6, g);
  box(3.6, 0.03, 0.02, glow('#FFCF8A', 3), 0, 0.04, 7.31, g).castShadow = false;
  for (const y of [1.75, 2.35, 2.95]) {
    box(3.4, 0.03, 0.26, glow('#FFD9A0', 1.6), 0, y, 8.16, g).castShadow = false;
    for (let i = 0; i < 13; i++) mesh(new T.CylinderGeometry(0.032, 0.045, 0.3 + (i * 7 % 5) * 0.02, 12), std(['#7A3A0E', '#1E4A2A', '#C8A050', '#8AA8C8'][(i + Math.round(y * 5)) % 4], 0.12, 0.1, { transparent: true, opacity: 0.9 }), -1.5 + i * 0.25, y + 0.18, 8.16, g).castShadow = false;
  }
  roof(14, 12.4, std('#12151F', 0.5, 0.2), g, 4.6, 2.2);
  // Resten av skyskrapan, som man ser under inflygningen
  const facade = paint(512, 512, (c) => {
    c.fillStyle = '#0A0D16'; c.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) { c.fillStyle = Math.random() < 0.42 ? `rgba(255,${196 + Math.random() * 40},${120 + Math.random() * 60},${0.35 + Math.random() * 0.6})` : '#121A2E'; c.fillRect(x * 32 + 3, y * 64 + 10, 26, 44); }
  }, [2, 1]);
  for (const [y, h] of [[8.8, 8.2], [-4.4, 8.4]]) wall(14.2, h, new T.MeshBasicMaterial({ map: facade }), 0, y, -4.08, Math.PI, g);
  for (const y of [-0.12, 4.66]) box(14.3, 0.1, 0.12, glow('#FFD08A', 2.6), 0, y, -4.12, g).castShadow = false;
  // Infinitypool längs glaset
  const water = paint(512, 512, (c) => {
    c.fillStyle = '#0B7FA6'; c.fillRect(0, 0, 512, 512);
    c.strokeStyle = 'rgba(190,250,255,.5)';
    for (let i = 0; i < 150; i++) { const x = Math.random() * 512; const y = Math.random() * 512; const r = 14 + Math.random() * 34; c.lineWidth = 1 + Math.random() * 3; for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { c.beginPath(); c.ellipse(x + ox, y + oy, r, r * 0.55, i, 0, 4.4); c.stroke(); } }
  }, [3, 1]);
  const deep = new T.MeshBasicMaterial({ map: water, color: '#8FD8F0' });
  const poolAt = -4.15;
  box(5, 0.24, 1.5, stone, poolAt, 0.12, -3.1, g);
  const surface = floor(4.76, 1.28, deep, g, 0.246, poolAt, -3.1);
  surface.receiveShadow = false;
  for (const k of [-1, 1]) { box(5.04, 0.03, 0.05, gold, poolAt, 0.25, -3.1 + k * 0.73, g); box(0.05, 0.03, 1.5, gold, poolAt + k * 2.5, 0.25, -3.1, g); }
  box(5, 0.02, 0.02, glow('#6FE6FF', 2.4), poolAt, 0.05, -2.34, g).castShadow = false;
  tick.push((t) => { if (!calm.matches) { water.offset.set(t / 42000, Math.sin(t / 5200) * 0.06); } });
  // Flygeln
  const piano = new T.Group();
  const lacquer = std('#07080C', 0.06, 0.3, { envMapIntensity: 2 });
  const s = new T.Shape();
  s.moveTo(-0.75, 0); s.lineTo(0.75, 0); s.lineTo(0.75, 0.5); s.bezierCurveTo(0.72, 1.15, 0.12, 0.95, 0.02, 1.55); s.bezierCurveTo(-0.1, 2, -0.75, 1.95, -0.75, 1.4); s.closePath();
  const deck = new T.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 24 });
  const bodyMesh = mesh(deck, lacquer, 0, 0.62, 0, piano); bodyMesh.rotation.x = -Math.PI / 2;
  const lid = mesh(new T.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false, curveSegments: 24 }), lacquer, -0.75, 0.96, 0, piano);
  lid.geometry.translate(0.75, 0, 0); lid.rotation.set(-Math.PI / 2, 0.62, 0, 'YXZ'); lid.rotation.set(-Math.PI / 2, -0.62, 0);
  box(1.44, 0.05, 0.24, std('#F6F1E4', 0.25), 0, 0.76, 0.12, piano);
  for (let i = 0; i < 26; i++) if (![2, 6].includes(i % 7)) box(0.024, 0.03, 0.13, lacquer, -0.67 + i * 0.054, 0.795, 0.07, piano);
  for (const [x, z] of [[-0.6, -0.2], [0.6, -0.2], [-0.35, -1.5]]) mesh(new T.CylinderGeometry(0.05, 0.03, 0.62, 12), lacquer, x, 0.31, z, piano);
  box(0.8, 0.09, 0.34, leather, 0, 0.5, 0.62, piano);
  for (const x of [-0.34, 0.34]) box(0.04, 0.46, 0.28, lacquer, x, 0.23, 0.62, piano);
  piano.position.set(3.9, 0, -1.9); piano.rotation.y = -0.7;
  g.add(piano);
  // Soffa, champagnekylare och ljusringar
  const sofa = std('#D8D4CC', 0.8);
  box(3, 0.4, 0.9, sofa, -5.1, 0.26, 1.2, g).rotation.y = Math.PI / 2;
  box(3, 0.5, 0.22, sofa, -5.5, 0.65, 1.2, g).rotation.y = Math.PI / 2;
  for (const z of [-0.36, 2.76]) box(0.9, 0.62, 0.2, sofa, -5.12, 0.34, z, g);
  for (let i = 0; i < 3; i++) box(0.82, 0.12, 0.9, std('#E8E4DB', 0.85), -5.02, 0.5, 0.26 + i * 0.94, g);
  for (const [z, color] of [[0.05, '#D2A04A'], [2.3, '#24407A']]) { const c = box(0.14, 0.4, 0.42, std(color, 0.7), -5.3, 0.74, z, g); c.rotation.z = 0.3; }
  for (const [x, z] of [[-2.65, -1.75], [2.55, -2.9]]) {
    mesh(new T.CylinderGeometry(0.16, 0.12, 0.28, 24, 1, true), gold, x, 0.86, z, g).material.side = T.DoubleSide;
    mesh(new T.CylinderGeometry(0.02, 0.02, 0.72, 10), gold, x, 0.36, z, g); mesh(new T.CylinderGeometry(0.15, 0.17, 0.02, 24), gold, x, 0.01, z, g);
    for (const k of [-0.05, 0.05]) { const b = mesh(new T.CylinderGeometry(0.045, 0.045, 0.3, 14), std('#12301C', 0.1, 0.2), x + k, 0.98, z, g); b.rotation.z = -k * 6; const n = mesh(new T.CylinderGeometry(0.014, 0.03, 0.16, 12), gold, x + k * 2.3, 1.2, z, g); n.rotation.z = -k * 6; }
    shine(x, 1, z, 0.9, 0.35, g);
  }
  const rings = new T.Group();
  g.add(rings);
  for (const [r, y] of [[1.5, 4.1], [1, 3.85], [0.55, 3.65]]) { const ring = mesh(new T.TorusGeometry(r, 0.022, 10, 72), glow('#FFE4B8', 3.4), 0, y, 0, rings); ring.rotation.x = Math.PI / 2; ring.castShadow = false; }
  return {
    g, tick, lamp: rings,
    light: { sky: ['#6E86C8', '#20140C', 0.75], key: ['#FFEBCB', 96], lamps: [['#5FD8FF', 9, -4.1, 0.9, -2.7, 6], ['#FFCF94', 14, 3.8, 2.7, -1.8, 8], ['#FFD9A8', 12, -4.8, 2.6, 1.6, 8], ['#FFD9A8', 12, 4.8, 2.6, 2, 8], ['#6F8DFF', 14, 0, 3, -3.6, 9]] },
    arrival: () => ({ ms: 6400, path: [V(-10, 8.5, -14.5), V(-6.8, 5.6, -11), V(-4.2, 2.9, -7), V(-2.62, 2.1, -4), V(-2.9, 1.95, -1.2), V(-1.6, 2.7, 3)], looks: [V(1, 3.5, -4), V(0.6, 2.4, -3), V(0.3, 1.4, -1), V(0.4, 1.1, 0.4), V(0.4, 1, -0.4)] }),
  };
}

// ---------- Legend: guldvalvet ----------
function vault() {
  const g = new T.Group();
  const tick = [];
  const plates = paint(1024, 1024, (c) => {
    c.fillStyle = '#1C1409'; c.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const l = c.createLinearGradient(x * 128, y * 128, x * 128 + 128, y * 128 + 128);
      l.addColorStop(0, '#E9C06A'); l.addColorStop(0.45, '#A87428'); l.addColorStop(1, '#7A4F16');
      c.fillStyle = l; c.fillRect(x * 128 + 5, y * 128 + 5, 118, 118);
      c.strokeStyle = 'rgba(60,34,8,.85)'; c.lineWidth = 3; c.strokeRect(x * 128 + 17, y * 128 + 17, 94, 94);
      c.fillStyle = '#3A2408'; c.beginPath(); c.arc(x * 128 + 88, y * 128 + 64, 9, 0, 7); c.fill();
      c.fillStyle = '#F6DC9A'; c.beginPath(); c.arc(x * 128 + 86, y * 128 + 62, 5, 0, 7); c.fill();
      c.fillStyle = 'rgba(48,28,6,.9)'; c.font = '700 20px Sora, sans-serif'; c.fillText(String(101 + y * 8 + x), x * 128 + 28, y * 128 + 48);
    }
  });
  const boxes = (rx, ry) => { const m = std('#ffffff', 0.3, 0.75, { map: plates.clone(), envMapIntensity: 1.3 }); m.map.wrapS = m.map.wrapT = T.RepeatWrapping; m.map.repeat.set(rx, ry); return m; };
  const back = -3.9;
  const cy = 1.7;
  const R = 1.55;
  // Bakväggen har ett runt hål för dörren
  const hole = new T.Shape();
  hole.moveTo(-5.4, 0); hole.lineTo(5.4, 0); hole.lineTo(5.4, 4.6); hole.lineTo(-5.4, 4.6); hole.closePath();
  const cut = new T.Path(); cut.absarc(0, cy, R, 0, Math.PI * 2, true); hole.holes.push(cut);
  const front = new T.Mesh(new T.ShapeGeometry(hole, 48), boxes(0.25, 0.25)); front.position.z = back; front.receiveShadow = true; g.add(front);
  const outside = new T.Mesh(new T.ShapeGeometry(hole, 48), std('#2A303B', 0.35, 0.9)); outside.rotation.y = Math.PI; outside.position.z = back - 0.35; g.add(outside);
  const sleeve = new T.Mesh(new T.CylinderGeometry(R, R, 0.36, 64, 1, true), std('#5C6470', 0.25, 1, { side: T.DoubleSide })); sleeve.rotation.x = Math.PI / 2; sleeve.position.set(0, cy, back - 0.18); g.add(sleeve);
  mesh(new T.TorusGeometry(R + 0.1, 0.11, 18, 80), gold, 0, cy, back + 0.02, g);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; mesh(new T.SphereGeometry(0.035, 12, 8), steel, Math.cos(a) * (R + 0.1), cy + Math.sin(a) * (R + 0.1), back + 0.12, g); }
  for (const s of [-1, 1]) wall(12.6, 4.6, boxes(2.8, 1.02), s * 5.4, 2.3, 2.4, -s * Math.PI / 2, g);
  wall(10.8, 4.6, boxes(2.4, 1.02), 0, 2.3, 8.6, Math.PI, g);
  floor(10.8, 12.6, tiles(marble, 5, 6), g, 0, 0, 2.4);
  roof(10.8, 12.6, std('#17110A', 0.4, 0.5), g, 4.6, 2.4);
  for (const r of [2.75, 2.9]) { const ring = mesh(new T.TorusGeometry(r, 0.018, 8, 96), gold, 0, 0.012, 0.1, g); ring.rotation.x = Math.PI / 2; }
  // Dörren rullar undan åt sidan
  const door = new T.Group();
  const disc = mesh(new T.CylinderGeometry(R + 0.04, R + 0.04, 0.3, 72), steel, 0, 0, 0, door); disc.rotation.x = Math.PI / 2;
  const wheels = [];
  for (const f of [-1, 1]) {
    for (const [r, w, mat] of [[1.3, 0.05, gold], [0.78, 0.035, gold]]) mesh(new T.TorusGeometry(r, w, 12, 64), mat, 0, 0, f * 0.15, door);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const b = mesh(new T.CylinderGeometry(0.055, 0.055, 0.44, 14), gold, Math.cos(a) * 1.04, Math.sin(a) * 1.04, f * 0.19, door); b.rotation.z = a - Math.PI / 2; }
    const wheel = new T.Group();
    mesh(new T.TorusGeometry(0.46, 0.036, 12, 48), gold, 0, 0, 0, wheel);
    for (let i = 0; i < 3; i++) { const b = mesh(new T.CylinderGeometry(0.024, 0.024, 1.14, 10), gold, 0, 0, 0, wheel); b.rotation.z = i * Math.PI / 3; }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 2; mesh(new T.SphereGeometry(0.05, 14, 10), gold, Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0, wheel); }
    const hub = mesh(new T.CylinderGeometry(0.14, 0.17, 0.16, 24), steel, 0, 0, 0, wheel); hub.rotation.x = Math.PI / 2;
    wheel.position.z = f * 0.34; door.add(wheel); wheels.push(wheel);
  }
  door.position.set(0, cy, back + 0.22);
  g.add(door);
  const setDoor = (open, spin) => { door.position.x = -open * 3.55; door.rotation.z = open * 3.55 / R; wheels.forEach((w) => { w.rotation.z = spin; }); };
  // Gången utanför, med laserstrålar
  const tunnel = new T.Mesh(new T.CylinderGeometry(2.3, 2.3, 8, 40, 1, true), std('#2A303B', 0.35, 0.9, { side: T.BackSide })); tunnel.rotation.x = Math.PI / 2; tunnel.position.set(0, cy, back - 4.35); g.add(tunnel);
  for (let i = 0; i < 4; i++) mesh(new T.TorusGeometry(2.24, 0.03, 8, 64), glow('#FFC46A', 2.6), 0, cy, back - 1.2 - i * 1.8, g).castShadow = false;
  const beams = new T.Group();
  const red = new T.MeshBasicMaterial({ color: '#FF2A2A', transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 7; i++) { const b = mesh(new T.CylinderGeometry(0.008, 0.008, 4.6, 6), red, 0, cy + (i - 3) * 0.42, back - 1.6 - (i % 3) * 0.5, beams); b.rotation.z = Math.PI / 2 + (i % 2 ? 0.5 : -0.4); b.castShadow = false; }
  beams.visible = false;
  g.add(beams);
  // Guldtackor i pyramider
  const ingot = new T.CylinderGeometry(0.105, 0.14, 0.085, 4, 1).rotateY(Math.PI / 4).scale(0.72, 1, 1.75);
  const spots = [];
  const pile = (x, z, w, d, rows) => { for (let r = 0; r < rows; r++) for (let i = 0; i < w - r; i++) for (let k = 0; k < d - (r >> 1); k++) spots.push(V(x + (i - (w - r - 1) / 2) * 0.165, 0.2 + r * 0.087, z + (k - (d - (r >> 1) - 1) / 2) * 0.36)); box(w * 0.165 + 0.2, 0.15, d * 0.36 + 0.16, dark, x, 0.075, z, g); };
  pile(-2.95, -2.65, 8, 3, 8); pile(2.95, -2.65, 8, 3, 8); pile(-4.6, -1.2, 5, 4, 5); pile(4.6, -1.2, 5, 4, 5); pile(-4.6, 3, 5, 6, 5); pile(4.6, 3, 5, 6, 5);
  const bars = new T.InstancedMesh(ingot, std('#F2BC4C', 0.2, 1, { envMapIntensity: 2.2 }), spots.length);
  const m = new T.Matrix4(); const q = new T.Quaternion();
  spots.forEach((p, i) => bars.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(V(0, 1, 0), (Math.random() - 0.5) * 0.05), V(1, 1, 1))));
  g.add(bars);
  // Diamanter i glasmontrar
  const cut2 = new T.LatheGeometry([[0, -0.13], [0.15, 0.02], [0.15, 0.035], [0.09, 0.085], [0, 0.085]].map(([x, y]) => new T.Vector2(x, y)), 8);
  const ice = new T.MeshPhysicalMaterial({ color: '#DDF1FF', roughness: 0, metalness: 0.15, transparent: true, opacity: 0.88, envMapIntensity: 4, flatShading: true, emissive: '#7FB8FF', emissiveIntensity: 0.25 });
  const pane = new T.MeshPhysicalMaterial({ color: '#CFE4FF', roughness: 0.02, transparent: true, opacity: 0.12, depthWrite: false });
  const gems = [];
  for (const [x, z] of [[-3.7, -0.35], [3.7, -0.35], [-1.95, -3.05], [1.95, -3.05]]) {
    box(0.42, 0.86, 0.42, tiles(marble, 0.2, 0.4), x, 0.43, z, g); box(0.46, 0.04, 0.46, gold, x, 0.88, z, g);
    box(0.4, 0.5, 0.4, pane, x, 1.15, z, g).castShadow = false;
    const d = mesh(cut2, ice, x, 1.13, z, g); d.castShadow = false; gems.push(d);
    shine(x, 1.13, z, 0.85, 0.3, g).material.color.set('#BFDcFF');
  }
  tick.push((t) => gems.forEach((d, i) => { if (!calm.matches) { d.rotation.y = t / 1300 + i; d.position.y = 1.13 + Math.sin(t / 900 + i) * 0.015; } }));
  for (const x of [-1, 1]) for (const z of [-3.55, 1, 5.4]) {
    mesh(new T.CylinderGeometry(0.19, 0.19, 4.2, 28), gold, x * 5.05, 2.2, z, g);
    for (const y of [0.1, 4.4]) mesh(new T.CylinderGeometry(0.27, 0.27, 0.2, 28), gold, x * 5.05, y, z, g);
    shine(x * 4.7, 2.6, z, 1.6, 0.4, g);
  }
  const ring = mesh(new T.TorusGeometry(1.3, 0.05, 12, 80), glow('#FFE0A0', 3.6), 0, 4.2, 0, g); ring.rotation.x = Math.PI / 2; ring.castShadow = false;
  const smooth = (k) => T.MathUtils.smoothstep(k, 0, 1);
  return {
    g, tick, lamp: ring,
    light: { sky: ['#C8A060', '#2A1706', 0.8], key: ['#FFE2A6', 98], lamps: [['#FFC35A', 20, -2.9, 1.9, -1.7, 7], ['#FFC35A', 20, 2.9, 1.9, -1.7, 7], ['#FFCF7A', 15, -3.9, 2.9, 1.8, 8], ['#FFCF7A', 15, 3.9, 2.9, 1.8, 8], ['#FFE3B0', 14, 0, 2.6, -6.6, 8]] },
    rest() { setDoor(0, 0); beams.visible = false; },
    arrival: () => {
      Sound.play('vault');
      beams.visible = true;
      return {
        ms: 7600,
        path: [V(0, cy, -10.6), V(0, cy, -9.6), V(0, cy, -7.4), V(0, cy + 0.05, -4.1), V(0.5, 2.15, -2.1), V(2.3, 2.7, 0.4), V(1.6, 4, 3.6)],
        looks: [V(0, cy, -4), V(0, cy, -4), V(0, cy, -3), V(0, 1.5, 1), V(0, 1.05, 0.4), V(0, 0.95, -0.4)],
        step(k) {
          red.opacity = Math.max(0, 1 - k / 0.14);
          beams.visible = red.opacity > 0;
          const open = smooth((k - 0.14) / 0.22) - smooth((k - 0.66) / 0.24);
          setDoor(open, smooth(k / 0.16) * 6.5);
        },
      };
    },
  };
}

// ---------- byta rum ----------
const BUILD = { 2: library, 3: penthouse, 4: vault };
const built = {};
const home = { sky: [sky.color.clone(), sky.groundColor.clone(), sky.intensity], key: [key.color.clone(), key.intensity], lamps: lamps.map((l) => [l.color.clone(), l.intensity, ...l.position.toArray(), l.distance]) };
let now = null;
function get(n) {
  if (!built[n]) {
    built[n] = BUILD[n]();
    built[n].g.visible = false;
    scene.add(built[n].g);
  }
  return built[n];
}
function light(set) {
  sky.color.set(set.sky[0]); sky.groundColor.set(set.sky[1]); sky.intensity = mood.sky = set.sky[2];
  key.color.set(set.key[0]); key.intensity = mood.key = set.key[1];
  set.lamps.forEach(([color, power, x, y, z, far], i) => { const l = lamps[i]; l.color.set(color); l.intensity = mood.lamps[i] = power; l.position.set(x, y, z); l.distance = far; });
}
hooks.room = {
  show(n) {
    if (now) { now.g.visible = false; now.rest?.(); }
    now = n ? get(n) : null;
    if (now) { now.g.visible = true; now.rest?.(); }
    light(now ? now.light : home);
    mood.pitch = n ? 0.56 : 0.58;
    mood.no = n;
  },
  arrival: (n) => get(n).arrival(),
};
hooks.roomTick = (t) => {
  if (!now) return;
  for (const f of now.tick) f(t);
  if (now.lamp) now.lamp.visible = camera.position.y < 3.5; // taklampan får inte skymma bordet när man ser det uppifrån
  for (const i of now.flicker || []) lamps[i].intensity = mood.lamps[i] * (calm.matches ? 1 : 0.9 + Math.sin(t / 83 + i * 2) * 0.08 + Math.sin(t / 31 + i) * 0.05);
};
