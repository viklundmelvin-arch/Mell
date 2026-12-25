'use strict';
// Målade porträtt av husets dealers, i samma ordning som HOUSE_DEALERS på servern.
// Ljuset kommer uppifrån vänster, som från lampan över bordet.
(function (root) {
  const PEOPLE = [
    { skin: ['#F1CDB0', '#D9A27F', '#9A5F43'], hair: ['#8E8E92', '#4E4E54', '#C9C9CE'], cut: 'side', eye: '#5E7F96', lip: ['#B97463', '#CF8E7B'], beard: 1, age: 1, brow: 1.25 },
    { skin: ['#E3B48C', '#C48A5E', '#80502F'], hair: ['#1D1310', '#0A0605', '#4A332A'], cut: 'long', eye: '#5A3A1E', lip: ['#9C3A44', '#BE5560'], woman: 1 },
    { skin: ['#F4D2B8', '#DFAA88', '#A56A4C'], hair: ['#5B3520', '#2E190E', '#8E5B38'], cut: 'bun', eye: '#6B7A3E', lip: ['#B04A55', '#CF6C74'], woman: 1 },
    { skin: ['#9A6542', '#74462A', '#3E2113'], hair: ['#120D0B', '#050303', '#2D221D'], cut: 'fade', eye: '#3A2212', lip: ['#7A443A', '#99604F'], stubble: 1, brow: 1.2 },
    { skin: ['#F8DCC6', '#E8B899', '#B07A5C'], hair: ['#D8B26A', '#9A7434', '#F6DE9F'], cut: 'bob', eye: '#5B8FB4', lip: ['#B8323F', '#D65661'], woman: 1 },
    { skin: ['#E6BB95', '#C99168', '#855236'], hair: ['#241812', '#0D0807', '#55402F'], cut: 'slick', eye: '#5C3D20', lip: ['#A5665A', '#C08071'], stubble: 1, brow: 1.3 },
    { skin: ['#8A5636', '#683C22', '#371C0F'], hair: ['#1A110D', '#080504', '#46301F'], cut: 'curls', eye: '#3F2614', lip: ['#8A2F3C', '#A84B55'], woman: 1 },
    { skin: ['#F6D3BC', '#E3A98A', '#A8664A'], hair: ['#A3532A', '#642D13', '#D98A54'], cut: 'side', eye: '#4F8A7A', lip: ['#B76D5F', '#CC8878'], beard: 1 },
    { skin: ['#EFC7A4', '#D59B73', '#935D3E'], hair: ['#6E2B1B', '#3A120A', '#A95236'], cut: 'long', eye: '#4D7A54', lip: ['#A92D3C', '#CB4F5C'], woman: 1 },
    { skin: ['#EBC19C', '#CF976F', '#8D5A3C'], hair: ['#B9B6B0', '#77746F', '#E8E5DF'], cut: 'slick', eye: '#6A5A3C', lip: ['#AD6C5E', '#C48575'], age: 1, glasses: 1, brow: 1.1 },
  ];
  const HEAD = 'M64 84C62 50 80 35 100 35C120 35 138 50 136 84C135.500 104 130 119 121 131C114 140 107 145 100 145C93 145 86 140 79 131C70 119 64.500 104 64 84Z';
  const SLIM = 'M65 84C63 50 81 35 100 35C119 35 137 50 135 84C134 104 127 118 117 130C111 138 106 142 100 142C94 142 89 138 83 130C73 118 66 104 65 84Z';

  // body: hela dealern från midjan och upp, utan bakgrund, för 3D-bordet.
  // face: något annat i stället för huvudet, till exempel en spelares avatar.
  function svg(index, { body = false, blink = false, talk = false, face = '' } = {}) {
    const p = PEOPLE[index] || PEOPLE[0];
    const id = `pt${index}`;
    let seed = index * 977 + 13;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const f = (n) => n.toFixed(1);
    const [hi, mid, lo] = p.skin;
    const [h, hd, hl] = p.hair;
    const head = p.woman ? SLIM : HEAD;
    // Hårstrån: samma båge flera gånger med små avvikelser
    const strands = (n, make) => Array.from({ length: n }, (_, i) => `<path d="${make((i + 0.5) / n, rnd)}" stroke="${[hd, h, hl][Math.floor(rnd() * 3)]}" stroke-width="${f(0.5 + rnd() * 0.9)}" opacity="${f(0.35 + rnd() * 0.5)}"/>`).join('');
    const g = (body) => `<g fill="none" stroke-linecap="round">${body}</g>`;

    const back = {
      long: `<path d="M58 88C52 38 76 22 100 22C126 22 148 40 142 90C142 124 152 150 150 186C128 196 72 196 50 186C48 152 58 122 58 88Z" fill="url(#${id}h)"/>${g(strands(46, (t, r) => { const s = t < 0.5 ? -1 : 1; const k = Math.abs(t - 0.5) * 2; return `M${f(100 + s * (4 + k * 30))} ${f(25 + k * 14)}C${f(100 + s * (34 + k * 12))} ${f(60 + r() * 10)} ${f(100 + s * (32 + k * 14))} ${f(120 + r() * 14)} ${f(100 + s * (26 + k * 24 + r() * 5))} ${f(180 + r() * 8)}`; }))}`,
      bob: `<path d="M57 92C50 40 74 23 100 23C126 23 150 40 143 92C145 116 145 130 138 142C124 150 76 150 62 142C55 130 55 116 57 92Z" fill="url(#${id}h)"/>${g(strands(40, (t, r) => { const s = t < 0.5 ? -1 : 1; const k = Math.abs(t - 0.5) * 2; return `M${f(100 + s * (3 + k * 28))} ${f(25 + k * 14)}C${f(100 + s * (36 + k * 10))} ${f(58 + r() * 10)} ${f(100 + s * (38 + k * 9))} 106 ${f(100 + s * (24 + k * 16))} ${f(143 + r() * 5)}`; }))}`,
      bun: `<ellipse cx="100" cy="20" rx="19" ry="15" fill="url(#${id}h)"/>${g(strands(14, (t) => `M${f(83 + t * 34)} 26C${f(80 + t * 38)} 12 ${f(96 + t * 10)} 6 ${f(108 + t * 6)} 12`))}<path d="M62 88C58 44 78 27 100 27C122 27 142 44 138 88L130 100H70Z" fill="${hd}"/>`,
      curls: Array.from({ length: 74 }, () => { const a = rnd() * Math.PI * 1.36 - Math.PI * 1.18; const d = 38 + rnd() * 17; return `<circle cx="${f(100 + Math.cos(a) * d)}" cy="${f(76 + Math.sin(a) * d * 1.08)}" r="${f(6 + rnd() * 5)}" fill="${[hd, h, h, hd][Math.floor(rnd() * 4)]}" stroke="${hl}" stroke-width=".5" stroke-opacity=".35"/>`; }).join(''),
    }[p.cut] || '';
    const front = {
      long: `<path d="M63 92C59 54 74 32 101 32C128 32 141 54 137 92C134 72 126 56 108 45C98 58 74 62 63 92Z" fill="url(#${id}h)"/>${g(strands(30, (t, r) => (t < 0.6 ? `M${f(107 - t * 12)} ${f(36 + t * 8)}C${f(92 - t * 22)} ${f(48 + t * 8)} ${f(76 - t * 8)} ${f(58 + t * 8)} ${f(64 + r() * 3)} ${f(84 + r() * 12)}` : `M${f(106 + (t - 0.6) * 20)} 38C${f(122 + r() * 5)} ${f(46 + r() * 5)} 132 62 ${f(134 + r() * 3)} ${f(82 + r() * 10)}`)))}`,
      bob: `<path d="M61 104C56 56 72 32 98 32C130 31 143 56 139 104C134 84 132 66 122 56C104 64 78 58 70 66C66 76 65 90 61 104Z" fill="url(#${id}h)"/>${g(strands(32, (t, r) => `M${f(90 + t * 22)} 34C${f(74 + t * 60)} ${f(42 + r() * 6)} ${f(63 + t * 74)} ${f(58 + r() * 6)} ${f(t < 0.5 ? 62 + t * 14 : 128 + t * 10)} ${f(76 + r() * 22)}`))}`,
      bun: `<path d="M64 82C62 48 80 31 100 31C120 31 138 48 136 82C131 62 118 47 100 47C82 47 69 62 64 82Z" fill="url(#${id}h)"/>${g(strands(34, (t, r) => `M${f(65 + t * 70)} ${f(80 - Math.sin(t * Math.PI) * 32)}C${f(72 + t * 56)} ${f(50 - Math.sin(t * Math.PI) * 10)} ${f(88 + t * 24)} 34 ${f(94 + t * 12 + r())} 27`))}`,
      curls: Array.from({ length: 34 }, (_, i) => { const t = i / 33; return `<circle cx="${f(66 + t * 68)}" cy="${f(62 - Math.sin(t * Math.PI) * 21 + rnd() * 5)}" r="${f(5 + rnd() * 4)}" fill="${rnd() < 0.5 ? h : hd}" stroke="${hl}" stroke-width=".6" stroke-opacity=".4"/>`; }).join(''),
      side: `<path d="M62 84C56 44 74 25 102 25C132 24 144 46 138 84C136 72 134 62 128 56C108 60 88 56 78 48C70 56 66 68 62 84Z" fill="url(#${id}h)"/>${g(strands(44, (t, r) => `M${f(77 + r() * 3)} ${f(47 - t * 12)}C${f(88 + t * 8)} ${f(38 - t * 12)} ${f(112 + t * 8)} ${f(36 - t * 8 + r() * 6)} ${f(130 + t * 6)} ${f(56 + t * 14)}`))}${g(strands(12, (t) => `M${f(77 - t * 3)} ${f(46 + t * 3)}C${f(70 - t * 2)} 52 66 62 ${f(63 + t * 3)} ${f(70 + t * 12)}`))}`,
      slick: `<path d="M63 82C58 44 78 26 100 26C122 26 142 44 137 82C133 66 130 57 122 51C108 45 92 45 78 51C70 57 67 66 63 82Z" fill="url(#${id}h)"/>${g(strands(48, (t, r) => `M${f(70 + t * 60)} ${f(57 - Math.sin(t * Math.PI) * 10)}C${f(68 + t * 64)} ${f(42 - r() * 4)} ${f(78 + t * 44)} 32 ${f(86 + t * 28)} ${f(27 + r() * 3)}`))}`,
      fade: `<path d="M64 76C61 46 78 29 100 29C122 29 139 46 136 76C133 64 131 58 126 52C108 46 92 46 74 52C69 58 67 64 64 76Z" fill="url(#${id}h)"/>${Array.from({ length: 150 }, () => { const t = rnd(); return `<circle cx="${f(68 + t * 64)}" cy="${f(50 - Math.sin(t * Math.PI) * 16 * rnd())}" r=".9" fill="${rnd() < 0.4 ? hl : hd}" opacity=".7"/>`; }).join('')}`,
    }[p.cut];

    const eye = (x, s) => {
      const lid = `M${x - 9} 91C${x - 5} 84.500 ${x + 4} 84 ${x + 9} 90.500C${x + 4} 95.500 ${x - 4} 96 ${x - 9} 91Z`;
      return `<g><clipPath id="${id}e${s}"><path d="${lid}"/></clipPath><ellipse cx="${x}" cy="88" rx="13" ry="8.500" fill="${lo}" opacity=".5" filter="url(#${id}b2)"/>
<path d="${lid}" fill="#F3EDE7"/><g clip-path="url(#${id}e${s})"><circle class="iris" cx="${x + 0.4}" cy="90" r="4.700" fill="url(#${id}i)"/><circle class="iris" cx="${x + 0.4}" cy="90" r="2.100" fill="#0A0706"/><circle cx="${x - 1.2}" cy="88.300" r="1.150" fill="#fff"/><circle cx="${x + 2}" cy="91.600" r=".5" fill="#fff" opacity=".7"/><path d="M${x - 10} 90C${x - 5} 84 ${x + 4} 83.500 ${x + 10} 90V84H${x - 10}Z" fill="#000" opacity=".28" filter="url(#${id}b1)"/></g>
<path class="lid" opacity="${blink ? 1 : 0}" d="${lid}" fill="${mid}"/><path d="M${x - 9.300} 91C${x - 5} 84.300 ${x + 4} 83.800 ${x + 9.300} 90.500" fill="none" stroke="#1A0F0B" stroke-width="${p.woman ? 1.9 : 1.2}" stroke-linecap="round"/>${p.woman ? `<path d="M${x + (s ? 8.6 : -8.6)} 90.500l${s ? 3.4 : -3.4} -2.800" stroke="#1A0F0B" stroke-width="1.300" stroke-linecap="round"/>` : ''}
<path d="M${x - 8} 85.500C${x - 4} 80.500 ${x + 4} 80.300 ${x + 8.500} 85" fill="none" stroke="${lo}" stroke-width=".9" opacity=".75"/><path d="M${x - 7} 94C${x - 3} 97.200 ${x + 4} 97 ${x + 8} 93" fill="none" stroke="${lo}" stroke-width=".7" opacity=".6"/>${p.age ? `<path d="M${x - 8} 98.500C${x - 3} 102 ${x + 4} 101.500 ${x + 8} 98" fill="none" stroke="${lo}" stroke-width=".9" opacity=".5"/><path d="M${x + (s ? 13 : -13)} 89l${s ? 4 : -4} -2M${x + (s ? 13 : -13)} 92l${s ? 4 : -4} 1.500" stroke="${lo}" stroke-width=".7" opacity=".5"/>` : ''}</g>`;
    };
    const brow = (x, s) => g(Array.from({ length: 26 }, (_, i) => {
      const t = i / 25;
      const bx = x + (s ? 1 : -1) * (-9 + t * 21);
      const by = 79.500 - Math.sin(t * 2.1) * 4.300 + (t > 0.75 ? (t - 0.75) * 8 : 0);
      return `<path d="M${f(bx)} ${f(by + 1.4)}l${f((s ? 1 : -1) * (1.6 + t * 1.6))} ${f(-2.2 + t * 2.2)}" stroke="${rnd() < 0.7 ? hd : h}" stroke-width="${f((p.brow || 0.85) * (1.25 - t * 0.6))}" opacity=".85"/>`;
    }).join(''));
    const facial = p.beard || p.stubble ? `<g clip-path="url(#${id}c)"><path d="M62 92C64 118 72 122 82 117C90 111 110 111 118 117C128 122 136 118 138 92V150H62Z" fill="${hd}" opacity="${p.beard ? 0.72 : 0.2}" filter="url(#${id}b2)"/>${p.beard ? g(Array.from({ length: 230 }, () => {
      const a = rnd() * Math.PI; const d = 0.72 + rnd() * 0.32; const x = 100 + Math.cos(a) * 35 * d; const y = 104 + Math.sin(a) * 40 * d;
      return Math.abs(x - 100) < 11 && y < 131 && y > 116 ? '' : `<path d="M${f(x)} ${f(y)}q${f((x - 100) * 0.03)} 3 ${f((100 - x) * 0.06)} ${f(4 + rnd() * 3)}" stroke="${[hd, h, hl][Math.floor(rnd() * 3)]}" stroke-width=".9" opacity=".75"/>`;
    }).join('') + Array.from({ length: 50 }, () => { const s = rnd() < 0.5 ? -1 : 1; const t = rnd(); return `<path d="M${f(100 + s * (1.5 + t * 13))} ${f(113 + t * 3 + rnd() * 2)}q${s * 3} 1.500 ${f(s * 4.5)} ${f(3 + t * 2)}" stroke="${[hd, h, hl][Math.floor(rnd() * 3)]}" stroke-width=".9" opacity=".85"/>`; }).join('')) : Array.from({ length: 260 }, () => { const a = rnd() * Math.PI; const d = 0.66 + rnd() * 0.36; return `<circle cx="${f(100 + Math.cos(a) * 35 * d)}" cy="${f(105 + Math.sin(a) * 38 * d)}" r=".42" fill="${hd}" opacity=".5"/>`; }).join('')}</g>` : '';
    const smile = p.woman ? 1 : 0.6;
    const torso = `<path d="M100 152H78C40 160 0 168 -8 200C-16 234 -22 262 -16 290L10 330H190L216 290C222 262 216 234 208 200C200 168 160 160 122 152Z" fill="#F4F1EA"/><path d="M-8 200C-16 234 -22 262 -16 290L10 330H40L30 210Z" fill="#000" opacity=".1"/><path d="M208 200C216 234 222 262 216 290L190 330H160L170 210Z" fill="#000" opacity=".22"/>
<path d="M74 153C60 160 42 165 40 178L34 335H166L160 178C158 165 140 160 126 153L100 222Z" fill="url(#${id}v)"/><path d="M74 153C64 166 74 196 100 222M126 153C136 166 126 196 100 222" fill="none" stroke="#D2A04A" stroke-width="1.600"/><g fill="#D2A04A"><circle cx="100" cy="236" r="2.600"/><circle cx="100" cy="258" r="2.600"/><circle cx="100" cy="280" r="2.600"/><rect x="50" y="205" width="24" height="9" rx="2"/></g><path d="M100 170V214" stroke="#D8D3C8" stroke-width="1.500"/>
${[1, -1].map((k) => `<g transform="${k < 0 ? 'matrix(-1 0 0 1 200 0)' : ''}"><path d="M-14 236C-26 276 -14 306 10 316L44 324L50 300L28 290C20 280 26 262 28 246Z" fill="${k < 0 ? '#D9D4CA' : '#F4F1EA'}" stroke="#0003"/><path d="M-19 262L25 270L23 281L-19 274Z" fill="#14161E"/><path d="M42 298L54 300L49 327L38 324Z" fill="#14161E"/><path d="M52 302C68 298 84 302 92 310C96 315 92 319 86 318L90 324C88 329 82 329 78 327L52 327Z" fill="url(#${id}s)" stroke="${lo}" stroke-width=".8"/><path d="M68 311L88 317M66 319L84 325" stroke="${lo}" stroke-width="1" opacity=".6"/></g>`).join('')}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" class="portrait" viewBox="${body ? '-60 0 320 335" width="768" height="804' : '24 11 152 152'}" aria-hidden="true"><defs>
<radialGradient id="${id}s" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></radialGradient>
<linearGradient id="${id}h" x1=".2" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="${hl}"/><stop offset=".3" stop-color="${h}"/><stop offset="1" stop-color="${hd}"/></linearGradient>
<radialGradient id="${id}i" cy=".62"><stop offset="0" stop-color="${p.eye}" stop-opacity=".75"/><stop offset=".7" stop-color="${p.eye}"/><stop offset="1" stop-color="#120B08"/></radialGradient>
<radialGradient id="${id}g" cx=".25" cy=".25" r="1"><stop offset="0" stop-color="#7A4A1C"/><stop offset=".5" stop-color="#2A1A18"/><stop offset="1" stop-color="#0A0D18"/></radialGradient>
<linearGradient id="${id}v" x1="0" x2="1"><stop offset="0" stop-color="#2B2F3C"/><stop offset="1" stop-color="#0A0C12"/></linearGradient>
<filter id="${id}b1"><feGaussianBlur stdDeviation="1.1"/></filter><filter id="${id}b2" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.800"/></filter><filter id="${id}b3" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>
<clipPath id="${id}c"><path d="${head}"/></clipPath></defs>
${body ? '' : `<path d="M0 0H200V200H0Z" fill="url(#${id}g)"/>`}${(body ? [] : [[44, 40, 9], [60, 24, 5], [156, 34, 8], [150, 70, 5], [40, 84, 6]]).map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFC46B" opacity=".3" filter="url(#${id}b1)"/>`).join('')}
<g class="breath">${face ? '' : back}
${body ? torso : `<path d="M18 200C20 168 48 160 78 152H122C152 160 180 168 182 200Z" fill="#F4F1EA"/><path d="M18 200C20 168 46 161 74 153L98 200ZM182 200C180 168 154 161 126 153L102 200Z" fill="url(#${id}v)"/>`}
<path d="M83 122C84 140 82 148 76 154C88 168 112 168 124 154C118 148 116 140 117 122Z" fill="url(#${id}s)"/><path d="M82 128C90 146 110 146 118 128V142C110 154 90 154 82 142Z" fill="${lo}" opacity=".75" filter="url(#${id}b2)"/>
<path d="M75 153L98 163L88 172ZM125 153L102 163L112 172Z" fill="#fff"/><path d="M100 163L84 156V171ZM100 163L116 156V171Z" fill="#8C1427"/><path d="M96.500 160H103.500V167H96.500Z" fill="#5E0A18"/>
${face || `<ellipse cx="63.500" cy="95" rx="5" ry="10" fill="${mid}"/><ellipse cx="136.500" cy="95" rx="5" ry="10" fill="${lo}"/>${p.woman ? '<circle cx="63" cy="106.500" r="1.900" fill="#F7E3B0"/><circle cx="137" cy="106.500" r="1.900" fill="#D9B768"/>' : ''}
<path d="${head}" fill="url(#${id}s)"/><g clip-path="url(#${id}c)"><path d="M142 60C126 84 130 118 112 148H150V50Z" fill="${lo}" opacity=".62" filter="url(#${id}b3)"/><path d="M60 118C76 146 124 146 140 114V160H60Z" fill="${lo}" opacity=".42" filter="url(#${id}b2)"/><ellipse cx="90" cy="60" rx="20" ry="10" fill="#fff" opacity=".2" filter="url(#${id}b2)"/><ellipse cx="78" cy="106" rx="9" ry="6" fill="#fff" opacity=".13" filter="url(#${id}b2)"/><ellipse cx="78" cy="111" rx="9" ry="6" fill="#D8505A" opacity="${p.woman ? 0.26 : 0.14}" filter="url(#${id}b2)"/><ellipse cx="122" cy="111" rx="8" ry="6" fill="#C8434E" opacity="${p.woman ? 0.22 : 0.12}" filter="url(#${id}b2)"/>${p.age ? `<path d="M82 62Q100 58 118 62M84 68Q100 64.500 116 68" fill="none" stroke="${lo}" stroke-width=".9" opacity=".38"/>` : ''}</g>
${facial}${eye(84, 0)}${eye(116, 1)}${brow(84, 0)}${brow(116, 1)}
<path d="M104 84C105 96 107 103 109 108C106 112 102 112 100 112" fill="none" stroke="${lo}" stroke-width="3.400" opacity=".5" filter="url(#${id}b1)"/><path d="M98 82C97.500 94 98 102 98.500 107" stroke="#fff" stroke-width="3" opacity=".3" stroke-linecap="round" fill="none" filter="url(#${id}b1)"/><ellipse cx="99.500" cy="107.500" rx="4.500" ry="3.400" fill="#fff" opacity=".2" filter="url(#${id}b1)"/><path d="M92 109.500C93.500 107.500 96 109.500 97 111C99 112 101 112 103 111C104 109.500 106.500 107.500 108 109.500" fill="none" stroke="${lo}" stroke-width="1.300" stroke-linecap="round"/><path d="M93.500 110.200q1.700 -1.200 3.300 .6M106.500 110.200q-1.700 -1.200 -3.300 .6" stroke="#2A120B" stroke-width="1.300" fill="none" opacity=".7"/>
<path d="M88 ${121 - smile}C93 119 97 117.500 100 119C103 117.500 107 119 112 ${121 - smile}C107 122.500 93 122.500 88 ${121 - smile}Z" fill="${p.lip[0]}"/><path d="M88 ${121 - smile}C93 122.300 107 122.300 112 ${121 - smile}C108 128.500 92 128.500 88 ${121 - smile}Z" fill="${p.lip[1]}"/><path d="M87.500 ${120.8 - smile}C93 122.700 107 122.700 112.500 ${120.8 - smile}" fill="none" stroke="#4A1A16" stroke-width=".9" stroke-linecap="round"/><ellipse cx="98" cy="124.500" rx="5" ry="1.200" fill="#fff" opacity=".35" filter="url(#${id}b1)"/>
${talk ? `<path d="M89 ${120.5 - smile}C94 118.500 106 118.500 111 ${120.5 - smile}C108 130.500 92 130.500 89 ${120.5 - smile}Z" fill="#3A0F12"/><path d="M92 ${121 - smile}C96 119.800 104 119.800 108 ${121 - smile}L106 123H94Z" fill="#F7F3EC"/><path d="M93 128C97 131.800 103 131.800 107 128C103 129.500 97 129.500 93 128Z" fill="${p.lip[1]}"/>` : ''}
<path d="M80 113C79 118 80 121 82 124M120 113C121 118 120 121 118 124" fill="none" stroke="${lo}" stroke-width="1.200" opacity="${p.age ? 0.6 : 0.28}"/><path d="M93 132Q100 134.500 107 132" fill="none" stroke="${lo}" stroke-width="2" opacity=".35" filter="url(#${id}b1)"/>
<path d="${head}" fill="none" stroke="#000" stroke-width="5" opacity=".22" clip-path="url(#${id}c)" filter="url(#${id}b1)"/>${front}
${p.glasses ? '<g fill="rgb(255 255 255 / .07)" stroke="#2A1B10" stroke-width="1.900"><rect x="72" y="81" width="24" height="18" rx="7"/><rect x="104" y="81" width="24" height="18" rx="7"/><path d="M96 88Q100 85.500 104 88M72 87L64 85M128 87L136 85" fill="none"/></g><path d="M77 84L85 84L77 93Z" fill="#fff" opacity=".28"/>' : ''}`}</g></svg>`;
  }
  root.Portrait = { svg, count: PEOPLE.length, woman: (i) => !!PEOPLE[i]?.woman };
  if (typeof module !== 'undefined') module.exports = root.Portrait;
})(globalThis);
