// Dealern i 3D: ett fotorealistiskt porträtt (påhittade personer, skapade med ElevenLabs) som blinkar, andas,
// vrider på huvudet och rör munnen i takt med rösten. Allt görs i grafikkortet genom att bilden töjs på rätt ställen.
import * as T from 'three';

// Mått i bilden, 1024 × 1024: [vänster öga x, y, halva bredden], [höger öga], [mun x, y, halva bredden, hur mycket mungiporna pekar upp, lutning]
const FACES = [
  [[461, 196, 19], [554, 190, 19], [512, 291, 36, 2, -0.066]],
  [[456, 222.7, 24], [553, 217, 25], [508, 320.7, 42, 9, -0.047]],
  [[469, 239.5, 20], [550, 237, 21], [511, 322, 37, 6.5, -0.031]],
  [[459.5, 175.7, 23], [553, 175, 24], [507, 270.7, 43, 3, -0.012]],
  [[462.5, 205.7, 22], [553.5, 197.7, 21], [513, 294, 41, 8, -0.08]],
  [[467, 183, 20], [553, 179.5, 20.5], [513, 277.7, 41, 3.7, -0.045]],
  [[452.5, 216, 25], [547.5, 207.5, 25], [506, 305, 43, 9, -0.104]],
  [[467, 195, 20], [551, 187, 19.5], [516, 284.7, 38, 3.3, -0.138]],
  [[466, 216.7, 24], [561, 209, 25], [521, 311.7, 43, 8.7, -0.085]],
  [[466.5, 183.5, 18], [559, 185, 18], [509, 284, 44, 5, -0.01]],
];
const u = {
  eyeL: { value: new T.Vector3() }, eyeR: { value: new T.Vector3() }, mouth: { value: new T.Vector4() }, tilt: { value: 0 },
  shut: { value: 0 }, open: { value: 0 }, turn: { value: 0 }, nod: { value: 0 }, breath: { value: 0 }, lean: { value: 0 }, photo: { value: 0 },
};
const WARP = `
uniform vec3 eyeL; uniform vec3 eyeR; uniform vec4 mouth; uniform float tilt;
uniform float shut; uniform float open; uniform float turn; uniform float nod; uniform float breath; uniform float lean; uniform float photo;
vec2 spin(vec2 p, float a) { float c = cos(a); float s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
// Ögonlocket dras ner som en rullgardin, med fransarna längst ner
void lid(inout vec2 p, inout float ink, vec3 e) {
  vec2 d = spin(p - e.xy, -tilt);
  float k = 1.0 - pow(d.x / e.z, 2.0);
  if (k <= 0.0 || shut <= 0.0) return;
  k = pow(k, 0.7);
  float top = -0.46 * e.z * k; float low = 0.4 * e.z * k; float skin = 0.36 * e.z * k;
  float edge = mix(top, low, shut);
  float from = top - skin;
  if (d.y < from || d.y > edge) return;
  ink = 1.0 - 0.55 * smoothstep(edge - 2.6, edge - 0.6, d.y) * shut;
  d.y = from + (d.y - from) * skin / (edge - from);
  p = e.xy + spin(d, tilt);
}
vec4 portrait(vec2 uv, vec2 dx, vec2 dy) {
  if (photo < 0.5) return textureGrad(map, uv, dx, dy);
  vec2 p = vec2(uv.x, 1.0 - uv.y) * 1024.0;
  // Kroppen: händerna ligger still på bordet, resten andas och lutar sig
  p.x -= lean * 95.0 * pow(max(0.0, 1.0 - p.y / 1024.0), 1.25);
  p.y += breath * 3.2 * (1.0 - smoothstep(430.0, 900.0, p.y));
  // Huvudet vrids kring halsen, och ansiktet rör sig lite mer än håret
  float head = 1.0 - smoothstep(325.0, 425.0, p.y);
  p = vec2(512.0, 410.0) + spin(p - vec2(512.0, 410.0), -nod * head);
  p.x -= turn * 9.0 * head * exp(-pow((p.x - 512.0) / 78.0, 2.0));
  float ink = 1.0;
  lid(p, ink, eyeL); lid(p, ink, eyeR);
  // Munnen: underläpp och haka sjunker, överläppen lyfts lite
  vec2 d = spin(p - mouth.xy, -tilt);
  float wide = d.x / (mouth.z * 0.86);
  float gap = open * mouth.z * 0.27 * max(0.0, 1.0 - wide * wide);
  float rel = d.y + mouth.w * pow(d.x / mouth.z, 2.0);
  float up = gap * 0.2;
  float inside = 0.0;
  if (gap > 0.0) {
    if (rel > -up && rel < gap) inside = smoothstep(-up, -up + 1.4, rel) * (1.0 - smoothstep(gap - 1.4, gap, rel)) * smoothstep(0.4, 2.2, gap);
    if (rel >= gap * 0.5) d.y -= min(rel, gap * (1.0 - smoothstep(gap, gap + 62.0, rel)));
    else d.y += up * (1.0 - smoothstep(0.0, 24.0, abs(min(rel, 0.0))));
    p = mouth.xy + spin(d, tilt);
  }
  vec4 c = textureGrad(map, vec2(p.x, 1024.0 - p.y) / 1024.0, dx, dy);
  float depth = (rel + up) / max(gap + up, 0.001);
  vec3 teeth = mix(vec3(0.60, 0.53, 0.46), vec3(0.035, 0.008, 0.008), smoothstep(0.28, 0.52, depth)) * (1.0 - 0.55 * wide * wide);
  c.rgb = mix(c.rgb * ink, teeth, inside);
  return c;
}
`;
const material = new T.MeshBasicMaterial({ transparent: true, alphaTest: 0.3, toneMapped: false, color: '#F0E4D4' });
material.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, u);
  s.fragmentShader = s.fragmentShader
    .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n#ifdef USE_MAP\n${WARP}\n#endif`)
    .replace('#include <map_fragment>', '#ifdef USE_MAP\ndiffuseColor *= portrait(vMapUv, dFdx(vMapUv), dFdy(vMapUv));\n#endif');
};
export const body = new T.Mesh(new T.PlaneGeometry(1, 1).translate(0, 0.5, 0), material);
body.visible = false;

