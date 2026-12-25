'use strict';
// En liten jazztrio som spelar live i webbläsaren: elpiano, kontrabas och vispar, plus sorlet i baren.
// Inget är inspelat, så låten blir aldrig exakt likadan två gånger.
const Music = (() => {
  const KEY = 'blackjack-musik';
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'av'; } catch { /* privat läge */ }
  const BEAT = 60 / 84;
  // Grundton och färgning för varje takt, 16 takter runt
  const SONG = [
    [2, 'm9'], [7, '13'], [0, 'M9'], [9, '7b9'], [2, 'm9'], [7, '13'], [4, 'm9'], [9, '7b9'],
    [5, 'M9'], [10, '13'], [4, 'm9'], [9, '7b9'], [2, 'm9'], [7, '13'], [0, 'M9'], [9, '7b9'],
  ];
  const VOICE = { m9: [3, 7, 10, 14], 13: [4, 10, 14, 21], M9: [4, 7, 11, 14], '7b9': [4, 10, 13, 19] };
  const SCALE = { m9: [0, 2, 3, 5, 7, 9, 10], 13: [0, 2, 4, 7, 9, 10], M9: [0, 2, 4, 7, 9, 11], '7b9': [0, 1, 4, 5, 7, 10] };
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const chance = (p) => Math.random() < p;
  let ctx; let bus; let hall; let noise; let timer; let crowd;
  let next = 0; let beat = 0; let line = 76; let duck = 1; let talk = 1;

  function setup(graph) {
    ({ ctx } = graph);
    bus = ctx.createGain();
    bus.gain.value = 0;
    const warm = ctx.createBiquadFilter();
    warm.type = 'lowpass'; warm.frequency.value = 5200;
    bus.connect(warm);
    warm.connect(graph.out);
    const len = ctx.sampleRate * 2.2;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    hall = ctx.createConvolver();
    hall.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.2;
    hall.connect(wet);
    wet.connect(bus);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const n = noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    // Sorl: brus i röstens register som andas i tre olika takter
    crowd = ctx.createGain();
    crowd.gain.value = 0.05;
    crowd.connect(bus);
    for (const [f, rate] of [[320, 0.31], [560, 0.47], [980, 0.73]]) {
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = 0.6;
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1.6;
      const g = ctx.createGain(); g.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = rate * 2.4;
      const depth = ctx.createGain(); depth.gain.value = 0.3;
      lfo.connect(depth); depth.connect(g.gain); lfo.start();
      s.connect(b); b.connect(g); g.connect(crowd); s.start();
    }
  }
  function out(node, pan, wet) {
    let last = node;
    if (ctx.createStereoPanner) { last = ctx.createStereoPanner(); last.pan.value = pan; node.connect(last); }
    last.connect(bus);
    if (wet) last.connect(hall);
  }
  function piano(t, note, vel, length) {
    const f = hz(note);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(vel, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(vel * 0.4, t + 0.5);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + length + 0.5);
    const tone = ctx.createOscillator(); tone.frequency.value = f;
    for (const [ratio, depth, decay] of [[1, f * 0.9 * (vel * 9), 0.9], [14, f * 0.35 * (vel * 9), 0.06]]) {
      const mod = ctx.createOscillator(); mod.frequency.value = f * ratio;
      const d = ctx.createGain();
      d.gain.setValueAtTime(depth, t);
      d.gain.exponentialRampToValueAtTime(1, t + decay);
      mod.connect(d); d.connect(tone.frequency); mod.start(t); mod.stop(t + length + 0.6);
    }
    tone.connect(amp);
    out(amp, (note - 66) / 40, true);
    tone.start(t); tone.stop(t + length + 0.6);
  }
  function bass(t, note, vel) {
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(hz(note) * 1.015, t); o.frequency.exponentialRampToValueAtTime(hz(note), t + 0.05);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(220, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + BEAT * 1.15);
    o.connect(lp); lp.connect(g); out(g, -0.1, false);
    o.start(t); o.stop(t + BEAT * 1.2);
  }
  function brush(t, freq, vel, length, q = 0.7) {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = freq; b.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + Math.min(0.03, length / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(b); b.connect(g); out(g, 0.25, false);
    s.start(t, Math.random() * 2, length + 0.05);
  }
  function step(t) {
    const bar = Math.floor(beat / 4) % SONG.length;
    const q = beat % 4;
    const [root, kind] = SONG[bar];
    const swing = t + BEAT * 0.64;
    // Basen går mot nästa takts grundton
    const target = SONG[(bar + 1) % SONG.length][0];
    const low = 36 + root;
    const walk = [low, low + VOICE[kind][0], low + 7, 36 + target + (chance(0.5) ? 1 : -1)][q];
    bass(t, walk > 48 ? walk - 12 : walk, 0.34 + Math.random() * 0.05);
    brush(t, 3200, 0.035, BEAT * 0.85, 0.5);
    if (q % 2) { brush(t, 7200, 0.05, 0.09); brush(t, 2100, 0.05, 0.13); }
    if (q % 2 && chance(0.8)) brush(swing, 7600, 0.026, 0.07);
    if (q === 0 || (q === 2 && chance(0.35))) {
      const late = chance(0.3) ? BEAT * 0.64 : 0;
      VOICE[kind].forEach((n, i) => piano(t + late + i * 0.012, 48 + root + n - (root > 7 ? 12 : 0), 0.05 + Math.random() * 0.014, BEAT * (q ? 0.7 : 1.8)));
    }
    // Högerhanden improviserar i fraser om två takter och vilar i två
    if (Math.floor(beat / 8) % 2 === 0 || chance(0.1)) {
      for (const at of [t, swing]) {
        if (!chance(0.55)) continue;
        const notes = SCALE[kind].map((n) => (root + n) % 12);
        let pick = line + Math.floor(Math.random() * 7) - 3;
        while (!notes.includes(((pick % 12) + 12) % 12)) pick += pick > 78 ? -1 : 1;
        line = Math.max(69, Math.min(86, pick));
        piano(at, line, 0.05 + Math.random() * 0.025, BEAT * 0.7);
      }
    }
    if (chance(0.015)) for (const f of [2637, 3951]) { // två glas som möts
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f * (0.96 + Math.random() * 0.08);
      g.gain.setValueAtTime(0.012, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      o.connect(g); out(g, Math.random() * 1.6 - 0.8, true); o.start(t); o.stop(t + 0.75);
    }
  }
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.1;
    while (next < ctx.currentTime + 0.7) { step(next); beat++; next += BEAT; }
  }
  function sync() {
    const graph = Sound.graph;
    if (!graph) return;
    const play = on && !document.hidden;
    if (play && !ctx) setup(graph);
    if (!ctx) return;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(play ? 0.55 * duck * talk : 0, ctx.currentTime, play ? (talk < 1 ? 0.12 : 0.8) : 0.12);
    clearInterval(timer);
    timer = play ? setInterval(tick, 150) : null;
  }
  // Första klicket låser upp ljudet, precis som för övriga ljud
  for (const e of ['pointerup', 'keydown', 'click']) window.addEventListener(e, () => { if (!timer) setTimeout(sync, 60); }, { passive: true });
  document.addEventListener('visibilitychange', sync);
  return {
    get on() { return on; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'på' : 'av'); } catch { /* privat läge */ }
      sync();
    },
    // Musiken går ner medan dealern pratar
    duck(yes) { talk = yes ? 0.4 : 1; if (ctx) sync(); },
    // Lägre volym vid bordet än i baren
    level(v) { if (v !== duck) { duck = v; sync(); } },
  };
})();
