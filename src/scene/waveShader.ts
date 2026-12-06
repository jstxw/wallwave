import { INTRO, MAX_REFLECTORS, MAX_SOURCES, MAX_WALL_BOXES, WALL_MIRROR, WAVE } from './waveMath'

const f = (n: number) => n.toFixed(4)

/**
 * The wave field shared by both renderings. For a point p and each source s:
 *   A_s · 1/(1 + r) · cos(k·r − ω·t + φ_s) · T_s(p)          (r = 3D distance: spherical wavefronts)
 * T_s dims (and slightly delays) the wave where the straight line s→p passes through the wall box. Image sources mirrored
 * across a floating panel's plane add the bounce off that panel, on the room side only and within the panel's edge.
 * Keep boxWeight(), wallEffect() and waveField() in sync with waveMath.ts (the CPU copy drives the panel events).
 */
const common = /* glsl */`
#define MAX_SRC ${MAX_SOURCES}
#define MAX_REF ${MAX_REFLECTORS}
#define TAU 6.28318530718
uniform float uTime;
uniform float uK;
uniform float uOmega;
uniform int uSrcCount;
uniform vec4 uSrc[MAX_SRC];       // position xyz, amplitude
uniform vec4 uSrcMeta[MAX_SRC];   // phase, mirror (-1 real source, 0..MAX_REF-1 a panel, ${WALL_MIRROR} the wall), first shell (wavelengths), 0
uniform vec3 uSrcReal[MAX_SRC];   // for an image source: the real source it mirrors
uniform vec3 uWallPos;
uniform mat3 uWallInv;            // world -> wall-local rotation
#define MAX_BOX ${MAX_WALL_BOXES}
uniform int uBoxCount;            // the wall's solid pieces (1 for a plain wall)
uniform vec4 uBoxC[MAX_BOX];      // piece centre in the wall's frame; w = 1 if its thin side runs along the wall's z
uniform vec4 uBoxH[MAX_BOX];      // half sizes: thin, height, length; w = phase lag (rad) at normal incidence
uniform int uMirrorBox;           // the slab the waves bounce back off
uniform vec4 uWallParams;         // enabled, transmission, unused, soft edge (m)
uniform float uWallVeil;          // a visible wall veils what is behind it (0 when hidden)
uniform vec4 uRefPlane[MAX_REF];  // plane through the camera and a panel edge: unit normal towards the room, offset
uniform vec4 uRefEdge[MAX_REF];   // that edge on screen (NDC): x0, y0, x1, y1
uniform vec4 uRefParams[MAX_REF]; // active, reflection, 0, 0
uniform float uPanelT;            // share that keeps going behind a panel
uniform mat4 uViewProj;
uniform vec4 uIntro;              // opening shell: origin xyz, radius (>= 1000 when finished)
uniform float uIntroAmp;
uniform float uIntroFill;         // 0..1: the whole field fades in towards the end of the opening ripple
uniform float uGain;
uniform float uLow;               // 1 on slow machines: fewer shells
uniform float uDisturb;           // 0..1 (scripted sequences): how strongly the hand disturbs the field
uniform float uDisturbFront;      // m the disturbance has spread from the hand so far
uniform vec4 uBody;               // the person's torso as a weak scatterer: position xyz, amplitude
uniform float uBodyPhase;
uniform vec4 uPerson;             // the person's body for its shadow: x, z, radius, height
uniform float uWrinkle;           // 0..1: how much the moving hand churns the wavefronts (hand speed, smoothed)
uniform float uFlat;              // 1 for the floor layer: a 2D map of the field at mid-room height (2D spreading, as on a pond)
uniform vec2 uFlatBoost;          // hand and torso strength under 2D spreading (they were set for 3D)

// Piece i of the wall, for a->b given in the wall's frame: how much the segment passes through it (soft at its edges and
// over 'ramp' metres past its mid-plane) in x, |cos incidence| in y.
vec2 boxWeight(int i, vec3 la, vec3 lb, float ramp) {
  vec4 C = uBoxC[i];
  vec3 h = uBoxH[i].xyz, a = la - C.xyz, b = lb - C.xyz;
  if (C.w > 0.5) { a = a.zyx; b = b.zyx; }
  float past = -b.x * sign(a.x);
  if (past <= 0.0) return vec2(0.0, 1.0);
  vec3 c = mix(a, b, a.x / (a.x - b.x));
  float soft = uWallParams.w;
  float w = smoothstep(0.0, ramp, past) * smoothstep(-soft, soft, h.y - abs(c.y)) * smoothstep(-soft, soft, h.z - abs(c.z));
  return vec2(w, abs(b.x - a.x) / max(length(b - a), 1e-5));
}

// A straight leg a->b through the wall: amplitude factor (x), extra phase (y) and how much wall it crossed (z). Every
// piece it crosses dims and delays it; a doorway lets it through untouched. ramp < 0: each piece's own half-thickness.
vec3 wallEffectRamp(vec3 a, vec3 b, float ramp) {
  if (uWallParams.x < 0.5) return vec3(1.0, 0.0, 0.0);
  vec3 la = uWallInv * (a - uWallPos), lb = uWallInv * (b - uWallPos);
  vec3 e = vec3(1.0, 0.0, 0.0);
  for (int i = 0; i < MAX_BOX; i++) {
    if (i >= uBoxCount) break;
    vec2 c = boxWeight(i, la, lb, ramp < 0.0 ? uBoxH[i].x : ramp);
    if (c.x <= 0.0) continue;
    e.x *= mix(1.0, uWallParams.y, c.x);
    e.y += c.x * min(uBoxH[i].w / max(c.y, 0.5), 0.45 * TAU);
    e.z += c.x;
  }
  return e;
}
vec2 wallEffect(vec3 a, vec3 b) { return wallEffectRamp(a, b, -1.0).xy; }

// How much of a visible wall stands between a and b (0..1), to veil what is behind it.
float wallShade(vec3 a, vec3 b) {
  vec3 la = uWallInv * (a - uWallPos), lb = uWallInv * (b - uWallPos);
  float w = 0.0;
  for (int i = 0; i < MAX_BOX; i++) {
    if (i >= uBoxCount) break;
    w += boxWeight(i, la, lb, uBoxH[i].x).x;
  }
  return min(w, 1.0);
}

// Bounce off the wall for an image source at img (mirroring 'real' in the face of the slab uMirrorBox on its side) seen
// at p: only on the real source's side, and only where the line img->p passes through that face (soft at its edges).
float wallMirrorFactor(vec3 img, vec3 real, vec3 p) {
  if (uWallParams.x < 0.5) return 0.0;
  vec4 C = uBoxC[uMirrorBox];
  vec3 h = uBoxH[uMirrorBox].xyz;
  vec3 li = uWallInv * (img - uWallPos) - C.xyz, lp = uWallInv * (p - uWallPos) - C.xyz, lr = uWallInv * (real - uWallPos) - C.xyz;
  if (C.w > 0.5) { li = li.zyx; lp = lp.zyx; lr = lr.zyx; }
  float s = sign(lr.x);
  float out_ = s * lp.x - h.x;
  if (out_ <= 0.0) return 0.0;
  vec3 c = mix(li, lp, (s * h.x - li.x) / (lp.x - li.x));
  float soft = 0.5 * uWallParams.w;
  return smoothstep(-soft, soft, h.y - abs(c.y)) * smoothstep(-soft, soft, h.z - abs(c.z)) * smoothstep(0.0, 0.2, out_);
}

// Soft edges of the room: an ellipse in plan, the floor and a soft ceiling.
float roomFade(vec3 p) {
  float d = length((p.xz - vec2(${f(WAVE.center[0])}, ${f(WAVE.center[1])})) / vec2(${f(WAVE.radii[0])}, ${f(WAVE.radii[1])}));
  return (1.0 - smoothstep(${f(1 - WAVE.edgeFade)}, 1.0, d))
    * smoothstep(${f(WAVE.floor)}, ${f(WAVE.floor + 0.06)}, p.y)
    * (1.0 - smoothstep(${f(WAVE.ceiling - 0.7)}, ${f(WAVE.ceiling)}, p.y));
}

// The normal field fades in behind the opening shell.
float introReveal(vec3 p) {
  if (uIntro.w >= 1000.0) return 1.0;
  return max(uIntroFill, 1.0 - smoothstep(uIntro.w - ${f(INTRO.reveal)}, uIntro.w + 0.3, distance(p, uIntro.xyz)));
}

// Scripted sequences: the disturbance spreads from the hand; x = inside its front (soft leading edge), y = the front band.
vec2 disturbance(vec3 p) {
  if (uDisturb <= 0.0 || uDisturbFront <= 0.0) return vec2(0.0);
  float d = distance(p, uSrcReal[1]);
  float x = d - uDisturbFront;
  return uDisturb * vec2(1.0 - smoothstep(-1.0, 0.0, x), exp(-x * x / 0.12));
}

// The person's body blocks a little of the wave behind it (as seen from the source).
float bodyShadow(vec3 sp, vec3 p) {
  if (uPerson.z <= 0.0) return 1.0;
  vec2 a = sp.xz, b = p.xz, c = uPerson.xy, ab = b - a;
  float len2 = max(dot(ab, ab), 1e-4);
  float t = clamp(dot(c - a, ab) / len2, 0.0, 1.0);
  float d = distance(a + ab * t, c);
  float y = mix(sp.y, p.y, t);
  float behind = smoothstep(0.0, 0.25, (1.0 - t) * sqrt(len2));
  float inBody = smoothstep(uPerson.z + 0.25, uPerson.z * 0.6, d) * step(0.0, y) * smoothstep(uPerson.w + 0.3, uPerson.w - 0.2, y);
  return 1.0 - 0.32 * inBody * behind * step(0.02, t);
}

// Bounce off panel j for an image source at sp (mirroring 'real') seen at p: amplitude factor; adds the wall's phase.
float mirrorFactor(int j, vec3 sp, vec3 real, vec3 p, inout float phase) {
  vec4 plane = uRefPlane[j];
  float side = dot(plane.xyz, p) - plane.w;
  if (side <= 0.0) return 0.0;
  float imageSide = dot(plane.xyz, sp) - plane.w;
  vec3 q = mix(sp, p, imageSide / (imageSide - side)); // where the bounce happens
  vec4 clip = uViewProj * vec4(q, 1.0);
  if (clip.w <= 0.0) return 0.0;
  vec2 e0 = uRefEdge[j].xy, ed = uRefEdge[j].zw - e0;
  float u = dot(clip.xy / clip.w - e0, ed) / max(dot(ed, ed), 1e-6); // 0..1 along the panel edge
  vec2 w1 = wallEffect(real, q), w2 = wallEffect(q, p);
  phase += w1.y + w2.y;
  return uRefParams[j].y * smoothstep(-0.05, 0.05, min(u, 1.0 - u)) * smoothstep(0.0, 0.3, side) * exp(-side / ${f(WAVE.panelReach)}) * w1.x * w2.x;
}

// Real sources keep going behind a panel, a little weaker.
float panelPass(vec3 sp, vec3 p) {
  float k = 1.0;
  for (int j = 0; j < MAX_REF; j++) {
    if (uRefParams[j].x < 0.5) continue;
    vec4 plane = uRefPlane[j];
    if (dot(plane.xyz, sp) - plane.w > 0.0) k *= mix(1.0, uPanelT, smoothstep(0.0, 0.3, plane.w - dot(plane.xyz, p)));
  }
  return k;
}

// h: wave value, env: sum of amplitudes (the largest value possible here), grad: dh/dp.
void waveField(vec3 p, out float h, out float env, out vec3 grad) {
  h = 0.0; env = 0.0; grad = vec3(0.0);
  for (int i = 0; i < MAX_SRC; i++) {
    if (i >= uSrcCount) break;
    float amp = uSrc[i].w;
    if (amp <= 0.0) continue;
    vec3 sp = uSrc[i].xyz;
    float phase = uSrcMeta[i].x;
    if (uSrcMeta[i].y < -0.5) {
      vec2 w = wallEffect(sp, p);
      // Shown a little dimmer than it is (squared), so waves through an open doorway stand out as a bright fan.
      amp *= w.x * w.x * panelPass(sp, p) * (i == 0 ? bodyShadow(sp, p) : 1.0); phase += w.y;
    } else if (uSrcMeta[i].y > ${WALL_MIRROR - 0.5}) amp *= wallMirrorFactor(sp, uSrcReal[i], p);
    else amp *= mirrorFactor(int(uSrcMeta[i].y + 0.5), sp, uSrcReal[i], p, phase);
    if (amp < 1e-5) continue;
    // On the floor map the hand's echo is exaggerated, more so while it moves, so its effect reads at a glance.
    if (uFlat > 0.5 && i == 1) amp *= uFlatBoost.x * (1.4 + 1.2 * uWrinkle);
    if (i == 1 || i == 5) amp *= 1.0 + 2.5 * disturbance(p).x; // the disturbed field, inside its travelling front
    vec3 dv = p - sp;
    float r = length(dv);
    float g = uFlat > 0.5 ? inversesqrt(1.0 + r) : 1.0 / (1.0 + r);
    float dg = uFlat > 0.5 ? -0.5 * g * g * g : -g * g;
    float a = amp * smoothstep(0.05, 0.5, r);
    float psi = uK * r - uOmega * uTime + phase;
    float cs = cos(psi), sn = sin(psi);
    h += a * g * cs;
    env += a * g;
    grad += a * (dg * cs - g * uK * sn) * dv / max(r, 1e-4);
  }
  // The torso re-radiates weakly too.
  if (uBody.w > 0.0) {
    vec3 dv = p - uBody.xyz;
    float r = length(dv);
    vec2 w = wallEffect(uBody.xyz, p);
    float g = uFlat > 0.5 ? inversesqrt(1.0 + r) : 1.0 / (1.0 + r);
    float dg = uFlat > 0.5 ? -0.5 * g * g * g : -g * g;
    float a = uBody.w * w.x * smoothstep(0.05, 0.5, r) * (uFlat > 0.5 ? uFlatBoost.y : 1.0);
    float psi = uK * r - uOmega * uTime + uBodyPhase + w.y;
    h += a * g * cos(psi); env += a * g;
    grad += a * (dg * cos(psi) - g * uK * sin(psi)) * dv / max(r, 1e-4);
  }
  env += 0.12 * disturbance(p).y; // a brighter band where the disturbance front is
  float reveal = introReveal(p);
  h *= reveal; env *= reveal; grad *= reveal;
  // Opening ripple: one shell (a Ricker pulse) growing from uIntro.xyz.
  if (uIntro.w < 1000.0) {
    vec3 dv = p - uIntro.xyz;
    float r = length(dv);
    float width = ${f(INTRO.width)} + 0.025 * uIntro.w;
    float x = (r - uIntro.w) / width;
    float g = exp(-x * x);
    float a = uIntroAmp * inversesqrt(1.0 + 0.25 * r) * smoothstep(0.0, 0.4, r);
    h += a * (1.0 - 2.0 * x * x) * g;
    env += a * g;
    grad += a * (4.0 * x * x * x - 6.0 * x) * g / width * dv / max(r, 1e-4);
  }
}
`

