'use strict';
// Alla ljud skapas i webbläsaren, så inga ljudfiler behöver laddas ner.
const Sound = (() => {
  const KEY = 'blackjack-ljud';
  let ctx = null;
  let out = null;
  let noise = null;
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'av'; } catch { /* privat läge */ }

  // Webbläsare tillåter ljud först efter ett klick eller tangenttryck
  function unlock() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!ctx) {
      ctx = new Ctx();
      out = ctx.createGain();
      out.gain.value = 1.4;
      out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  for (const e of ['pointerup', 'keydown', 'click']) window.addEventListener(e, unlock, { capture: true, passive: true });

  function envelope(t, volume, length) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(out);
    return g;
  }
  function tone(t, freq, length, volume, type = 'sine') {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.connect(envelope(t, volume, length));
    o.start(t);
    o.stop(t + length + 0.02);
  }
  function swish(t, from, to, length, volume) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    s.connect(f);
    f.connect(envelope(t, volume, length));
    s.start(t, Math.random() * 0.1, length + 0.02);
  }
  const melody = (t, notes, step, length, volume) => notes.forEach((n, i) => {
    tone(t + i * step, n, length, volume, 'triangle');
    tone(t + i * step, n * 2, length * 0.6, volume * 0.25);
  });

  const sounds = {
    card(t) { swish(t, 1400, 4200, 0.16, 0.5); swish(t + 0.13, 900, 400, 0.05, 0.5); },
    flip(t) { swish(t, 2600, 900, 0.2, 0.5); swish(t + 0.2, 700, 300, 0.06, 0.6); },
    chip(t) { for (const [d, f] of [[0, 3300], [0.05, 4100], [0.09, 3700]]) { tone(t + d, f, 0.06, 0.16); tone(t + d, f * 1.51, 0.04, 0.08); } },
    turn(t) { melody(t, [660, 880], 0.13, 0.35, 0.28); },
    tick(t) { tone(t, 1000, 0.05, 0.2, 'square'); },
    win(t) { melody(t, [523, 659, 784], 0.11, 0.35, 0.32); sounds.chip(t + 0.35); sounds.chip(t + 0.5); },
    blackjack(t) { melody(t, [523, 659, 784, 1047, 1319], 0.1, 0.45, 0.34); for (let i = 0; i < 4; i++) sounds.chip(t + 0.5 + i * 0.13); },
    lose(t) { melody(t, [330, 262], 0.2, 0.4, 0.26); },
    push(t) { melody(t, [440, 440], 0.16, 0.25, 0.22); },
    fanfare(t) { melody(t, [523, 523, 523, 698, 880, 1047], 0.15, 0.5, 0.32); },
  };

  return {
    get on() { return on; },
    get state() { return ctx ? ctx.state : 'none'; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'på' : 'av'); } catch { /* privat läge */ }
    },
    play(name, delay = 0) {
      if (on && ctx && ctx.state === 'running') sounds[name](ctx.currentTime + 0.01 + delay);
    },
  };
})();
