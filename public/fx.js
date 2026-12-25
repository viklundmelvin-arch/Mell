'use strict';
// Effekter ovanpå bordet: marker som flyger, guldregn och belopp som räknas upp.
// Allt är dekoration. Spelet fungerar likadant om effekterna är avstängda.
const Fx = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.getElementById('fx');
  const g = canvas.getContext('2d');
  const GOLD = ['#FFF1C2', '#F2C14E', '#C99A35', '#FFDE8A'];
  const PARTY = ['#F2C14E', '#FFF1C2', '#3B82F6', '#F4F6FB'];
  let bits = [];
  let running = false;
  let last = 0;
  const off = () => calm.matches || document.hidden;

  function start() {
    if (running) return;
    running = true;
    last = performance.now();
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = innerWidth * ratio;
    canvas.height = innerHeight * ratio;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    requestAnimationFrame(frame);
  }
  function frame(now) {
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    g.clearRect(0, 0, innerWidth, innerHeight);
    bits = bits.filter((b) => (b.age += dt) < b.life && b.y < innerHeight + 40);
    for (const b of bits) {
      if (b.age < 0) continue;
      b.vy += b.gravity * dt;
      b.vx *= 1 - b.drag * dt;
      b.vy *= 1 - b.drag * dt;
      b.x += (b.vx + (b.sway ? Math.sin(b.age * 3 + b.spin) * b.sway : 0)) * dt;
      b.y += b.vy * dt;
      const fade = Math.min(1, (b.life - b.age) / (b.life * 0.35));
      g.save();
      g.globalAlpha = fade;
      g.translate(b.x, b.y);
      g.fillStyle = b.color;
      const turn = Math.cos(b.age * b.spin);
      if (b.kind === 'spark') {
        g.globalCompositeOperation = 'lighter';
        g.rotate(Math.atan2(b.vy, b.vx));
        g.fillRect(-b.size * 3, -b.size / 4, b.size * 6, b.size / 2);
      } else if (b.kind === 'coin') {
        g.rotate(b.spin);
        g.scale(Math.max(0.12, Math.abs(turn)), 1);
        g.beginPath(); g.arc(0, 0, b.size, 0, 7); g.fill();
        g.lineWidth = b.size * 0.18; g.strokeStyle = '#8A6417';
        g.beginPath(); g.arc(0, 0, b.size * 0.68, 0, 7); g.stroke();
      } else {
        g.rotate(b.age * b.spin * 0.6);
        g.scale(1, turn);
        g.fillRect(-b.size / 2, -b.size, b.size, b.size * 2);
      }
      g.restore();
    }
    if (bits.length) requestAnimationFrame(frame);
    else { running = false; g.clearRect(0, 0, innerWidth, innerHeight); }
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function burst(x, y, { coins = 0, sparks = 0, power = 520, delay = 0 } = {}) {
    if (off()) return;
    for (let i = 0; i < coins + sparks; i++) {
      const coin = i < coins;
      const a = coin ? rnd(-Math.PI * 0.92, -Math.PI * 0.08) : rnd(0, Math.PI * 2);
      const v = rnd(0.35, 1) * power * (coin ? 1 : 1.2);
      bits.push({
        kind: coin ? 'coin' : 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: coin ? 1150 : 160, drag: coin ? 0.5 : 2.6,
        size: coin ? rnd(5, 10) : rnd(2, 4), spin: rnd(5, 14), color: GOLD[i % 4], age: -delay, life: coin ? 2.4 : rnd(0.5, 1.1),
      });
    }
    start();
  }
  function rain(count = 130) {
    if (off()) return;
    const n = innerWidth < 640 ? count * 0.6 : count;
    for (let i = 0; i < n; i++) {
      const coin = i % 5 === 0;
      bits.push({
        kind: coin ? 'coin' : 'paper', x: rnd(0, innerWidth), y: -20, vx: rnd(-20, 20), vy: rnd(90, 190), gravity: coin ? 60 : 12, drag: 0.1, sway: coin ? 0 : 50,
        size: coin ? rnd(5, 9) : rnd(5, 9), spin: rnd(2, 6), color: (coin ? GOLD : PARTY)[i % 4], age: -rnd(0, 4), life: 9,
      });
    }
    start();
  }

  const mid = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  // Marker i en båge från en plats till en annan
  function fly(from, to, { n = 4, delay = 0, cls = '', size = 30 } = {}) {
    if (off() || !from || !to || !document.body.animate) return;
    const a = mid(from);
    const b = mid(to);
    const lift = Math.min(120, Math.hypot(b.x - a.x, b.y - a.y) * 0.28);
    for (let i = 0; i < n; i++) {
      const chip = document.createElement('span');
      chip.className = `chip flying ${Array.isArray(cls) ? cls[i % cls.length] : cls}`;
      chip.style.cssText = `width:${size}px;height:${size}px;left:${a.x - size / 2}px;top:${a.y - size / 2}px`;
      document.body.append(chip);
      const dx = b.x - a.x + rnd(-6, 6);
      const dy = b.y - a.y + rnd(-5, 5);
      const anim = chip.animate([
        { transform: 'translate(0, 0) scale(.8)', opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) scale(1.15) rotate(180deg)`, offset: 0.5 },
        { opacity: 1, offset: 0.9 },
        { transform: `translate(${dx}px, ${dy}px) scale(.9) rotate(360deg)`, opacity: 0 },
      ], { duration: 720, delay: delay + i * 70, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' });
      anim.onfinish = anim.oncancel = () => chip.remove();
    }
  }

  // Räknar upp eller ner till det nya beloppet
  function count(node, to, format, { from = node._to, delay = 0, time = 800 } = {}) {
    if (node._to === to && from === to) return;
    node._to = to;
    const run = node._run = (node._run || 0) + 1;
    if (from === undefined || from === to || off()) { node.textContent = format(to); return; }
    node.textContent = format(from);
    const t0 = performance.now() + delay;
    const step = (now) => {
      if (node._run !== run) return;
      const t = Math.min(1, Math.max(0, (now - t0) / time));
      node.textContent = format(t === 1 ? to : Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  return { burst, rain, fly, count, mid, off };
})();
