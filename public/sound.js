'use strict';
// Kort och marker är riktiga inspelningar (Kenney, CC0) i mappen ljud.
// Publiken, sorlet i baren, dryckerna och valvdörren är skapade med ElevenLabs och ligger i ljud/rum.
// Signaler som "din tur" och vinst är mjuka klocktoner som skapas här.
const Sound = (() => {
  const KEY = 'blackjack-ljud';
  const FILES = {
    kort: ['kort1', 'kort2', 'kort3', 'kort4'], lagg: ['lagg1', 'lagg2'], vand: ['vand'], blanda: ['blanda'],
    mark: ['mark1', 'mark2', 'mark3'], stapel: ['stapel1', 'stapel2'], hog: ['hog1', 'hog2'], krock: ['krock'],
  };
  const buffers = {};
  const last = {};
  const rooms = {}; // längre inspelningar som hämtas först när de behövs
  let ctx = null;
  let out = null;
  let room = null;
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'av'; } catch { /* privat läge */ }

  // Webbläsare tillåter ljud först efter ett klick eller tangenttryck
  function unlock() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!ctx) {
      ctx = new Ctx();
      const limiter = ctx.createDynamicsCompressor();
      out = ctx.createGain();
      out.gain.value = 0.9;
      out.connect(limiter);
      limiter.connect(ctx.destination);
      // En kort efterklang så att allt låter som i samma rum
      const len = Math.floor(ctx.sampleRate * 0.9);
      const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = impulse.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
      }
      room = ctx.createConvolver();
      room.buffer = impulse;
      const wet = ctx.createGain();
      wet.gain.value = 0.16;
      room.connect(wet);
      wet.connect(out);
      for (const name of Object.values(FILES).flat()) {
        fetch(`ljud/${name}.mp3`).then((r) => r.arrayBuffer())
          .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
          .then((b) => { buffers[name] = b; }).catch(() => {});
      }
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  for (const e of ['pointerup', 'keydown', 'click']) window.addEventListener(e, unlock, { capture: true, passive: true });

  // Aldrig samma inspelning två gånger i rad, och lite olika tonhöjd varje gång
  function sample(kind, t, volume, pan = 0) {
    const names = FILES[kind].filter((n) => buffers[n] && (n !== last[kind] || FILES[kind].length === 1));
    if (!names.length) return;
    const name = names[Math.floor(Math.random() * names.length)];
    last[kind] = name;
    const s = ctx.createBufferSource();
    s.buffer = buffers[name];
    s.playbackRate.value = 0.94 + Math.random() * 0.1;
    const g = ctx.createGain();
    g.gain.value = volume * (0.85 + Math.random() * 0.3);
    let node = g;
    if (ctx.createStereoPanner) {
      node = ctx.createStereoPanner();
      node.pan.value = pan;
      g.connect(node);
    }
    s.connect(g);
    node.connect(out);
    node.connect(room);
    s.start(t);
  }
  const room3 = (name) => (rooms[name] ||= fetch(`ljud/rum/${name}.mp3`).then((r) => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); })
    .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).catch((e) => { delete rooms[name]; throw e; }));
  // Slutet tonas över i början, så att en slinga aldrig hackar
  async function loop(name) {
    const b = await room3(name);
    const edge = Math.floor(b.sampleRate * 0.1);
    const fade = Math.floor(b.sampleRate * 1.5);
    const len = b.length - edge * 2 - fade;
    const out2 = ctx.createBuffer(b.numberOfChannels, len, b.sampleRate);
    for (let c = 0; c < b.numberOfChannels; c++) {
      const from = b.getChannelData(c); const to = out2.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const k = i / fade;
        to[i] = k < 1 ? from[edge + i] * Math.sqrt(k) + from[edge + len + i] * Math.sqrt(1 - k) : from[edge + i];
      }
    }
    return out2;
  }
  function take(name, volume) {
    room3(name).then((b) => { const s = ctx.createBufferSource(); const g = ctx.createGain(); s.buffer = b; g.gain.value = volume; s.connect(g); g.connect(out); s.start(); }).catch(() => {});
  }
  function bell(t, freq, volume, length = 1.1) {
    for (const [ratio, amount, decay] of [[1, 1, 1], [2, 0.35, 0.6], [3.01, 0.12, 0.35], [5.4, 0.05, 0.15]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = freq * ratio;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(volume * amount, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length * decay);
      o.connect(g);
      g.connect(out);
      g.connect(room);
      o.start(t);
      o.stop(t + length * decay + 0.05);
    }
  }

  const sounds = {
    card(t, pan) { sample('kort', t, 0.2, pan); sample('lagg', t + 0.62, 0.2, pan); },
    flip(t) { sample('vand', t, 0.3); },
    shuffle(t) { sample('blanda', t, 0.35); },
    chip(t) { sample('mark', t, 0.5); },
    bet(t) { sample('stapel', t, 0.5); },
    turn(t) { bell(t, 784, 0.12); bell(t + 0.16, 1047, 0.1); },
    tick(t) { sample('mark', t, 0.25); },
    win(t) { sample('hog', t, 0.7); sample('stapel', t + 0.4, 0.5); [523, 659, 784].forEach((f, i) => bell(t + 0.1 + i * 0.12, f, 0.1)); },
    blackjack(t) { sample('hog', t, 0.8); sample('hog', t + 0.45, 0.7); [523, 659, 784, 1047, 1319].forEach((f, i) => bell(t + i * 0.11, f, 0.12, 1.5)); },
    side(t) { sample('hog', t, 0.6); [880, 1109, 1319].forEach((f, i) => bell(t + i * 0.09, f, 0.09)); },
    lose(t) { sample('krock', t, 0.45); bell(t + 0.05, 294, 0.09, 0.9); },
    pour() { take('hall', 0.7); },
    cork() { take('kork', 0.7); },
    vault() { take('valv', 0.8); },
    chat(t) { bell(t, 1175, 0.05, 0.5); },
    stage(t) { sample('stapel', t, 0.5); [440, 554, 659].forEach((f, i) => bell(t + 0.2 + i * 0.16, f, 0.09, 1.3)); },
    push(t) { sample('stapel', t, 0.4); bell(t, 440, 0.07, 0.8); },
    fanfare(t) {
      sample('hog', t, 0.8); sample('hog', t + 0.8, 0.7);
      [392, 523, 659, 784].forEach((f, i) => bell(t + i * 0.15, f, 0.13, 1.4));
      [523, 659, 784, 1047].forEach((f) => bell(t + 0.72, f, 0.09, 2.6));
    },
  };

  return {
    get on() { return on; },
    get state() { return ctx ? ctx.state : 'none'; },
    get graph() { return ctx && { ctx, out }; }, // musiken delar samma utgång
    room: room3,
    loop,
    get loaded() { return Object.keys(buffers).length; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'på' : 'av'); } catch { /* privat läge */ }
    },
    play(name, delay = 0, pan = 0) {
      if (on && ctx && ctx.state === 'running') sounds[name](ctx.currentTime + 0.01 + delay, pan);
    },
  };
})();
