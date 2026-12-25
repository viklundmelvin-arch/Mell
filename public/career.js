'use strict';
// Spelarens egen karriär: erfarenhet, nivå och troféer. Sparas bara i den här webbläsaren.
const Career = (() => {
  const KEY = 'blackjack-karriar';
  const TITLES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Black'];
  const TIER_FROM = [1, 5, 10, 15, 20, 25];
  // Passet: vad varje nivå låser upp. member = bara med medlemskap.
  const PASS = [
    { level: 2, kind: 'back', index: 1, name: 'Burgundy card back' },
    { level: 3, kind: 'frame', index: 3, name: 'Sapphire frame', member: true },
    { level: 4, kind: 'chair', index: 3, name: 'Burgundy velvet chair' },
    { level: 5, kind: 'frame', index: 1, name: 'Silver frame' },
    { level: 6, kind: 'back', index: 2, name: 'Emerald card back', member: true },
    { level: 8, kind: 'back', index: 3, name: 'Onyx card back' },
    { level: 9, kind: 'chair', index: 4, name: 'Ivory leather chair' },
    { level: 10, kind: 'frame', index: 2, name: 'Gold frame' },
    { level: 12, kind: 'frame', index: 4, name: 'Ruby frame', member: true },
    { level: 14, kind: 'chair', index: 5, name: 'Black and gold chair', member: true },
    { level: 16, kind: 'back', index: 4, name: 'Ivory card back', member: true },
    { level: 18, kind: 'frame', index: 5, name: 'Diamond frame' },
    { level: 20, kind: 'back', index: 5, name: 'Royal violet card back' },
    { level: 25, kind: 'frame', index: 6, name: 'Black frame' },
  ];
  const CLUBS = [
    { name: 'Guest', perks: ['Every game and every table', 'The free rewards in the pass'] },
    { name: 'Gold', perks: ['Member rewards in the pass', '25% more XP'] },
    { name: 'Black', perks: ['Everything in Gold', 'Double XP', 'The Black frame from day one'] },
  ];
  const BOOST = [1, 1.25, 2];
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
  const blank = { xp: 0, rounds: 0, won: 0, blackjacks: 0, streak: 0, best: 0, matches: 0, cups: 0, club: 0, back: 0, trophies: [] };
  let me = { ...blank };
  try {
    const old = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const k of Object.keys(blank)) {
      if (k === 'trophies') me.trophies = TROPHIES.map((t) => t.id).filter((id) => Array.isArray(old.trophies) && old.trophies.includes(id));
      else if (Number.isFinite(old[k]) && old[k] >= 0) me[k] = Math.floor(old[k]);
    }
    me.club = Math.min(2, me.club);
    me.back = Math.min(5, me.back);
  } catch { me = { ...blank }; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* privat läge */ } };

  // Nivå n kostar 100 + 25n poäng, så de första går fort
  function level(xp = me.xp) {
    let n = 1;
    let left = xp;
    while (left >= 100 + 25 * n) { left -= 100 + 25 * n; n++; }
    return { n, have: left, need: 100 + 25 * n, tier: TIER_FROM.findLastIndex((x) => n >= x), title: TITLES[TIER_FROM.findLastIndex((x) => n >= x)] };
  }

  // Allt utanför passet är fritt från början
  function has(kind, index) {
    if (kind === 'frame' && index === 6 && me.club === 2) return true;
    const item = PASS.find((x) => x.kind === kind && x.index === index);
    return !item || (level().n >= item.level && (!item.member || me.club > 0));
  }
  const lock = (kind, index) => { const x = PASS.find((i) => i.kind === kind && i.index === index); return x && !has(kind, index) ? `Level ${x.level}${x.member && !me.club ? ', members' : ''}` : ''; };

  // Räknar in det som hände och svarar med nya troféer och om nivån ökade
  function add(xp, ids) {
    const before = level().n;
    me.xp += Math.round(xp * BOOST[me.club]);
    const fresh = [...new Set(ids)].filter((id) => !me.trophies.includes(id));
    me.trophies.push(...fresh);
    save();
    return { trophies: TROPHIES.filter((t) => fresh.includes(t.id)), level: level().n > before ? level() : null, items: PASS.filter((x) => x.level > before && x.level <= level().n && has(x.kind, x.index)) };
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
  return {
    TROPHIES, PASS, CLUBS, TITLES, TIER_FROM, level, round, match, has, lock,
    join(club) { me.club = club; if (!has('back', me.back)) me.back = 0; save(); },
    wear(back) { if (has('back', back)) { me.back = back; save(); } },
    get stats() { return me; },
  };
})();
