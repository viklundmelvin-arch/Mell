'use strict';
// Dealerns röst: fyra inspelade röster (skapade med ElevenLabs). Varje röst är en enda ljudfil med korta repliker
// efter varandra, och repliker.json säger var varje replik börjar och hur lång den är.
// Meningarna pusslas ihop av replikerna. En mening som inte går att säga, till exempel med ett spelarnamn, hoppas över.
const Voice = (() => {
  const KEY = 'blackjack-rost';
  // En röst per dealer, i samma ordning som i portrait.js. En spelare som är dealer får den första.
  const CAST = ['lord', 'klara', 'maja', 'sten', 'klara', 'sten', 'maja', 'lord', 'klara', 'lord'];
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'av'; } catch { /* privat läge */ }
  let table = null;
  let index = null;
  const tapes = new Map(); // de två senaste rösterna ligger kvar i minnet
  let chain = null; // filter och mätare som alla repliker går genom
  let live = null;
  let waiting = null;
  const castOf = (who) => CAST[who?.seat] || 'lord';

  const words = (text) => text.toLowerCase().replace(/(\d)[,\s](?=\d{3})/g, '$1').replace(/twenty-one/g, '21').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  // "Box number 4: 16. Hit or stand?" → [box number 4, 16, hit or stand] med paus efter varje mening
  function parse(text, clips) {
    const said = [];
    const list = text.split(/[.!?:]+(?:\s|$)/).map(words).filter(Boolean);
    for (let at = 0; at < list.length; at++) {
      // Vissa fraser är inspelade i ett svep över flera meningar
      const whole = [3, 2].find((n) => at + n <= list.length && clips[list.slice(at, at + n).join(' ')]);
      if (whole) { said.push({ k: list.slice(at, at + whole).join(' '), rest: 0.16 }); at += whole - 1; continue; }
      const w = list[at].split(' ');
      const found = [];
      let i = 0;
      while (i < w.length) {
        let n = w.length - i;
        while (n && !clips[w.slice(i, i + n).join(' ')]) n--;
        if (!n) break;
        found.push(w.slice(i, i + n).join(' '));
        i += n;
      }
      if (i < w.length || !found.length) continue;
      found.forEach((k, j) => said.push({ k, rest: j === found.length - 1 ? 0.16 : 0.01 }));
    }
    return said;
  }
  function load(name) {
    if (tapes.has(name)) { const t = tapes.get(name); tapes.delete(name); tapes.set(name, t); return t; }
    const { ctx } = Sound.graph;
    index ||= fetch('ljud/rost/repliker.json').then((r) => r.json()).then((j) => { table = j; });
    const tape = Promise.all([
      index,
      fetch(`ljud/rost/${name}.mp3`).then((r) => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))),
    ]).then(([, buffer]) => buffer);
    tape.catch(() => { tapes.delete(name); if (!table) index = null; });
    tapes.set(name, tape);
    if (tapes.size > 2) tapes.delete(tapes.keys().next().value);
    return tape;
  }
  function setup(ctx, out) {
    const warm = ctx.createBiquadFilter(); warm.type = 'lowshelf'; warm.frequency.value = 220; warm.gain.value = 2.5;
    const soft = ctx.createBiquadFilter(); soft.type = 'highshelf'; soft.frequency.value = 5500; soft.gain.value = -3.5;
    const gain = ctx.createGain(); gain.gain.value = 1.25;
    const meter = ctx.createAnalyser(); meter.fftSize = 512;
    warm.connect(soft); soft.connect(gain); gain.connect(out); gain.connect(meter);
    chain = { in: warm, meter, data: new Float32Array(512) };
  }
  function quiet() {
    live = null;
    Music.duck(false);
  }
  function stopLive() {
    if (!live) return;
    clearTimeout(live.end);
    for (const [s, g] of live.nodes) {
      try { g.gain.setTargetAtTime(0, Sound.graph.ctx.currentTime, 0.02); s.stop(Sound.graph.ctx.currentTime + 0.1); } catch { /* redan slut */ }
    }
    quiet();
  }
  async function start(line) {
    const { ctx, out } = Sound.graph;
    if (!chain) setup(ctx, out);
    const mine = { nodes: [], end: 0 };
    live = mine;
    const name = castOf(line);
    let tape;
    try { tape = await load(name); } catch { if (live === mine) next(); return; }
    if (live !== mine) return;
    const clips = table[name];
    const said = parse(line.text, clips);
    // Har rösten tagit för lång tid att hämta är repliken gammal
    if (!said.length || performance.now() - line.at > 3000 || !on || !Sound.on) { next(); return; }
    let t = ctx.currentTime + 0.03;
    for (const { k, rest } of said) {
      const [from, length] = clips[k];
      const s = ctx.createBufferSource(); const g = ctx.createGain();
      s.buffer = tape; s.connect(g); g.connect(chain.in);
      s.start(t, from, length);
      mine.nodes.push([s, g]);
      t += length + rest;
    }
    Music.duck(true);
    mine.end = setTimeout(() => { if (live === mine) next(); }, (t - ctx.currentTime) * 1000);
  }
  function next() {
    quiet();
    const line = waiting;
    waiting = null;
    if (line && performance.now() - line.at < 2600) start(line);
  }
  return {
    get on() { return on; },
    get able() { return !!(window.AudioContext || window.webkitAudioContext); },
    // Hur öppen munnen ska vara just nu, 0–1
    get level() {
      if (!live?.nodes.length || !chain) return 0;
      chain.meter.getFloatTimeDomainData(chain.data);
      let sum = 0;
      for (const v of chain.data) sum += v * v;
      return Math.min(1, Math.sqrt(sum / chain.data.length) * 4);
    },
    parse: (text, who) => (table ? parse(text, table[castOf(who)]) : null),
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'på' : 'av'); } catch { /* privat läge */ }
      if (!on) this.stop();
    },
    // Hämta rösten i förväg, så att den första repliken kommer i tid
    ready(who) { if (on && Sound.on && Sound.graph) load(castOf(who)).catch(() => {}); },
    stop() { waiting = null; stopLive(); },
    // now: avbryt det som sägs, annars väntar den senaste repliken på sin tur
    say(text, who = {}, { now = false } = {}) {
      if (!on || !Sound.on || !text || document.hidden || Sound.state !== 'running') return;
      const line = { text, ...who, at: performance.now() };
      if (live && !now) { waiting = line; return; }
      waiting = null;
      stopLive();
      start(line);
    },
  };
})();