const loader = new T.TextureLoader();
// Hämtar porträttet. Går det inte används den ritade dealern i stället.
export function photo(house, done, fail) {
  loader.load(`dealers/${house}.webp`, (t) => {
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    done(t);
  }, undefined, fail);
}
export function wear(map, house) {
  const f = house === null ? null : FACES[house];
  u.photo.value = f ? 1 : 0;
  if (f) { u.eyeL.value.set(...f[0]); u.eyeR.value.set(...f[1]); u.mouth.value.set(f[2][0], f[2][1], f[2][2], f[2][3]); u.tilt.value = f[2][4]; }
  const first = !material.map;
  material.map = map;
  if (first) material.needsUpdate = true;
  if (f) { body.scale.set(1.22, 1.22, 1); body.position.y = 0.03; } else { body.scale.set(1.06, 1.11, 1); body.position.y = -0.055; }
  body.visible = true;
}
let blinkAt = 2000;
let mouthNow = 0;
let look = 0;
// reach: åt vilket håll spelaren som får frågan sitter, −1 till 1. level: hur starkt det låter just nu.
export function live(t, { reach, lean, level, calm }) {
  if (t > blinkAt + 190) blinkAt = t + 1800 + Math.random() * 3600;
  const b = (t - blinkAt) / 190;
  u.shut.value = b > 0 && b < 1 ? Math.min(1, Math.sin(b * Math.PI) * 1.25) : 0;
  mouthNow += (level - mouthNow) * (level > mouthNow ? 0.55 : 0.3);
  u.open.value = mouthNow < 0.04 ? 0 : mouthNow;
  look += (Math.max(-1, Math.min(1, reach)) - look) * 0.05;
  u.turn.value = look + (calm ? 0 : Math.sin(t / 2900) * 0.22);
  u.nod.value = look * 0.045 + (calm ? 0 : Math.sin(t / 2300) * 0.009 + mouthNow * Math.sin(t / 210) * 0.012);
  u.breath.value = calm ? 0 : Math.sin(t / 1150);
  u.lean.value = lean;
}
export const shade = (k) => material.color.set('#F0E4D4').multiplyScalar(k);
