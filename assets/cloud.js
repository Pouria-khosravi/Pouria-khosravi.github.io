// The hero: a "scanned" building as a point cloud, sampled procedurally in the browser.
// Additive blending and a height gradient give the glow; it slowly orbits and leans towards the
// pointer. Pauses when off screen or when the user prefers reduced motion.
import * as THREE from "three";

const canvas = document.getElementById("cloud");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "low-power" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
camera.up.set(0, 0, 1);

let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const P = [], H = [];
const push = (x, y, z) => { P.push(x, y, z); H.push(z); };

// ground with a road cross and some noise
for (let i = 0; i < 52000; i++) {
  const r = Math.sqrt(rand()) * 46, a = rand() * Math.PI * 2;
  const x = Math.cos(a) * r, y = Math.sin(a) * r;
  push(x, y, 0.15 * Math.sin(x * 0.2) * Math.cos(y * 0.17));
}
// an L-shaped building with window grids, scanned from outside (facades + roof)
const blocks = [[-14, -6, 14, 6, 13], [4, 6, 14, 18, 9]];
for (const [x0, y0, x1, y1, h] of blocks) {
  const faces = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
  for (const [ax, ay, bx, by] of faces) {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.round(len * h * 22);
    for (let i = 0; i < n; i++) {
      const s = rand(), z = rand() * h, u = s * len;
      const win = (u % 2.6) > 0.6 && (u % 2.6) < 2.0 && (z % 3.2) > 1.0 && (z % 3.2) < 2.5 && z > 1;
      if (win && rand() < 0.85) continue;
      push(ax + (bx - ax) * s, ay + (by - ay) * s, z);
    }
  }
  const roof = Math.round((x1 - x0) * (y1 - y0) * 10);
  for (let i = 0; i < roof; i++) push(x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0), h);
}
// trees
for (let t = 0; t < 26; t++) {
  const a = rand() * Math.PI * 2, r = 22 + rand() * 18;
  const cx = Math.cos(a) * r, cy = Math.sin(a) * r, cr = 1.6 + rand() * 1.8, ch = 4 + rand() * 3;
  for (let i = 0; i < 700; i++) {
    const u = rand() * 2 - 1, p = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    push(cx + Math.cos(p) * s * cr, cy + Math.sin(p) * s * cr, ch + u * cr * 1.2);
  }
  for (let i = 0; i < 80; i++) push(cx, cy, rand() * ch);
}

const geo = new THREE.BufferGeometry();
geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
geo.setAttribute("h", new THREE.Float32BufferAttribute(H, 1));
const mat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
  vertexShader: `
    attribute float h;
    uniform float uTime, uScale;
    varying vec3 vColor;
    varying float vFade;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(2.6 * uScale * 60.0 / -mv.z, 1.0, 5.0);
      float t = clamp(h / 13.0, 0.0, 1.0);
      vec3 low = vec3(0.10, 0.45, 0.85), mid = vec3(0.22, 0.74, 0.97), high = vec3(0.66, 0.55, 0.98);
      vColor = t < 0.5 ? mix(low, mid, t * 2.0) : mix(mid, high, (t - 0.5) * 2.0);
      // a scan line sweeping upwards, like a scanner pass
      float sweep = fract(uTime * 0.07);
      vColor += vec3(0.5, 0.9, 1.0) * smoothstep(0.03, 0.0, abs(t - sweep)) * step(0.02, h);
      vFade = smoothstep(95.0, 35.0, -mv.z);
    }`,
  fragmentShader: `
    varying vec3 vColor;
    varying float vFade;
    void main() {
      vec2 c = gl_PointCoord * 2.0 - 1.0;
      float d = dot(c, c);
      if (d > 1.0) discard;
      gl_FragColor = vec4(vColor * (1.0 - d * 0.6), 0.55 * vFade);
    }`,
});
const cloud = new THREE.Points(geo, mat);
scene.add(cloud);

let tx = 0, ty = 0, px = 0, py = 0;
addEventListener("pointermove", (e) => {
  tx = (e.clientX / innerWidth - 0.5) * 0.35;
  ty = (e.clientY / innerHeight - 0.5) * 0.2;
});
const resize = () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  mat.uniforms.uScale.value = Math.min(1.4, innerHeight / 800);
};
addEventListener("resize", resize);
resize();

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let visible = true;
new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);
const t0 = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (!visible && now - t0 > 500) return;
  const t = still ? 8 : (now - t0) / 1000;
  px += (tx - px) * 0.04;
  py += (ty - py) * 0.04;
  const a = t * 0.06 + px + 0.6, r = 58;
  camera.position.set(Math.cos(a) * r, Math.sin(a) * r, 24 + py * 30);
  camera.lookAt(0, 4, 4);
  // on wide screens shift the cloud right so the text has room
  camera.setViewOffset(innerWidth, innerHeight, innerWidth > 900 ? -innerWidth * 0.18 : 0, 0, innerWidth, innerHeight);
  mat.uniforms.uTime.value = t;
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
