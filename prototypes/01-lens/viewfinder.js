// The portfolio photo, drawn full screen with a shader: focus pulls between photos (with a
// touch of focus breathing and chromatic aberration) and a dim, defocused spill of the photo
// around the frame like light leaking past a viewfinder.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { reducedMotion } from './util.js';

const fragment = /* glsl */ `
  uniform sampler2D uA;
  uniform sampler2D uB;
  uniform float uAspA;
  uniform float uAspB;
  uniform float uMix;
  uniform float uBlur;
  uniform float uPeak;
  uniform float uTime;
  uniform float uDpr;
  uniform vec2 uRes;
  uniform vec4 uRect;
  varying vec2 vUv;

  vec2 fitUv(vec2 p, float ia, float fa, float zoom) {
    vec2 s = ia > fa ? vec2(1.0, ia / fa) : vec2(fa / ia, 1.0);
    return (p - 0.5) * s / zoom + 0.5;
  }
  vec2 coverUv(vec2 q, float ia, float va) {
    vec2 s = ia > va ? vec2(va / ia, 1.0) : vec2(1.0, ia / va);
    return (q - 0.5) * s + 0.5;
  }
  float inside(vec2 uv, vec2 px) {
    vec2 e = smoothstep(vec2(0.0), px, uv) * smoothstep(vec2(0.0), px, 1.0 - uv);
    return e.x * e.y;
  }
  vec3 lensSample(sampler2D t, vec2 uv, float radUv, float aspect, float photoPx) {
    if (radUv * photoPx < 0.6) return texture(t, uv).rgb;
    float lod = log2(max(1.0, radUv * photoPx / 3.5));
    vec2 ca = (uv - 0.5) * radUv * 0.35;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 20; i++) {
      float fi = float(i) + 0.5;
      float r = sqrt(fi / 20.0);
      float a = fi * 2.39996323;
      vec2 o = vec2(cos(a) / aspect, sin(a)) * r * radUv;
      acc.r += textureLod(t, uv + o + ca, lod).r;
      acc.g += textureLod(t, uv + o, lod).g;
      acc.b += textureLod(t, uv + o - ca, lod).b;
    }
    return acc / 20.0;
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    vec2 frag = gl_FragCoord.xy;
    vec2 p = (frag - uRect.xy) / uRect.zw;
    float fa = uRect.z / uRect.w;
    float bump = sin(3.14159265 * uMix);
    float zoom = 1.0 + 0.03 * bump;
    float blurPx = uBlur + bump * uPeak * uDpr;

    vec2 uvA = fitUv(p, uAspA, fa, zoom);
    vec2 uvB = fitUv(p, uAspB, fa, zoom);
    float hA = uAspA > fa ? uRect.w * fa / uAspA : uRect.w;
    float hB = uAspB > fa ? uRect.w * fa / uAspB : uRect.w;
    vec3 cA = lensSample(uA, uvA, blurPx / hA, uAspA, hA);
    vec3 cB = uMix > 0.001 ? lensSample(uB, uvB, blurPx / hB, uAspB, hB) : cA;
    float inA = inside(uvA, vec2(1.0 / (hA * uAspA), 1.0 / hA));
    float inB = inside(uvB, vec2(1.0 / (hB * uAspB), 1.0 / hB));

    vec2 q = frag / uRes;
    float va = uRes.x / uRes.y;
    vec3 amb = mix(textureLod(uA, coverUv(q, uAspA, va), 6.0).rgb, textureLod(uB, coverUv(q, uAspB, va), 6.0).rgb, uMix);
    amb *= 0.16 * smoothstep(1.15, 0.1, length((q - 0.5) * vec2(va, 1.0)) * 0.9);

    vec3 colA = mix(amb, cA, inA);
    vec3 colB = mix(amb, cB, inB);
    vec3 col = mix(colA, colB, uMix);
    // a soft optical vignette inside the frame
    vec2 pc = p - 0.5;
    col *= 1.0 - dot(pc, pc) * 0.35;
    col += (hash(frag + fract(uTime) * 91.0) - 0.5) * 0.018;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
    #include <colorspace_fragment>
  }
`;

export function createViewfinder() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blank = new THREE.DataTexture(new Uint8Array([12, 11, 10, 255]), 1, 1);
  blank.colorSpace = THREE.SRGBColorSpace;
  blank.needsUpdate = true;
  const u = {
    uA: { value: blank },
    uB: { value: blank },
    uAspA: { value: 1.5 },
    uAspB: { value: 1.5 },
    uMix: { value: 0 },
    uBlur: { value: 0 },
    uPeak: { value: 26 },
    uTime: { value: 0 },
    uDpr: { value: 1 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: fragment,
    uniforms: u,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);

  let rectCss = { x: 0, y: 0, w: 1, h: 1 };
  let time = 0;
  let current = null;
  let tween = null;

  function applyRect(renderer) {
    const dpr = renderer.getPixelRatio();
    const H = innerHeight;
    u.uDpr.value = dpr;
    u.uRes.value.set(innerWidth * dpr, H * dpr);
    u.uRect.value.set(rectCss.x * dpr, (H - rectCss.y - rectCss.h) * dpr, rectCss.w * dpr, rectCss.h * dpr);
  }

  return {
    get texture() { return current; },
    setRect(r) { rectCss = r; },
    update(dt) { time += dt; u.uTime.value = time; },
    render(renderer) {
      applyRect(renderer);
      renderer.render(scene, camera);
    },
    /** Show a texture; crossfades with a focus pull unless it is a sharper copy of the same photo. */
    show(tex, { sameImage = false, cut = false, blur = 0 } = {}) {
      const aspect = tex.userData.aspect || tex.image.width / tex.image.height;
      if (sameImage || cut || !current || reducedMotion()) {
        tween?.kill();
        u.uA.value = tex;
        u.uAspA.value = aspect;
        u.uMix.value = 0;
        current = tex;
        if (!sameImage) u.uBlur.value = blur;
        return Promise.resolve();
      }
      tween?.kill();
      // finish any running crossfade first
      if (u.uMix.value > 0) {
        u.uA.value = u.uB.value;
        u.uAspA.value = u.uAspB.value;
        u.uMix.value = 0;
      }
      u.uB.value = tex;
      u.uAspB.value = aspect;
      current = tex;
      return new Promise((resolve) => {
        tween = gsap.to(u.uMix, {
          value: 1,
          duration: 0.75,
          ease: 'power2.inOut',
          onComplete: () => {
            u.uA.value = tex;
            u.uAspA.value = aspect;
            u.uMix.value = 0;
            resolve();
          },
        });
        gsap.to(u.uBlur, { value: blur, duration: 0.75, ease: 'power2.inOut' });
      });
    },
    /** Rack the focus to sharp (or soft). */
    focusTo(px, duration = 0.55) {
      return new Promise((resolve) => {
        gsap.to(u.uBlur, { value: px, duration: reducedMotion() ? 0 : duration, ease: 'power3.out', onComplete: resolve, overwrite: true });
      });
    },
  };
}
