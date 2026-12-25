'use strict';
// Dealerns röst. Använder rösterna som redan finns i webbläsaren, så inget skickas eller kostar något.
const Voice = (() => {
  const KEY = 'blackjack-rost';
  const synth = window.speechSynthesis;
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'av'; } catch { /* privat läge */ }
  const WOMEN = /female|zira|aria|jenny|samantha|sonia|libby|hazel|susan|karen|moira|victoria|google us english|ava|emma|michelle/i;
  const MEN = /\bmale|david|mark|guy|ryan|daniel|george|james|google uk english male|alex|fred|andrew|brian|christopher|eric/i;
  let voices = [];
  let missing = false; // webbläsaren har röster, men ingen som kan engelska
  const read = () => {
    const all = synth?.getVoices() || [];
    voices = all.filter((v) => /^en/i.test(v.lang));
    missing = all.length > 0 && !voices.length;
  };
  read();
  synth?.addEventListener?.('voiceschanged', read);
  const isMan = (v) => MEN.test(v.name) && !/female/i.test(v.name);
  function choose(woman) {
    const fits = voices.filter(woman ? (v) => WOMEN.test(v.name) && !isMan(v) : isMan);
    const nice = (v) => (/natural|online|premium|enhanced/i.test(v.name) ? 0 : /google/i.test(v.name) ? 1 : 2) + (/GB|US/i.test(v.lang) ? 0 : 3);
    return (fits.length ? fits : voices).slice().sort((a, b) => nice(a) - nice(b))[0];
  }
  let live = null; // sparas så att webbläsaren inte städar bort repliken mitt i
  let waiting = null;
  function quiet() {
    live = null;
    Music.duck(false);
    window.Play?.talk(0);
  }
  function start({ text, woman, seat, final }) {
    const u = new SpeechSynthesisUtterance(text.replace(/–/g, ' to ').replace(/(\d),(\d)/g, '$1$2'));
    const v = choose(woman);
    if (v) u.voice = v;
    u.lang = v?.lang || 'en-US';
    u.rate = final ? 0.92 : 1.04;
    // Tio dealers ska inte låta som en och samma
    u.pitch = (woman ? 1.04 : 0.86) + ((seat || 0) % 5) * 0.045;
    u.volume = 1;
    live = u;
    u.onstart = () => { Music.duck(true); window.Play?.talk(text.length * 75); };
    u.onend = u.onerror = () => {
      if (live !== u) return;
      quiet();
      const next = waiting;
      waiting = null;
      if (next && performance.now() - next.at < 2600) start(next);
    };
    synth.speak(u);
    setTimeout(() => { if (live === u) quiet(); }, 9000); // en del webbläsare glömmer säga till när repliken är slut
  }
  return {
    get on() { return on; },
    get able() { read(); return !!synth && !missing; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'på' : 'av'); } catch { /* privat läge */ }
      if (!on) this.stop();
    },
    stop() { waiting = null; synth?.cancel(); if (live) quiet(); },
    // now: avbryt det som sägs, annars väntar den senaste repliken på sin tur
    say(text, who = {}, { now = false } = {}) {
      if (!on || !Sound.on || !synth || missing || !text || document.hidden || Sound.state !== 'running') return;
      const line = { text, ...who, at: performance.now() };
      if (live && !now) { waiting = line; return; }
      if (live) { waiting = null; live = null; synth.cancel(); }
      start(line);
    },
  };
})();
