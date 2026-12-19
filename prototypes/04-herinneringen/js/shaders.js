// GLSL for the memory field: a GPGPU particle simulation (position + velocity
// textures) and the point renderer that reads it.

// Simplex noise with analytic gradient (Ashima Arts / Stefan Gustavson, MIT).
// The cross product of two noise gradients is divergence free, which gives a
// cheap curl-like flow ("bitangent noise") with only two noise lookups.
const noise = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v, out vec3 gradient) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  vec4 m2 = m * m;
  vec4 m4 = m2 * m2;
  vec4 pdotx = vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  vec4 temp = m2 * m * pdotx;
  gradient = -8.0 * (temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3);
  gradient += m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3;
  gradient *= 105.0;
  return 105.0 * dot(m4, pdotx);
}

vec3 flowField(vec3 p) {
  vec3 g1; vec3 g2;
  snoise(p, g1);
  snoise(p + vec3(31.416, -47.853, 12.793), g2);
  return cross(g1, g2);
}
`;

const hash = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
`;

// Shared between the simulation and the renderer, so both agree on where a
// particle is heading and when it was released during a morph.
// Target textures: xyz = position, w = point size (negative = rotates with the
// constellation). Alt texture (constellation only): xy = offset in the hover
// thumbnail, z = cluster id (-1 = none), w = thumbnail point size (0 = none).
const target = /* glsl */ `
uniform sampler2D uTargetOld;
uniform sampler2D uTargetNew;
uniform sampler2D uAltNew;
uniform float uHasAlt;
uniform float uTime;
uniform float uMorphStart;
uniform float uMorphDur;
uniform float uMaxDelay;
uniform float uFocusMix;
uniform float uFocusRadius;
uniform vec3 uFocus;
uniform mat3 uRot;
uniform vec3 uOffset;
uniform float uHover;
uniform float uHoverMix;
uniform vec3 uCenters[10];

vec3 placeTarget(vec4 t) {
  return (t.w < 0.0 ? uRot * t.xyz : t.xyz) + uOffset;
}

// Returns xyz = target, w = size. ph = morph phase (0 = waiting, 1 = done),
// isNew = whether the particle already follows the new form, hover = 0..1
// how strongly it is pulled into a hovered cluster's thumbnail.
vec4 getTarget(vec2 uv, out float ph, out float isNew, out float hover, out float cluster) {
  vec4 tOld = texture(uTargetOld, uv);
  vec4 tNew = texture(uTargetNew, uv);
  vec3 pOld = placeTarget(tOld);
  float r = hash12(uv * 1789.13 + 3.7);
  float fd = clamp(length(pOld - uFocus) / uFocusRadius, 0.0, 1.0);
  float delay = mix(r, fd * 0.82 + r * 0.18, uFocusMix) * uMaxDelay;
  ph = clamp((uTime - uMorphStart - delay) / uMorphDur, 0.0, 1.0);
  isNew = step(0.00001, ph);
  hover = 0.0;
  cluster = -1.0;
  vec4 res = isNew > 0.5 ? vec4(placeTarget(tNew), abs(tNew.w)) : vec4(pOld, abs(tOld.w));
  if (uHasAlt > 0.5 && isNew > 0.5) {
    vec4 alt = texture(uAltNew, uv);
    cluster = alt.z;
    if (alt.z > -0.5 && alt.w > 0.0 && abs(alt.z - uHover) < 0.5) {
      float s = r * 0.45;
      hover = smoothstep(s, s + 0.55, uHoverMix);
      vec3 c = uRot * uCenters[int(alt.z + 0.5)] + uOffset;
      vec3 tp = c + vec3(alt.xy, 0.35);
      res.xyz = mix(res.xyz, tp, hover);
      res.w = mix(res.w, alt.w, hover);
    }
  }
  return res;
}
`;

export const simPositionShader = /* glsl */ `
uniform float uDelta;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 pos = texture(tPos, uv);
  vec3 vel = texture(tVel, uv).xyz;
  pos.xyz += vel * uDelta;
  gl_FragColor = pos;
}
`;

export const simVelocityShader = /* glsl */ `
uniform float uDelta;
uniform float uSpring;
uniform float uDamping;
uniform float uMotion;
uniform float uAmbient;
uniform float uScatter;
uniform vec3 uMouse;
uniform vec3 uMouseVel;
uniform float uMouseStrength;
uniform float uMouseRadius;
${hash}
${noise}
${target}
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec3 pos = texture(tPos, uv).xyz;
  vec3 vel = texture(tVel, uv).xyz;

  float ph; float isNew; float hover; float cluster;
  vec4 t = getTarget(uv, ph, isNew, hover, cluster);
  vec3 target = t.xyz;

  // "Forgetting": push the target out into a loose cloud.
  vec3 rnd = hash32(uv * 931.7) - 0.5;
  vec3 drift = flowField(target * 0.45 + vec3(0.0, 0.0, uTime * 0.04));
  target += (rnd * vec3(2.6, 1.8, 3.2) + drift * 0.35) * uScatter;

  // While travelling between two forms the spring relaxes and the curl flow
  // takes over, so the memory dissolves into dust before it re-forms.
  float travel = isNew > 0.5 ? sin(3.14159 * ph) * (1.0 - ph * 0.6) : 0.0;
  float k = uSpring * (isNew > 0.5 ? mix(0.04, 1.0, smoothstep(0.2, 0.75, ph)) : 1.0);
  vec3 acc = (target - pos) * k;

  vec3 flow = flowField(pos * 0.38 + vec3(uTime * 0.03, 0.0, uTime * 0.05));
  float flowAmp = uAmbient + travel * 2.4 + uScatter * 0.5;
  acc += flow * flowAmp * uMotion;

  // The cursor / finger: wind along its motion plus a soft push outwards.
  vec3 d = pos - uMouse;
  float dist = length(d.xy);
  float fall = exp(-(dist * dist) / (uMouseRadius * uMouseRadius));
  vec3 push = vec3(normalize(d.xy + 1e-5), rnd.z * 2.0) * 5.0;
  acc += (push + uMouseVel * 7.0 + flow * 4.0) * fall * uMouseStrength * uMotion;

  vel += acc * uDelta;
  vel *= pow(uDamping, uDelta * 60.0);
  float sp = length(vel);
  if (sp > 9.0) vel *= 9.0 / sp;
  gl_FragColor = vec4(vel, 1.0);
}
`;

