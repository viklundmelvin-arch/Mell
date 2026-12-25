'use strict';
// Avatarer ritade som SVG. En avatar är bara små heltal, så servern kan kontrollera den helt.
(function (root) {
  const SKIN = ['#FFE0C7', '#F6C9A0', '#E0A878', '#C08552', '#8D5A36', '#5A3822'];
  const HAIR = ['#1B1512', '#4A2E1C', '#8A5A2B', '#D9A441', '#F1DC9B', '#B5401F', '#9AA3AE', '#E85D9E', '#3B82F6', '#22A06B'];
  const CLOTH = ['#18181B', '#F4F6FB', '#B91C1C', '#1D4ED8', '#0F766E', '#6D28D9', '#D97706', '#DB2777', '#4D7C0F', '#475569'];
  const BG = ['#1D4ED8', '#B91C1C', '#0F766E', '#6D28D9', '#B45309', '#BE185D', '#334155', '#15803D', '#0E7490', '#A16207'];
  // Stolar och ramar låses upp i passet. De tre första stolarna är fria.
  const CHAIR = ['#8A4B22', '#1E3A72', '#0F5B43', '#7A1530', '#E4D9C3', '#15151A'];
  const PARTS = [
    { key: 'skin', label: 'Skin', count: SKIN.length, colors: SKIN },
    { key: 'hair', label: 'Hair', count: 10 },
    { key: 'hairColor', label: 'Hair color', count: HAIR.length, colors: HAIR },
    { key: 'eyes', label: 'Eyes', count: 6 },
    { key: 'mouth', label: 'Mouth', count: 6 },
    { key: 'beard', label: 'Beard', count: 5 },
    { key: 'glasses', label: 'Glasses', count: 5 },
    { key: 'hat', label: 'Hat', count: 7 },
    { key: 'clothes', label: 'Clothes', count: 6 },
    { key: 'clothColor', label: 'Clothes color', count: CLOTH.length, colors: CLOTH },
    { key: 'extra', label: 'Details', count: 6 },
    { key: 'bg', label: 'Your color', count: BG.length, colors: BG },
    { key: 'chair', label: 'Chair', count: CHAIR.length, colors: CHAIR },
    { key: 'frame', label: 'Frame', count: 7 },
  ];

  const clean = (raw) => Object.fromEntries(PARTS.map(({ key, count }) => {
    const v = raw && typeof raw === 'object' ? raw[key] : 0;
    return [key, Number.isInteger(v) && v >= 0 && v < count ? v : 0];
  }));
  const random = (rnd = Math.random) => {
    const a = Object.fromEntries(PARTS.map(({ key, count }) => [key, Math.floor(rnd() * count)]));
    if (rnd() < 0.6) a.beard = 0;
    if (rnd() < 0.6) a.glasses = 0;
    if (rnd() < 0.6) a.hat = 0;
    a.chair %= 3;
    a.frame = 0;
    return a;
  };
  const chair = (a) => CHAIR[clean(a).chair];
  const color = (a) => BG[clean(a).bg];

  function svg(raw) {
    const a = clean(raw);
    const skin = SKIN[a.skin];
    const h = HAIR[a.hairColor];
    const c = CLOTH[a.clothColor];
    const ink = '#1B1512';
    const top = `<path d="M26 43Q23 14 50 14Q77 14 74 43Q69 28 50 28Q31 28 26 43Z" fill="${h}"/>`;
    const covered = a.hat > 0 && a.hat !== 3;
    const back = [
      '', '', '', '', `<path d="M23 42Q20 11 50 11Q80 11 77 42L80 78Q68 82 65 70H35Q32 82 20 78Z" fill="${h}"/>`,
      covered ? '' : `<circle cx="50" cy="10" r="9" fill="${h}"/>`, '', `<circle cx="50" cy="33" r="${covered ? 27 : 32}" fill="${h}"/>`,
      `<path d="M23 42Q20 12 50 12Q80 12 77 42V62Q70 66 66 60H34Q30 66 23 62Z" fill="${h}"/>`,
      `<path d="M66 20Q92 24 84 58Q82 70 88 74Q74 76 74 60Q76 40 66 30Z" fill="${h}"/>`,
    ][a.hair];
    const front = [
      '', top, `<path d="M26 45Q21 13 53 12Q81 15 74 45Q71 31 60 25Q45 35 27 33Z" fill="${h}"/>`,
      [[30, 30], [36, 21], [45, 16], [55, 16], [64, 21], [70, 30]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8.5" fill="${h}"/>`).join(''),
      top, top, `<path d="M26 40L24 22L33 25L36 11L45 19L53 7L59 19L69 11L69 25L77 22L74 40Q66 28 50 28Q34 28 26 40Z" fill="${h}"/>`,
      `<path d="M28 38Q30 20 50 20Q70 20 72 38Q62 27 50 27Q38 27 28 38Z" fill="${h}"/>`,
      `<path d="M27 42Q25 17 50 16Q75 17 73 42L71 35Q50 31 29 35Z" fill="${h}"/>`, top,
    ][a.hair];
    const eye = (x) => [
      `<circle cx="${x}" cy="45" r="2.8" fill="${ink}"/>`,
      `<ellipse cx="${x}" cy="45" rx="4.6" ry="5" fill="#fff"/><circle cx="${x}" cy="45.6" r="2.7" fill="${ink}"/>`,
      x < 50 ? `<circle cx="${x}" cy="45" r="2.8" fill="${ink}"/>` : `<path d="M${x - 4} 46Q${x} 42 ${x + 4} 46" class="l"/>`,
      `<path d="M${x - 4} 45H${x + 4}" class="l"/><path d="M${x - 3} 46A3 3 0 0 0 ${x + 3} 46Z" fill="${ink}"/>`,
      `<path d="M${x - 4} 47Q${x} 41 ${x + 4} 47" class="l"/>`,
      `<ellipse cx="${x}" cy="45" rx="4.6" ry="4.4" fill="#fff"/><circle cx="${x}" cy="45" r="2.8" fill="#2563EB"/><circle cx="${x}" cy="45" r="1.3" fill="${ink}"/><path d="M${x - 5} 42L${x - 7} 40M${x + 5} 42L${x + 7} 40" class="l t"/>`,
    ][a.eyes];
    const mouth = [
      '<path d="M42 57Q50 64 58 57" class="l"/>',
      '<path d="M40 56H60Q58 66 50 66Q42 66 40 56Z" fill="#7F1D1D"/><path d="M41.500 57H58.500V59.500H41.500Z" fill="#fff"/>',
      '<path d="M43 59H57" class="l"/>', '<path d="M43 60Q53 61 58 55" class="l"/>',
      '<ellipse cx="50" cy="60" rx="3.600" ry="4.400" fill="#7F1D1D"/>',
      '<path d="M42 58Q46 54 50 57Q54 54 58 58Q50 66 42 58Z" fill="#C2314B"/>',
    ][a.mouth];
    const beard = [
      '', `<path d="M28 50Q30 71 50 71Q70 71 72 50Q66 55 50 53Q34 55 28 50Z" fill="${h}" opacity=".3"/>`,
      `<path d="M27 47Q27 76 50 76Q73 76 73 47Q68 55 59 53Q50 50 41 53Q32 55 27 47Z" fill="${h}"/>`,
      `<path d="M37 56Q43 50 50 53Q57 50 63 56Q56 58 50 56Q44 58 37 56Z" fill="${h}"/>`,
      `<path d="M44 65Q50 62 56 65L50 77Z" fill="${h}"/>`,
    ][a.beard];
    const glasses = [
      '', '<g fill="none" stroke="#1B1512" stroke-width="2"><circle cx="41" cy="45" r="7.500"/><circle cx="59" cy="45" r="7.500"/><path d="M48.500 45H51.500"/></g>',
      '<path d="M31 40H69L67 49Q60 54 53 48L50 45L47 48Q40 54 33 49Z" fill="#0B0F19"/><path d="M35 42L41 42L37 48Z" fill="#fff" opacity=".35"/>',
      '<g fill="rgb(255 255 255 / .25)" stroke="#B91C1C" stroke-width="2.400"><rect x="33" y="39" width="15" height="12" rx="2"/><rect x="52" y="39" width="15" height="12" rx="2"/><path d="M48 44H52"/></g>',
      '<circle cx="59" cy="45" r="8" fill="rgb(255 255 255 / .2)" stroke="#F2C14E" stroke-width="2.200"/><path d="M66 50Q72 62 66 74" fill="none" stroke="#F2C14E" stroke-width="1.200"/>',
    ][a.glasses];
    const hat = [
      '', `<path d="M25 31Q26 9 50 9Q74 9 75 31Z" fill="${c}" stroke="#0004"/><path d="M50 27Q84 25 92 34Q74 33 50 33Z" fill="${c}" stroke="#0004"/>`,
      '<path d="M32 27L36 7Q50 12 64 7L68 27Z" fill="#292524"/><path d="M31 22H69V28H31Z" fill="#B91C1C"/><ellipse cx="50" cy="29" rx="35" ry="5.500" fill="#292524"/>',
      '<path d="M30 26L27 5L39 15L50 2L61 15L73 5L70 26Z" fill="#F2C14E" stroke="#B7852A"/><circle cx="50" cy="19" r="3" fill="#B91C1C"/><circle cx="38" cy="20" r="2" fill="#1D4ED8"/><circle cx="62" cy="20" r="2" fill="#1D4ED8"/>',
      `<path d="M25 32Q24 7 50 7Q76 7 75 32Z" fill="${c}" stroke="#0004"/><path d="M23 27H77V35H23Z" fill="${c}" stroke="#0005"/><circle cx="50" cy="6" r="5" fill="#fff"/>`,
      '<path d="M25 30Q50 20 75 30V34Q50 25 25 34Z" fill="#14532D"/><path d="M24 32Q50 22 76 32L83 39Q50 28 17 39Z" fill="#22C55E" opacity=".75"/>',
      '<path d="M34 25V-2H66V25Z" fill="#111"/><path d="M34 18H66V24H34Z" fill="#6D28D9"/><ellipse cx="50" cy="26" rx="29" ry="4.500" fill="#111"/>',
    ][a.hat];
    const body = `<path d="M12 101Q14 75 50 73Q86 75 88 101Z" fill="${a.clothes === 2 ? '#111827' : c}"/>`;
    const clothes = [
      `<path d="M39 74Q50 84 61 74" fill="${skin}"/>`,
      '<path d="M38 74L50 88L62 74L58 72H42Z" fill="#fff"/><path d="M47.500 82H52.500L55 101H45Z" fill="#B91C1C"/>',
      '<path d="M39 74L50 101L61 74Z" fill="#fff"/><path d="M50 81L41 76V87ZM50 81L59 76V87Z" fill="#B91C1C"/><circle cx="50" cy="81.500" r="2" fill="#7F1D1D"/>',
      '<path d="M32 77Q50 95 68 77Q60 71 50 72Q40 71 32 77Z" fill="#0003"/><path d="M44 84V95M56 84V95" stroke="#fff" stroke-width="1.600"/>',
      `<path d="M34 75Q50 98 66 75Z" fill="${skin}"/><path d="M38 77Q50 92 62 77" fill="none" stroke="#F2C14E" stroke-width="2"/><circle cx="50" cy="86" r="2.600" fill="#F2C14E"/>`,
      '<path d="M36 74L44 101H24L28 76ZM64 74L56 101H76L72 76Z" fill="#0004"/><path d="M41 75L50 86L59 75Z" fill="#fff"/>',
    ][a.clothes];
    const extra = [
      '', '<circle cx="26" cy="54" r="2.200" fill="#F2C14E"/><circle cx="74" cy="54" r="2.200" fill="#F2C14E"/>',
      '<path d="M24 44Q22 8 50 8Q78 8 76 44" fill="none" stroke="#334155" stroke-width="4"/><rect x="19" y="39" width="9" height="15" rx="4" fill="#3B82F6"/><rect x="72" y="39" width="9" height="15" rx="4" fill="#3B82F6"/>',
      '<ellipse cx="34" cy="54" rx="4.500" ry="2.600" fill="#F43F5E" opacity=".45"/><ellipse cx="66" cy="54" rx="4.500" ry="2.600" fill="#F43F5E" opacity=".45"/>',
      '<path d="M64 34L69 53M63 40L69 38M65 46L71 44" stroke="#9F1239" stroke-width="1.500" opacity=".7"/>',
      [[36, 52], [40, 54], [33, 55], [64, 52], [60, 54], [67, 55]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1" fill="#7C4A26" opacity=".7"/>`).join(''),
    ][a.extra];
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><style>.l{fill:none;stroke:#1B1512;stroke-width:2.4;stroke-linecap:round}.t{stroke-width:1.4}</style><rect width="100" height="100" fill="${BG[a.bg]}"/><circle cx="50" cy="38" r="46" fill="#fff" opacity=".1"/>${back}${body}<path d="M42 60H58V75Q50 82 42 75Z" fill="${skin}"/><path d="M42 66Q50 73 58 66V70Q50 77 42 70Z" fill="#0002"/><circle cx="26.500" cy="47" r="5" fill="${skin}"/><circle cx="73.500" cy="47" r="5" fill="${skin}"/><path d="M27 41Q27 19 50 19Q73 19 73 41Q73 70 50 70Q27 70 27 41Z" fill="${skin}"/>${clothes}${beard}${mouth}<path d="M50 48L48.500 53H51.500" class="l t" opacity=".5"/>${eye(41)}${eye(59)}<path d="M36 38Q41 35 45 37.500M55 37.500Q59 35 64 38" class="l"/>${covered ? '' : front}${extra}${glasses}${hat}</svg>`;
  }

  const api = { PARTS, clean, random, color, chair, svg };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Avatar = api;
})(globalThis);
