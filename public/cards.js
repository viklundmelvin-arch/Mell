'use strict';
// Kortens framsidor: valörer med rätt antal symboler, och tecknade knektar, damer och kungar.
const CardArt = (() => {
  const L = 22, M = 50, R = 78;
  const PIPS = {
    2: [[M, 10], [M, 90]], 3: [[M, 10], [M, 50], [M, 90]], 4: [[L, 10], [R, 10], [L, 90], [R, 90]],
    5: [[L, 10], [R, 10], [M, 50], [L, 90], [R, 90]], 6: [[L, 10], [R, 10], [L, 50], [R, 50], [L, 90], [R, 90]],
    7: [[L, 10], [R, 10], [M, 30], [L, 50], [R, 50], [L, 90], [R, 90]],
    8: [[L, 10], [R, 10], [M, 30], [L, 50], [R, 50], [M, 70], [L, 90], [R, 90]],
    9: [[L, 10], [R, 10], [L, 37], [R, 37], [M, 50], [L, 63], [R, 63], [L, 90], [R, 90]],
    10: [[L, 10], [R, 10], [M, 23], [L, 37], [R, 37], [L, 63], [R, 63], [M, 77], [L, 90], [R, 90]],
  };
  const skin = '#F1D3AE';
  const gold = '#D6A43C';
  const face = `<path d="M22 14h16v11a8 9 0 0 1-16 0z" fill="${skin}"/><path d="M26 20h1.6M32.4 20H34" stroke="#1B2234" stroke-width="1.6" stroke-linecap="round"/><path d="M30 20.5v4h1.4" fill="none" stroke="#B98A5C" stroke-width=".8"/>`;
  const robe = (c) => `<path d="M5 46q1-13 16-15l9 6 9-6q15 2 16 15z" fill="${c}"/><path d="M21 31l9 6 9-6 2.5 1.2L30 42l-11.5-9.8z" fill="${gold}"/><path d="M28 41h4v5h-4zM11 40l3-6M49 40l-3-6M8 46l2-4M52 46l-2-4" stroke="${gold}" stroke-width="1.4" fill="${gold}"/>`;
  const HEAD = {
    K: (c) => `<path d="M20 14q-2 12 2 16h16q4-4 2-16z" fill="#5B3A1E"/>${face}<path d="M22 23q4 2.5 8 1 4 1.5 8-1v5q-3 8-8 8t-8-8z" fill="#5B3A1E"/><path d="M27.5 26.5h5" stroke="#B4442F" stroke-width="1.2"/><path d="M19 14.5L17 4l6.5 5L30 1.5 36.5 9 43 4l-2 10.5z" fill="${gold}"/><path d="M19 12h22v3H19z" fill="${c}"/>`,
    Q: (c) => `<path d="M19 12q-5 14 0 22h22q5-8 0-22z" fill="#7A4A1D"/>${face}<path d="M28 26.5q2 1.6 4 0" stroke="#B4263A" stroke-width="1.7" fill="none" stroke-linecap="round"/><path d="M19 14q11-6 22 0L40 6l-5 3.5L30 3l-5 6.5L20 6z" fill="${gold}"/><circle cx="30" cy="9.5" r="1.6" fill="${c}"/><circle cx="30" cy="38" r="1.8" fill="#fff"/>`,
    J: (c) => `<path d="M20 12q-2 12 0 17h20q2-5 0-17z" fill="#A8712E"/>${face}<path d="M28 26.5h4" stroke="#B4442F" stroke-width="1.3" stroke-linecap="round"/><path d="M17 14q-1-9 13-9t13 9q-13-4-26 0z" fill="${c}"/><path d="M18 13.5q12-4 24 0" stroke="${gold}" stroke-width="2" fill="none"/><path d="M39 9q9-1 9-8-9 0-11 6z" fill="${gold}"/>`,
  };
  // Bara fasta texter från den här filen hamnar i SVG:n
  function court(rank, red) {
    const c = red ? '#9F1530' : '#17306E';
    const half = robe(c) + HEAD[rank](c);
    return `<svg viewBox="0 0 60 92" aria-hidden="true"><rect x="1" y="1" width="58" height="90" rx="3" fill="#FBF3DF" stroke="${gold}" stroke-width="1.5"/><g>${half}</g><g transform="rotate(180 30 46)">${half}</g><path d="M4 46h52" stroke="${gold}" stroke-width="1.6"/></svg>`;
  }
  return { PIPS, court };
})();
