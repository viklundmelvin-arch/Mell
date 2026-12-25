'use strict';
// Ljudet i finalen: en stor publik som brusar, jublar och drar efter andan, hjärtslag och en dov ton under.
// Allt skapas av filtrerat brus, så publiken låter aldrig likadant två gånger.
const Arena = (() => {
  let ctx; let bus; let roar; let bright; let drone; let noise; let timer;
  let on = false; let heat = 0; let pulse = 0; let nextBeat = 0; let nextShout = 0;
  function setup() {
    const graph = Sound.graph;
    if (!graph) return false;
    ({ ctx } = graph);
    bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(graph.out);
    noise = ctx.createBuffer(2, ctx.sampleRate * 7, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = noise.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    roar = ctx.createGain();
    roar.gain.value = 0;
    bright = ctx.createBiquadFilter();
    bright.type = 'lowpass'; bright.frequency.value = 900;
    roar.connect(bright);
    bright.connect(bus);
    // Tusen röster: flera band i halsens register, vart och ett med sin egen takt
    [[190, 0.8, 1.1], [420, 1.1, 1], [760, 1.3, 0.8], [1250, 1.2, 0.5], [2400, 0.8, 0.22]].forEach(([f, q, amount], i) => {
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = 0.82 + i * 0.09;
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
      const g = ctx.createGain(); g.gain.value = amount;
      for (const rate of [0.17 + i * 0.07, 0.9 + i * 0.37]) {
        const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
        const depth = ctx.createGain(); depth.gain.value = amount * 0.22;
        lfo.connect(depth); depth.connect(g.gain); lfo.start();
      }
      s.connect(b); b.connect(g); g.connect(roar); s.start(0, i);
    });
    drone = ctx.createGain();
    drone.gain.value = 0;
    const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 190;
    for (const f of [36.7, 55.2, 73.8, 110.6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(low); o.start(); }
    low.connect(drone);
    drone.connect(bus);
    return true;
  }
  function puff(t, { f, to = f, q = 1, vel, rise, fall }) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = q;
    b.frequency.setValueAtTime(f, t); b.frequency.linearRampToValueAtTime(to, t + rise + fall);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
    s.connect(b); b.connect(g); g.connect(bus);
    s.start(t, Math.random() * 5); s.stop(t + rise + fall + 0.05);
  }
  function whistle(t) {
    const o = ctx.createOscillator(); const g = ctx.createGain(); const p = ctx.createStereoPanner?.();
    const f = 1900 + Math.random() * 900;
    o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.35, t + 0.16); o.frequency.linearRampToValueAtTime(f * 0.9, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.018, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(g);
    if (p) { p.pan.value = Math.random() * 1.8 - 0.9; g.connect(p); p.connect(bus); } else g.connect(bus);
    o.start(t); o.stop(t + 0.6);
  }
  function thump(t, vel) {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.13);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.3);
  }
  const ready = () => on && ctx && ctx.state === 'running' && Sound.on && !document.hidden;
  function tick() {
    if (on && !ctx && !setup()) return;
    if (!ctx) return;
    const t = ctx.currentTime;
    const live = ready();
    bus.gain.setTargetAtTime(live ? 0.85 : 0, t, live ? 0.5 : 0.25);
    roar.gain.setTargetAtTime(0.1 + heat * 0.19, t, 0.7);
    bright.frequency.setTargetAtTime(750 + heat * 3200, t, 0.7);
    drone.gain.setTargetAtTime(0.05 + heat * 0.06, t, 1);
    if (!live) { if (!on) { clearInterval(timer); timer = null; } return; }
    if (pulse) {
      if (nextBeat < t) nextBeat = t + 0.05;
      while (nextBeat < t + 0.5) { thump(nextBeat, 0.55); thump(nextBeat + 0.19, 0.34); nextBeat += 60 / pulse; }
    }
    if (t > nextShout) { nextShout = t + 1.5 + Math.random() * 5 * (1.2 - heat); if (Math.random() < 0.4 + heat * 0.4) whistle(t + Math.random()); }
  }
  return {
    get on() { return on; },
    // heat: hur uppjagad publiken är, 0–1. bpm: hjärtats takt, 0 = tyst
    set(active, level = 0, bpm = 0) {
      on = active; heat = level; pulse = bpm;
      if (on && !timer) timer = setInterval(tick, 200);
      if (timer) tick();
    },
    cheer(size = 1, delay = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.02 + delay;
      puff(t, { f: 700, to: 1100, q: 0.6, vel: 0.75 * size, rise: 0.35, fall: 3.4 });
      puff(t + 0.08, { f: 1700, to: 2300, q: 0.7, vel: 0.36 * size, rise: 0.5, fall: 2.8 });
      for (let i = 0; i < 6 * size; i++) whistle(t + 0.3 + Math.random() * 2.2);
      for (let i = 0; i < 90 * size; i++) puff(t + 0.4 + Math.random() * 3, { f: 1100 + Math.random() * 1500, q: 1.6, vel: 0.05, rise: 0.003, fall: 0.05 }); // applåder
    },
    gasp(delay = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.02 + delay;
      puff(t, { f: 480, to: 860, q: 2.4, vel: 0.5, rise: 0.28, fall: 0.75 });
      puff(t, { f: 1050, to: 1500, q: 3, vel: 0.2, rise: 0.25, fall: 0.6 });
    },
    groan(delay = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.02 + delay;
      puff(t, { f: 560, to: 260, q: 2.2, vel: 0.5, rise: 0.25, fall: 1.7 });
      puff(t, { f: 980, to: 620, q: 2.6, vel: 0.18, rise: 0.25, fall: 1.4 });
    },
  };
})();
