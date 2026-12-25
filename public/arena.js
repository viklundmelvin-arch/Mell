'use strict';
// Ljudet i finalen: en inspelad publik som blir högre och klarare ju hetare det blir, hjärtslag och en dov ton under.
const Arena = (() => {
  let ctx; let bus; let roar; let bright; let drone; let timer;
  let on = false; let heat = 0; let pulse = 0; let nextBeat = 0;
  function setup() {
    const graph = Sound.graph;
    if (!graph) return false;
    ({ ctx } = graph);
    bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(graph.out);
    roar = ctx.createGain();
    roar.gain.value = 0;
    bright = ctx.createBiquadFilter();
    bright.type = 'lowpass'; bright.frequency.value = 900;
    roar.connect(bright);
    bright.connect(bus);
    Sound.loop('final').then((b) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(roar); s.start(); }).catch(() => {});
    for (const name of ['jubel', 'flamt', 'suck']) Sound.room(name).catch(() => {});
    drone = ctx.createGain();
    drone.gain.value = 0;
    const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 170;
    for (const f of [36.7, 55.2, 73.8]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(low); o.start(); }
    low.connect(drone);
    drone.connect(bus);
    return true;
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
    roar.gain.setTargetAtTime(0.16 + heat * 0.5, t, 0.7);
    bright.frequency.setTargetAtTime(700 + heat * 6500, t, 0.7);
    drone.gain.setTargetAtTime(0.08 + heat * 0.1, t, 1);
    if (!live) { if (!on) { clearInterval(timer); timer = null; } return; }
    if (pulse) {
      if (nextBeat < t) nextBeat = t + 0.05;
      while (nextBeat < t + 0.5) { thump(nextBeat, 0.5); thump(nextBeat + 0.19, 0.3); nextBeat += 60 / pulse; }
    }
  }
  function shout(name, volume, delay) {
    if (!ready()) return;
    const at = ctx.currentTime + delay;
    Sound.room(name).then((b) => {
      if (!ready()) return;
      const s = ctx.createBufferSource(); const g = ctx.createGain();
      s.buffer = b; s.playbackRate.value = 0.96 + Math.random() * 0.08; g.gain.value = volume;
      s.connect(g); g.connect(bus); s.start(Math.max(at, ctx.currentTime));
    }).catch(() => {});
  }
  return {
    get on() { return on; },
    // heat: hur uppjagad publiken är, 0–1. bpm: hjärtats takt, 0 = tyst
    set(active, level = 0, bpm = 0) {
      on = active; heat = level; pulse = bpm;
      if (on && !timer) timer = setInterval(tick, 200);
      if (timer) tick();
    },
    cheer(size = 1, delay = 0) { shout('jubel', 0.95 * size, delay); },
    gasp(delay = 0) { shout('flamt', 0.6, delay); },
    groan(delay = 0) { shout('suck', 0.75, delay); },
  };
})();
