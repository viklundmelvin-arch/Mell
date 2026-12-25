'use strict';
// Spelarens egen karriär: erfarenhet, nivå och troféer. Sparas bara i den här webbläsaren.
const Career = (() => {
  const KEY = 'blackjack-karriar';
  const TITLES = ['Newcomer', 'Regular', 'Card shark', 'High roller', 'VIP', 'Legend'];
  const TROPHIES = [
    ['first', '🥂', 'First win', 'Win a hand'],
    ['natural', '🂡', 'Natural', 'Get a blackjack'],
    ['streak3', '🔥', 'Hot streak', 'Win 3 rounds in a row'],
    ['streak5', '☄️', 'Unstoppable', 'Win 5 rounds in a row'],
    ['double', '⚡', 'Double trouble', 'Win a doubled hand'],
    ['split', '✌️', 'Split decision', 'Win both hands after a split'],
    ['five', '🖐️', 'Five fingers', 'Win with 5 cards or more'],
    ['pair', '👯', 'Perfect match', 'Hit Perfect Pairs'],
    ['long', '🎯', 'Long shot', 'Hit a side bet at 25:1 or more'],
    ['bank', '🎩', 'The house', 'Win a round as the dealer'],
    ['high', '💎', 'High society', 'Win a round at High roller or above'],
    ['match', '🏅', 'Match winner', 'Win a match'],
    ['cup', '🏆', 'Champion', 'Win a tournament'],
    ['hundred', '💯', 'Part of the furniture', 'Play 100 rounds'],
  ].map(([id, icon, name, how]) => ({ id, icon, name, how }));
  const blank = { xp: 0, rounds: 0, won: 0, blackjacks: 0, streak: 0, best: 0, matches: 0, cups: 0, trophies: [] };
  let me = { ...blank };
  try {
    const old = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const k of Object.keys(blank)) {
      if (k === 'trophies') me.trophies = TROPHIES.map((t) => t.id).filter((id) => Array.isArray(old.trophies) && old.trophies.includes(id));
      else if (Number.isFinite(old[k]) && old[k] >= 0) me[k] = Math.floor(old[k]);
    }
  } catch { me = { ...blank }; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* privat läge */ } };

  // Nivå n kostar 100 + 25n poäng, så de första går fort
  function level(xp = me.xp) {
    let n = 1;
    let left = xp;
    while (left >= 100 + 25 * n) { left -= 100 + 25 * n; n++; }
    return { n, have: left, need: 100 + 25 * n, title: TITLES[Math.min(TITLES.length - 1, Math.floor(n / 5))] };
  }

  // Räknar in det som hände och svarar med nya troféer och om nivån ökade
  function add(xp, ids) {
    const before = level().n;
    me.xp += xp;
    const fresh = [...new Set(ids)].filter((id) => !me.trophies.includes(id));
    me.trophies.push(...fresh);
    save();
    return { trophies: TROPHIES.filter((t) => fresh.includes(t.id)), level: level().n > before ? level() : null };
  }
  function round(state) {
    const p = state.players.find((x) => x.id === state.you);
    const bank = state.bankId === state.you;
    if (!p?.playing || (!bank && !p.hands.length)) return null;
    const net = p.roundNet;
    const good = (h) => ['win', 'blackjack'].includes(h.result?.outcome);
    const wins = p.hands.filter(good);
    me.rounds++;
    if (net > 0) { me.won++; me.streak++; me.best = Math.max(me.best, me.streak); } else if (net < 0) me.streak = 0;
    const bj = wins.some((h) => h.result.outcome === 'blackjack');
    if (bj) me.blackjacks++;
    const side = (p.sideResults || []).filter((x) => x.net > 0);
    const won = {
      first: wins.length > 0, natural: p.hands.some((h) => h.blackjack), streak3: me.streak >= 3, streak5: me.streak >= 5,
      double: wins.some((h) => h.doubled), split: p.hands.length > 1 && wins.length === p.hands.length, five: wins.some((h) => h.cards.length >= 5),
      pair: side.some((x) => x.type === 'pairs'), long: side.some((x) => x.odds >= 25), bank: bank && net > 0,
      high: net > 0 && state.stakes.min >= 1000, hundred: me.rounds >= 100,
    };
    return add(10 + (net > 0 ? 15 : 0) + (bj ? 25 : 0), Object.keys(won).filter((k) => won[k]));
  }
  function match(state, cup) {
    const p = state.standings.find((x) => x.id === state.you);
    if (!p || p.place !== 1 || (!cup && p.out) || state.standings.length < 2) return null;
    me.matches++;
    if (cup) me.cups++;
    return add(cup ? 250 : 100, cup ? ['match', 'cup'] : ['match']);
  }
  return { TROPHIES, level, round, match, get stats() { return me; } };
})();
