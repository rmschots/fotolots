// Instanced bokeh highlights. Their shape follows the aperture: round wide open, a nine-sided
// polygon when stopped down, and clipped into "cat's eyes" towards the frame edges.
import * as THREE from 'three';

const vertex = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aSeed;
  uniform float uTime;
  uniform float uBlur;
  uniform float uAperture;
  uniform float uScale;
  uniform float uScroll;
  uniform vec2 uParallax;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vCat;
  void main() {
    vec3 p = aOffset;
    p.x += sin(uTime * 0.11 + aSeed * 6.2831) * 0.22;
    p.y += cos(uTime * 0.09 + aSeed * 4.1) * 0.18;
    p.y += uScroll * (0.4 + aSeed * 0.9);
    p.y = mod(p.y + 6.0, 12.0) - 6.0;
    p.xy += uParallax * (0.25 + aSeed * 0.6);
    vec4 center = modelViewMatrix * vec4(p, 1.0);
    vec4 clip = projectionMatrix * center;
    vCat = clip.xy / clip.w;
    float s = aSize * (0.05 + 0.95 * uBlur) * uAperture * uScale;
    center.xy += position.xy * s;
    gl_Position = projectionMatrix * center;
    vUv = position.xy * 2.0;
    vColor = aColor;
    float twinkle = 0.75 + 0.25 * sin(uTime * 0.8 + aSeed * 31.0);
    // In focus the highlights shrink back into the scene.
    vAlpha = mix(0.0, 1.0, smoothstep(0.0, 0.35, uBlur)) * twinkle;
  }
`;

const fragment = /* glsl */ `
  uniform float uBlades;
  uniform float uRound;
  uniform float uRot;
  uniform float uOpacity;
  uniform float uCatEye;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vCat;
  void main() {
    vec2 uv = vUv;
    float r = length(uv);
    float a = atan(uv.y, uv.x) + uRot;
    float seg = 6.2831853 / uBlades;
    float poly = cos(3.14159265 / uBlades) / cos(mod(a, seg) - seg * 0.5);
    float d = mix(r / poly, r, uRound);
    float edge = 0.07;
    float disc = 1.0 - smoothstep(1.0 - edge, 1.0, d);
    float rim = smoothstep(0.72, 0.98, d) * disc;
    float d2 = length(uv + vCat * uCatEye);
    disc *= 1.0 - smoothstep(1.0 - edge, 1.0, d2);
    rim *= 1.0 - smoothstep(1.0 - edge, 1.0, d2);
    float alpha = (disc * 0.7 + rim * 0.3) * uOpacity * vAlpha;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

function rand(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createBokeh({
  count = 60,
  spread = [9, 5.5],
  depth = [-5, -1.5],
  size = [0.25, 0.9],
  palette = ['#ffd49a', '#ffb867', '#ffc98a', '#f6a34f', '#cfe0ff', '#fff0d8', '#e9c48a'],
  opacity = 0.24,
  seed = 7,
} = {}) {
  const r = rand(seed);
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(base.index);
  geo.setAttribute('position', base.getAttribute('position'));
  geo.instanceCount = count;
  const offsets = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    offsets[i * 3] = (r() - 0.5) * spread[0];
    offsets[i * 3 + 1] = (r() - 0.5) * spread[1];
    offsets[i * 3 + 2] = depth[0] + r() * (depth[1] - depth[0]);
    sizes[i] = size[0] + Math.pow(r(), 1.6) * (size[1] - size[0]);
    c.set(palette[Math.floor(r() * palette.length)]);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    seeds[i] = r();
  }
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));

  const uniforms = {
    uTime: { value: 0 },
    uBlur: { value: 1 },
    uAperture: { value: 1 },
    uScale: { value: 1 },
    uScroll: { value: 0 },
    uParallax: { value: new THREE.Vector2() },
    uBlades: { value: 9 },
    uRound: { value: 1 },
    uRot: { value: 0 },
    uOpacity: { value: opacity },
    uCatEye: { value: 0.35 },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, uniforms, dispose: () => { geo.dispose(); base.dispose(); mat.dispose(); } };
}