/** Blending output shared by both renderings: premultiplied, with uGlow (0..1) moving from normal towards additive. */
const output = /* glsl */`
uniform float uGlow;
void writeColor(vec3 col, float a) {
  vec3 outCol = linearToOutputTexel(vec4(col, 1.0)).rgb;
  gl_FragColor = vec4(outCol * a, a * (1.0 - uGlow));
}
`

/**
 * A: expanding wavefront shells. One instanced draw: every instance is a sphere band (between the floor and the ceiling)
 * around a source, at a crest (or a fainter trough) of its wave. aShell = (source slot or -1 for the opening shell,
 * slot j with 0 = outermost so instances draw back to front, kind 0 crest / 1 trough, shell count M). Radii grow with
 * time and wrap, fading in at the source and out at the last shell.
 */
export const shellVertex = /* glsl */`
${common}
attribute vec4 aShell;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAmp;
varying float vKind;
varying float vVeil;
varying float vThrough;

void collapse() { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vAmp = 0.0; vKind = 0.0; vVeil = 0.0; vThrough = 0.0; vWorld = vec3(0.0); vNormal = vec3(0.0, 1.0, 0.0); }

void main() {
  float lambda = TAU / uK;
  vec3 c, real;
  float amp, r, phase = 0.0;
  int mirror = -1;
  if (aShell.x < -0.5) {
    if (uIntro.w >= 1000.0 || uIntroAmp <= 0.0) { collapse(); return; }
    c = uIntro.xyz; real = c; r = uIntro.w; amp = uIntroAmp;
  } else {
    int s = int(aShell.x + 0.5);
    if (s >= uSrcCount || uSrc[s].w <= 0.0 || (uLow > 0.5 && aShell.z > 0.5)) { collapse(); return; }
    c = uSrc[s].xyz; real = uSrcReal[s]; amp = uSrc[s].w;
    mirror = uSrcMeta[s].y < -0.5 ? -1 : int(uSrcMeta[s].y + 0.5);
    if (mirror == ${WALL_MIRROR}) phase = 0.0;
    // Shells sit on the crests k·r − ω·t + φ = 2π·m; mirror shells start a whole number of wavelengths out (uSrcMeta.z),
    // where they reach the panel.
    float M = aShell.w, first = uSrcMeta[s].z * lambda;
    float f = fract((uOmega * uTime - uSrcMeta[s].x) / TAU + aShell.z * 0.5);
    r = (uSrcMeta[s].z + M - 1.0 - aShell.y + f) * lambda;
    amp *= smoothstep(0.0, 0.6 * lambda, r - first) * (1.0 - smoothstep(0.7 * M * lambda, M * lambda, r - first)) / (1.0 + r);
    if (aShell.z > 0.5) amp *= 0.55;
    if (s == 1) amp *= ${f(2.6)} * (0.65 + 0.35 * uWrinkle); // the hand's echo: clearly visible, pulsing with the gesture
  }
  amp = min(amp * uGain, 1.0);
  if (amp < 0.002 || r < 0.01) { collapse(); return; }
  // Only the band between the floor and the ceiling is built, so no pixels are spent above or below the room.
  float eMin = asin(clamp((${f(WAVE.floor)} - c.y) / r, -1.0, 1.0));
  float eMax = aShell.x < -0.5 ? 1.5707963 : asin(clamp((${f(WAVE.ceiling)} - c.y) / r, -1.0, 1.0)); // the opening shell is a full dome
  if (eMax - eMin < 1e-3) { collapse(); return; }
  float theta = -TAU * uv.x, e = mix(eMin, eMax, uv.y);
  vec3 n = vec3(cos(e) * cos(theta), sin(e), cos(e) * sin(theta));
  vec3 p = c + r * n;
  // Through the wall: dimmer, thinner and behind (the wave slows down inside it), so each wavefront visibly steps
  // where it crosses; eased in over ~0.5 m so it bends instead of folding. Soft near the wall's ends (diffraction).
  float through = 0.0;
  if (mirror < 0) {
    if (uWallParams.x > 0.5 && aShell.x > -0.5) { // the opening shell is a clean dome: no wall effects
      vec3 w = wallEffectRamp(c, p, ${f(0.5)});
      through = min(w.z, 1.0);
      amp *= w.x * w.x; // shown a little dimmer than it is, so the open doorway stands out
      phase = w.y;
    }
    amp *= panelPass(c, p);
    if (aShell.x < 0.5 && aShell.x > -0.5) amp *= bodyShadow(c, p); // the transmitter's shells, behind the person
  } else if (mirror == ${WALL_MIRROR}) amp *= wallMirrorFactor(c, real, p) * 1.6;
  else amp *= mirrorFactor(mirror, c, real, p, phase) * 1.6;
  float rr = max(r - phase / uK, 0.0);
  // Wavefronts dent and ripple where they pass the person: the field scattered by the moving hand (and, weaker, the
  // torso) pushes them in and out; a still hand leaves them calm.
  if (uWrinkle > 0.0 && aShell.x > -0.5 && aShell.x != 1.0) {
    float dh = distance(p, uSrcReal[1]), db = distance(p, uBody.xyz);
    float near = exp(-min(dh, db + 0.25) * min(dh, db + 0.25) / 1.4);
    float scattered = cos(uK * dh - uOmega * uTime + uSrcMeta[1].x) + 0.6 * cos(uK * db - uOmega * uTime + uBodyPhase);
    rr += uWrinkle * 0.13 * near * scattered;
  }
  // Scripted sequences: the disturbance travels out from the hand (through the wall, to the receiver): stronger echo,
  // turbulent wavefronts inside its front, and a brighter band at the front.
  if (uDisturb > 0.0) {
    vec2 dist = disturbance(p);
    if (aShell.x == 1.0 || aShell.x == 5.0) amp *= 1.0 + 2.5 * dist.x;
    rr += 0.09 * dist.x * sin(dot(n, vec3(9.0, 13.0, 7.0)) + uTime * 7.0) * (0.6 + 0.4 * sin(theta * 5.0 + uTime * 3.0));
    amp *= 1.0 + 0.8 * dist.y;
  }
  p = c + rr * n;
  amp = pow(amp, 0.6); // perceptual: far and dimmed wavefronts stay readable, still clearly weaker
  vVeil = uWallVeil > 0.0 ? 1.0 - uWallVeil * wallShade(cameraPosition, p) : 1.0;
  vWorld = p; vNormal = n; vAmp = amp; vThrough = through; vKind = aShell.x < -0.5 ? 2.0 : aShell.x == 1.0 ? 3.0 : aShell.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`

