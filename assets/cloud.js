// SemanticBridge, terrestrial scan 08. Data preparation and attribution in README.md.
// Only the view and the fraction of labels shown change. Points stay in survey space.
const figure = document.querySelector('#bridge');
const canvas = figure.querySelector('canvas');
const controls = figure.querySelector('.scan-controls');
const range = figure.querySelector('#reveal');
const toggle = figure.querySelector('#play');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

async function loadPoints() {
  const request = await fetch(new URL('data/bridge.bin', import.meta.url));
  if (!request.ok) throw new Error('Bridge scan unavailable');
  const stream = request.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const count = bytes.length / 8;
  if (!Number.isInteger(count) || count === 0) throw new Error('Invalid scan length');

  // Interleave three signed centimetre coordinates, luminance and class in 8 bytes.
  const data = new Uint8Array(bytes.length);
  for (let axis = 0; axis < 3; axis++) {
    let coordinate = 0;
    const low = 2 * axis * count;
    for (let i = 0; i < count; i++) {
      coordinate = (coordinate + bytes[low + i] + (bytes[low + i + count] << 8)) & 65535;
      const offset = 8 * i + 2 * axis;
      data[offset] = coordinate;
      data[offset + 1] = coordinate >> 8;
    }
  }
  for (let i = 0; i < count; i++) {
    data[i * 8 + 6] = bytes[6 * count + i];
    data[i * 8 + 7] = bytes[7 * count + i];
  }
  return data;
}

const vertex = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec2 survey;
uniform mat3 view;
uniform vec2 scale;
uniform float reveal;
uniform float radius;
out vec3 ink;

// Ground, foliage, abutments, superstructure, pavement, rails, signs and piers.
const vec3 classes[9] = vec3[9](
  vec3(130.), vec3(177.,161.,135.), vec3(61.,110.,79.),
  vec3(186.,82.,49.), vec3(30.,75.,99.), vec3(44.,110.,141.),
  vec3(223.,145.,41.), vec3(130.), vec3(186.,82.,49.)
);

