'use strict';
// Grundstrategin för bordets regler: sex lekar, dealern stannar på alla 17, dubbla efter split.
// Används både av tipsen i webbläsaren och av datorspelarna på servern.
const Strategy = (() => {
  // hand: { value, soft, rank } där rank bara behövs för par. up: dealerns öppna kort som 2–11.
  function best(hand, up, actions) {
    const can = (a) => actions.includes(a);
    const { value, soft, rank } = hand;
    if (can('split')) {
      const split = {
        A: true, 8: true, 9: up <= 9 && up !== 7, 7: up <= 7, 6: up <= 6, 4: up === 5 || up === 6, 3: up <= 7, 2: up <= 7,
      }[rank];
      if (split) return 'split';
    }
    if (soft) {
      const from = { 18: 3, 17: 3, 16: 4, 15: 4, 14: 5, 13: 5 }[value];
      if (from && up >= from && up <= 6 && can('double')) return 'double';
      if (value >= 19) return 'stand';
      return value === 18 && up <= 8 ? 'stand' : 'hit';
    }
    if (value >= 17) return 'stand';
    if (value >= 13) return up <= 6 ? 'stand' : 'hit';
    if (value === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
    const double = (value === 11 && up <= 10) || (value === 10 && up <= 9) || (value === 9 && up >= 3 && up <= 6);
    return double && can('double') ? 'double' : 'hit';
  }
  return { best };
})();
if (typeof module !== 'undefined') module.exports = Strategy;