export const shellFragment = /* glsl */`
${common}
${output}
uniform vec3 uCrest;
uniform vec3 uTrough;
uniform vec3 uEcho;
uniform vec3 uSheen;
uniform vec3 uLightDir;
uniform float uFaceAlpha;
uniform float uRimAlpha;
uniform float uRimPower;
uniform float uSpec;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAmp;
varying float vKind;
varying float vVeil;
varying float vThrough;
void main() {
  float a = vAmp * vVeil * (vKind > 1.5 && vKind < 2.5 ? smoothstep(${f(WAVE.floor)}, ${f(WAVE.floor + 0.06)}, vWorld.y) : roomFade(vWorld) * introReveal(vWorld));
  if (a < 0.002) discard;
  vec3 n = normalize(vNormal), v = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - abs(dot(n, v)), uRimPower * (1.0 + 0.45 * vThrough)); // thinner past the wall
  float spec = pow(max(dot(n, normalize(normalize(uLightDir) + v)), 0.0), 70.0);
  float intro = step(1.5, vKind) * step(vKind, 2.5);
  float alpha = a * (uFaceAlpha + (uRimAlpha + intro * 0.35) * rim + uSpec * spec);
  if (alpha < 0.002) discard;
  vec3 base = vKind > 2.5 ? uEcho : vKind > 0.5 && vKind < 1.5 ? uTrough : uCrest;
  vec3 col = base + uSheen * (0.6 * spec + 0.3 * rim * rim + 0.25 * intro);
  writeColor(col, min(alpha, 1.0));
}
`