void main() {
  vec3 p = position * 0.01;
  vec3 v = view * (p - vec3(-0.75,0.,1.8));
  gl_Position = vec4(v.xy * scale, v.z / 65., 1.);
  int id = int(survey.y);
  float grey = clamp(0.91 * survey.x - 6., 23., 178.);
  vec3 raw = vec3(grey * 0.91, grey * 0.97, grey);
  float shade = clamp((survey.x - 113.) / 165., -0.5, 0.62);
  vec3 labelled = classes[id] * (1. + shade * .56) + shade * 23.;

  // A narrow spatial boundary, perpendicular to the bridge axis, reveals the labels.
  float frontier = mix(-32., 32., reveal);
  float covered = 1. - smoothstep(frontier - .75, frontier + .75, p.x);
  ink = mix(raw, labelled, covered) / 255.;
  gl_PointSize = radius * (id == 2 ? .86 : (id == 6 ? 1.10 : 1.));
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 ink;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = dot(p,p);
  if (r > .25) discard;
  float alpha = 1. - smoothstep(.10,.25,r);
  color = vec4(ink * alpha, alpha);
}`;

function makeRenderer(gl, data) {
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  gl.useProgram(program);
  const uniform = name => gl.getUniformLocation(program, name);
  const view = uniform('view');
  const scale = uniform('scale');
  const reveal = uniform('reveal');
  const radius = uniform('radius');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 3, gl.SHORT, false, 8, 0);
  gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 8, 6);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return (yaw, pitch, fraction) => {
    const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
    const x = Math.cos(a), y = Math.sin(a), c = Math.cos(b), s = Math.sin(b);
    const aspect = canvas.width / canvas.height;
    const span = Math.max(2 * (30.4 * Math.abs(x) + 11.6 * Math.abs(y)), 32.8 * aspect);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(view, false, [x, y*s, y*c, -y, x*s, x*c, 0, c, -s]);
    gl.uniform2f(scale, 2 / span, 2 * aspect / span);
    gl.uniform1f(radius, Math.max(1.45, canvas.width / 475));
    gl.uniform1f(reveal, fraction);
    gl.drawArrays(gl.POINTS, 0, data.length / 8);
  };
}

function animate(draw, interactive) {
  const period = 16000, start = 1000, sweep = 6000, hold = 4600;
  let time = reduced.matches ? start + sweep : 0;
  let playing = !reduced.matches, inView = true, frame = 0, last = null;
  let direction = 43, elevation = 18, drag, lost = false;
  let baseAngle = direction, basePitch = elevation;

  function paint() {
    draw(direction, elevation, range.valueAsNumber / 100);
    if (!interactive) return;
    const degrees = Math.round(direction) % 360;
    if (canvas.getAttribute('aria-valuenow') !== String(degrees)) {
      canvas.setAttribute('aria-valuenow', degrees);
      canvas.setAttribute('aria-valuetext', degrees + ' degrees');
    }
  }
  function resize() {
    if (!interactive) return paint();
    const w = Math.round(Math.min(1640, canvas.clientWidth * 2));
    if (w === 0) return;
    canvas.width = w;
    canvas.height = Math.round(w * canvas.clientHeight / canvas.clientWidth);
    paint();
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (last !== null && now - last < 32) return;
    time = (time + (last === null ? 0 : Math.min(now - last, 120))) % period;
    last = now;
    const progress = Math.min(1, Math.max(0,
      Math.min((time - start) / sweep, (period - time) / (period - start - sweep - hold))));
    range.value = progress * 100;
    const phase = 2 * Math.PI * time / period;
    direction = (360 + baseAngle + 6 * Math.sin(phase)) % 360;
    elevation = basePitch + 1.65 * Math.sin(phase * 2);
    paint();
  }

  function updatePlayback() {
    cancelAnimationFrame(frame);
    last = null;
    toggle.setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation');
    toggle.title = toggle.getAttribute('aria-label');
    toggle.dataset.playing = String(playing);
    if (playing && inView && !lost && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function pause() {
    playing = false;
    updatePlayback();
  }
  function compare(value) {
    pause();
    range.value = value;
    time = start + sweep * range.valueAsNumber / 100;
    paint();
  }

  toggle.addEventListener('click', () => {
    playing = !playing;
    if (playing) {
      // Continue around the visitor's chosen viewpoint without snapping back.
      const phase = 2 * Math.PI * time / period;
      baseAngle = direction - 6 * Math.sin(phase);
      basePitch = 18;
    }
    updatePlayback();
  });
  range.addEventListener('input', () => compare(range.value));
  range.addEventListener('pointerdown', pause);
  range.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    compare(range.valueAsNumber + (['ArrowLeft', 'ArrowDown'].includes(e.key) ? -5 : 5));
  });
  controls.querySelectorAll('[data-level]').forEach(button => {
    button.addEventListener('click', () => compare(button.dataset.level));
  });
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = { start: e.clientX, angle: direction };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.start;
    if (Math.abs(dx) < 3 && playing) return;
    if (playing) pause();
    direction = ((drag.angle + dx * 215 / canvas.clientWidth) % 360 + 360) % 360;
    paint();
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  canvas.addEventListener('keydown', e => {
    const angles = { ArrowRight: direction + 5, ArrowLeft: direction - 5,
      ArrowUp: direction + 5, ArrowDown: direction - 5, Home: 0, End: 359 };
    if (!Object.hasOwn(angles, e.key)) return;
    e.preventDefault();
    pause();
    direction = (angles[e.key] + 360) % 360;
    paint();
  });

  reduced.addEventListener('change', e => { if (e.matches) compare(100); });
  document.addEventListener('visibilitychange', updatePlayback);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updatePlayback();
  }).observe(figure);
  new ResizeObserver(resize).observe(canvas);
  controls.hidden = false;
  canvas.tabIndex = interactive ? 0 : -1;
  range.value = reduced.matches ? 100 : 0;
  resize();
  if (interactive) figure.classList.add('live');
  updatePlayback();
  return available => {
    lost = !available;
    figure.classList.toggle('live', available);
    controls.hidden = lost;
    canvas.tabIndex = lost ? -1 : 0;
    if (available) resize();
    updatePlayback();
  };
}

// Both fallback frames are renderings of the same returns at the same viewpoint.
async function fixedView() {
  const raw = new Image();
  raw.alt = '';
  raw.src = new URL('img/scan.webp', import.meta.url);
  await raw.decode();
  canvas.before(raw);
  // Keep the segmented frame underneath the sliding grayscale layer.
  figure.querySelector('source').remove();
  animate((_, __, fraction) => {
    raw.style.clipPath = 'inset(0 0 0 ' + (fraction * 100) + '%)';
  }, false);
}

async function start() {
  if (!('DecompressionStream' in window)) return fixedView();
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return fixedView();
  let points, renderer;
  try {
    points = await loadPoints();
    renderer = makeRenderer(gl, points);
  } catch {
    return fixedView();
  }
  const setAvailable = animate((...args) => renderer(...args), true);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    setAvailable(false);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = makeRenderer(gl, points);
    setAvailable(true);
  });
}

if ('ResizeObserver' in window && 'IntersectionObserver' in window) {
  start().catch(() => { controls.hidden = true; });
}