export const pointsVertex = /* glsl */ `
uniform sampler2D tPos;
uniform sampler2D uColOld;
uniform sampler2D uColNew;
uniform float uFocal;
uniform float uSizeMul;
uniform float uMaxSize;
uniform float uAlpha;
uniform float uClusterDim[10];
attribute vec2 aRef;
varying vec4 vColor;
varying float vSoft;
${hash}
${target}
void main() {
  float ph; float isNew; float hover; float cluster;
  vec4 t = getTarget(aRef, ph, isNew, hover, cluster);
  vec4 col = isNew > 0.5 ? texture(uColNew, aRef) : texture(uColOld, aRef);
  vec3 pos = texture(tPos, aRef).xyz;

  float disp = length(pos - t.xyz);
  float settle = 1.0 - smoothstep(0.012, 0.6, disp);
  float r = hash12(aRef * 517.3);

  // Unsettled particles lose their colour: a cool, desaturated starlight.
  float lum = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 dust = mix(vec3(lum) * vec3(0.75, 0.86, 1.3), vec3(0.32, 0.42, 1.0) * (0.25 + lum), 0.4) * 0.95;
  vec3 c = mix(dust, col.rgb, settle * settle);

  float a = col.a * mix(0.34, 1.0, settle);
  a *= mix(0.7 + 0.3 * sin(uTime * 2.3 + r * 40.0), 1.0, settle);

  float size = t.w * (1.0 + (1.0 - settle) * 1.25);
  if (cluster > -0.5) {
    float dim = uClusterDim[int(cluster + 0.5)];
    a *= mix(1.0, 0.14, dim);
    size *= mix(1.0, 0.6, dim);
    c *= 1.0 + hover * 0.25;
  }

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = size * uSizeMul * uFocal / max(-mv.z, 0.1);
  // Sub-pixel points fade instead of shimmering.
  a *= clamp(px / 1.6, 0.0, 1.0);
  gl_PointSize = clamp(px, 1.0, uMaxSize);
  vColor = vec4(c, a * uAlpha);
  vSoft = 1.0 - settle;
}
`;

export const pointsFragment = /* glsl */ `
varying vec4 vColor;
varying float vSoft;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r2 = dot(c, c) * 4.0;
  if (r2 > 1.0) discard;
  float hard = 1.0 - smoothstep(0.5, 1.0, r2);
  float soft = exp(-r2 * 4.5);
  float m = mix(hard, soft, vSoft) * vColor.a;
  // Settled points occlude like paint, drifting dust adds light.
  float occlusion = mix(1.0, 0.15, vSoft);
  gl_FragColor = vec4(vColor.rgb * m, m * occlusion);
}
`;

export const starsVertex = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
attribute float aSize;
attribute float aSeed;
attribute vec3 aColor;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed * 1.8) + aSeed * 60.0);
  gl_PointSize = aSize * uPixelRatio * (0.8 + 0.4 * tw);
  vColor = aColor;
  vAlpha = tw;
}
`;

export const starsFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r2 = dot(c, c) * 4.0;
  if (r2 > 1.0) discard;
  float m = exp(-r2 * 5.0) * vAlpha;
  gl_FragColor = vec4(vColor * m, m * 0.2);
}
`;

export const backdropVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

export const backdropFragment = /* glsl */ `
uniform float uTime;
uniform vec2 uRes;
uniform float uWarm;
varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}
void main() {
  vec2 p = vUv - 0.5;
  p.x *= uRes.x / uRes.y;
  float d = length(p - vec2(0.18, 0.12));
  vec3 col = mix(vec3(0.016, 0.024, 0.07), vec3(0.003, 0.004, 0.014), smoothstep(0.0, 1.15, d));
  float t = uTime * 0.012;
  float n = fbm(p * 1.4 + vec2(t, -t * 0.6));
  float n2 = fbm(p * 2.6 - vec2(t * 1.3, t) + n);
  col += vec3(0.05, 0.035, 0.12) * smoothstep(0.35, 0.95, n2) * (1.0 - smoothstep(0.2, 1.2, d));
  col += mix(vec3(0.02, 0.03, 0.08), vec3(0.09, 0.045, 0.02), uWarm) * smoothstep(0.55, 1.0, n) * 0.6;
  // dithering against banding
  col += (h(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