/** B: a floating ripple sheet at antenna height, gently displaced by the field and fading towards its edges. */
export const sheetVertex = /* glsl */`
${common}
uniform float uHeight;
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  // The floor layer reads the field in a slice at mid-room height (a 2D map of the waves, through doorways and past the
  // person's hands) and draws it on the floor.
  vec3 q = uFlat > 0.5 ? vec3(world.x, ${f(WAVE.floorLayer.sliceY)}, world.z) : world.xyz;
  float h, env; vec3 grad;
  waveField(q, h, env, grad);
  vWorld = q;
  world.y += uHeight * h * roomFade(vec3(world.x, 1.0, world.z));
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

export const sheetFragment = /* glsl */`
${common}
${output}
uniform float uHeight;
uniform vec3 uCrest;
uniform vec3 uTrough;
uniform vec3 uSheen;
uniform vec3 uLightDir;
uniform float uBaseAlpha;
uniform float uBandAlpha;
uniform float uSpec;
varying vec3 vWorld;
void main() {
  float h, env; vec3 grad;
  waveField(vWorld, h, env, grad);
  float fade = roomFade(vec3(vWorld.x, 1.0, vWorld.z));
  float strength = clamp(env * uGain, 0.0, 1.0) * fade;
  if (strength < 0.004) discard;
  float hn = clamp(h / max(env, 1e-4), -1.0, 1.0);
  vec2 slope = uHeight * fade * grad.xz;
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 l = normalize(uLightDir);
  float diffuse = 0.7 + 0.3 * max(dot(n, l), 0.0);
  float spec = pow(max(dot(n, normalize(l + v)), 0.0), 60.0);
  float fresnel = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 base = mix(uTrough, uCrest, smoothstep(-0.85, 0.85, hn));
  vec3 col = base * diffuse + uCrest * uGlow * 0.5 * max(hn, 0.0) + uSheen * (spec * uSpec + fresnel * 0.2);
  float veil = uWallVeil > 0.0 ? 1.0 - uWallVeil * wallShade(cameraPosition, vWorld) : 1.0;
  float a = strength * veil * (uBaseAlpha + uBandAlpha * hn * hn + spec * uSpec * 0.5);
  writeColor(col, clamp(a, 0.0, 1.0));
}
`

/**
 * Where each wavefront meets the wall, the wall lights up: a soft band in the wave colour on both faces (the far face
 * shows the transmitted, delayed and dimmer wave).
 */
export const wallGlowVertex = /* glsl */`
varying vec3 vWorld;
varying float vFace;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vFace = abs(normal.x);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

export const wallGlowFragment = /* glsl */`
${common}
${output}
uniform vec3 uCrest;
uniform vec3 uSheen;
uniform float uImpact;
varying vec3 vWorld;
varying float vFace;
void main() {
  if (vFace < 0.5) discard;
  float glow = 0.0;
  for (int s = 0; s < 2; s++) {
    float amp = uSrc[s].w;
    if (amp <= 0.0) continue;
    vec3 sp = uSrc[s].xyz;
    vec2 w = wallEffect(sp, vWorld);
    float r = distance(vWorld, sp);
    float psi = uK * r - uOmega * uTime + uSrcMeta[s].x + w.y;
    glow += amp * w.x / (1.0 + r) * pow(0.5 + 0.5 * cos(psi), 12.0);
  }
  glow = pow(min(glow * uGain * 1.6, 1.0), 0.7) * introReveal(vWorld);
  float a = glow * uImpact;
  if (a < 0.003) discard;
  writeColor(uCrest + 0.35 * uSheen * glow, min(a, 1.0));
}
`
