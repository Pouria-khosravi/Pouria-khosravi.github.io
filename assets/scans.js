import * as THREE from './three.min.js'
import { linkSections } from './section.js'

async function read(path) {
  const request = await fetch(new URL('labs/' + path, import.meta.url))
  if (!request.ok) throw new Error('Sample unavailable')
  return request
}

async function unpack(name, dimensions) {
  const blob = await read(name + '.pack')
  const stream = blob.body.pipeThrough(new DecompressionStream('gzip'))
  return decodePoints(new Uint8Array(await new Response(stream).arrayBuffer()), dimensions)
}

// Each millimetre coordinate is a 16-bit delta, low bytes then high bytes.
export function decodePoints(bytes, dimensions) {
  const n = bytes.length / (dimensions * 2)
  if (!n || !Number.isInteger(n)) throw new Error('Incomplete survey data')
  const points = new Int16Array(n * dimensions)
  for (let j = 0; j < dimensions; j++) {
    let v = 0
    const start = 2 * n * j
    for (let i = 0; i < n; i++) {
      v = (v + bytes[start + i] + (bytes[start + n + i] << 8)) & 65535
      points[i * dimensions + j] = v
    }
  }
  return points
}

// Large point layers are allocated once and uploaded without a second copy.
function triples(values) {
  const floats = values instanceof Float32Array ? values : new Float32Array(values)
  return new THREE.BufferAttribute(floats, 3)
}

function geometry(xyz) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', triples(xyz))
  return g
}
function line(scene, coords, color, width = 1) {
  const material = new THREE.LineBasicMaterial({ color, linewidth: width, depthTest: false })
  const object = new THREE.Line(geometry(coords.flat()), material)
  object.renderOrder = 8
  scene.add(object)
  return object
}

function mesh(scene, part, color, options = {}) {
  const g = geometry(part.v.flat())
  const faces = part.f.filter(row => options.glass === undefined || Boolean(row[3]) === options.glass)
  g.setIndex(faces.flatMap(face => face.slice(0, 3)))
  g.computeVertexNormals()
  const material = new THREE.MeshLambertMaterial({
    color, side: THREE.DoubleSide, flatShading: true,
    transparent: true, opacity: options.opacity ?? 1, polygonOffset: true, polygonOffsetUnits: 1
  })
  const surface = new THREE.Mesh(g, material)
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(g, options.wire ? .05 : 17),
    new THREE.LineBasicMaterial({ color: options.wire ? 0x203841 : 0x102e33, transparent: true, opacity: options.wire ? .22 : .64 })
  )
  if (!options.glass) surface.add(edges)
  scene.add(surface)
  return surface
}

function points(scene, xyz, rgb, size) {
  const g = geometry(xyz)
  g.setAttribute('color', triples(rgb))
  const dots = new THREE.PointsMaterial({ vertexColors: true, size, sizeAttenuation: false })
  const obj = new THREE.Points(g, dots)
  obj.userData.pointSize = size
  scene.add(obj)
  return obj
}

function opening(scene, raw, parts) {
  const xyz = [], rgb = []
  const wallColor = new THREE.Color(0x477f91), revealColor = new THREE.Color(0xf4b668)
  for (let i = 0; i < raw.length; i += 3) {
    const x = raw[i], y = raw[i + 1], z = raw[i + 2]
    xyz.push(x, y, z)
    const col = y > -130 ? revealColor : wallColor
    const k = .74 + ((i * 197) % 256) / 512
    rgb.push(col.r * k, col.g * k, col.b * k)
  }
  const survey = points(scene, xyz, rgb, 1.86)
  const wall = mesh(scene, parts[0], 0xe7d6b7)
  const frame = mesh(scene, parts[1], 0x327887, { glass: false })
  const glazing = mesh(scene, parts[1], 0x80b3c5, { glass: true, opacity: .46 })
  const outline = line(scene, [[-900,-162,900],[900,-162,900],[900,-162,2700],[-900,-162,2700],[-900,-162,900]], 0xd87736)
  return {
    survey: [survey],
    initial: [27, 10],
    bounds: [[-1790,-162,0],[1790,162,3430]],
    mode(choice) {
      survey.visible = choice !== 'model'
      wall.visible = glazing.visible = frame.visible = choice !== 'scan'
      wall.material.opacity = choice === 'fit' ? .34 : 1
      wall.material.depthWrite = choice !== 'fit'
      outline.visible = choice === 'fit'
      scene.background = new THREE.Color(choice === 'scan' ? 0x172b32 : 0xecece5)
    }
  }
}

function terrain(scene, raw, data, render) {
  const counts = [0, 0, 0, 0, 0]
  for (let i = 3; i < raw.length; i += 4) counts[raw[i]]++
  const layers = counts.map(n => ({
    xyz: new Float32Array(3 * n),
    rgb: new Float32Array(3 * n),
    gray: new Float32Array(3 * n),
    offset: 0
  }))
  const ground = []
  const colors = [0x435964, 0xcb6e30, 0xa99963, 0x7a5138, 0x335942].map(hex => new THREE.Color(hex))
  for (let i = 0; i < raw.length; i += 4) {
    const x = raw[i], y = raw[i + 1], z = raw[i + 2], cls = raw[i + 3]
    const group = layers[cls]
    if (cls < 3) ground.push([x, y, z])
    const j = group.offset
    group.offset += 3
    group.xyz[j] = x
    group.xyz[j + 1] = y
    group.xyz[j + 2] = z
    const c = colors[cls]
    const rough = (((x * 173 + y * 67 + z * 53) & 511) / 512 - .5)
    const light = cls === 4 ? (.49 + .000065 * z + .24 * Math.sin(.0019*x + .0021*z) * Math.sin(.001*y + .005*z) + rough * .98) : 1 + .53 * rough
    const f = cls === 4 ? Math.max(0, (z - 1000) / 13000) : 0
    group.rgb[j] = c.r * light + .087 * f
    group.rgb[j + 1] = c.g * light + .12 * f
    group.rgb[j + 2] = c.b * light + .023 * f
    const k = .27 + z / 22500 + rough * .33
    group.gray[j] = k * .82
    group.gray[j + 1] = k * .95
    group.gray[j + 2] = k
  }
  const survey = layers.map(({ xyz, rgb, gray }, i) => {
    const obj = points(scene, xyz, rgb, [1.79, 2.52, 1.86, 1.87, 1.32][i])
    obj.userData.rgb = obj.geometry.getAttribute('color')
    obj.userData.gray = triples(gray)
    return obj
  })
  const bed = data.parts.map((part, i) => mesh(scene, part, i ? 0xbdb576 : 0x68828c, { wire: true }))
  const curb = line(scene, data.parts[1].edge, 0xca622b)
  curb.material.depthTest = true
  const cut = line(scene, [[0,0,0],[0,0,0],[0,0,0],[0,0,0]], 0xa23a1c)
  const pins = points(scene, [0,0,0,0,0,0], [1,.17,.025,1,.17,.025], 6)
  pins.material.depthTest = false
  pins.renderOrder = 10
  pins.frustumCulled = cut.frustumCulled = false
  const boxes = [
    [[-9050,-10300,-300],[9900,12880,14280]],
    [[-9050,-10300,-300],[9050,10320,690]]
  ]
  function updateLine(values) {
    for (const [object, entries] of [[cut,values],[pins, [values[0],values[3]]]]) {
      const attrib = object.geometry.attributes.position
      attrib.array.set(entries.flat())
      attrib.needsUpdate = true
    }
    render()
  }
  // Build the index only once, after the first paint.
  setTimeout(() => linkSections(ground, data, updateLine), 0)
  return {
    survey: [...survey, pins],
    initial: [69, 23],
    bounds: boxes[0],
    mode(choice, trees) {
      scene.background = new THREE.Color(choice === 'scan' ? 0x152931 : 0xeeefe9)
      this.bounds = boxes[trees ? 0 : 1]
      survey.forEach((obj, i) => {
        obj.visible = i > 2 ? trees : choice !== 'model'
        obj.geometry.setAttribute('color', choice === 'scan' ? obj.userData.gray : obj.userData.rgb)
      })
      bed.forEach(obj => { obj.visible = choice === 'model' })
      curb.visible = choice === 'model'
      cut.material.color.setHex(choice === 'scan' ? 0xffc478 : 0xa23a1c)
    }
  }
}

function orbit(root, canvas, gl, raw, data) {
  const grade = root.dataset.lab === 'terrain'
  const stage = canvas.parentElement
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 180000)
  camera.up.set(0, 0, 1)
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  const sun = new THREE.DirectionalLight(0xffefd6, 2.25)
  sun.position.set(-2.1, -2.6, 4)
  scene.add(sun, new THREE.AmbientLight(0xe4f0ff, 1.68))
  const model = grade ? terrain(scene, raw, data, schedule) : opening(scene, raw, data)
  let [az, el] = model.initial
  let drag, frame, available = true
  const checks = root.querySelector('input[type=checkbox]')
  const buttons = root.querySelectorAll('[data-mode]')
  const reset = root.querySelector('.reset')
  const box = new THREE.Vector3()
  let choice
  // Project a sparse sample onto the current view basis to keep the crop framed
  // while orbiting. The two sides of the comparison share a single camera.
  const extent = []
  if (grade) {
    for (let i = 0; i < raw.length; i += 4 * 39) extent.push([raw[i], raw[i+1], raw[i+2], raw[i+3]])
  } else {
    for (const x of [-1790, 1790]) for (const y of [-168, 168]) for (const z of [0, 3430]) extent.push([x,y,z,0])
  }
  function draw() {
    frame = 0
    const width = stage.clientWidth, height = stage.clientHeight
    if (!available || !width || !height) return
    const rad = Math.PI / 180, alpha = az * rad, theta = el * rad
    const dir = new THREE.Vector3(Math.sin(alpha) * Math.cos(theta), -Math.cos(alpha) * Math.cos(theta), Math.sin(theta))
    const across = new THREE.Vector3().crossVectors(camera.up, dir).normalize()
    const above = new THREE.Vector3().crossVectors(dir, across)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const [x, y, z, cls] of extent) {
      if (grade && !checks.checked && cls > 2) continue
      box.set(x, y, z)
      const u = box.dot(across), v = box.dot(above)
      x0 = Math.min(x0, u); x1 = Math.max(x1, u)
      y0 = Math.min(y0, v); y1 = Math.max(y1, v)
    }
    const ratio = width / height
    const span = Math.max((x1 - x0) / ratio, y1 - y0, grade ? 5000 : 2950) * (grade ? 1.14 : 1.20)
    const target = across.multiplyScalar((x0 + x1) / 2).addScaledVector(above, (y0 + y1) / 2)
    camera.position.copy(target).addScaledVector(dir, 60000)
    camera.lookAt(target)
    camera.left = -span * ratio / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    if (canvas.width !== Math.floor(width * renderer.getPixelRatio()) || canvas.height !== Math.floor(height * renderer.getPixelRatio())) {
      renderer.setSize(width, height, false)
    }
    for (const dots of model.survey) {
      const multiplier = grade && !checks.checked ? 1.12 : 1
      dots.material.size = Math.max(.85, dots.userData.pointSize * Math.min(1.65, height / 465) * multiplier)
    }
    renderer.render(scene, camera)
    canvas.setAttribute('aria-valuenow', String(Math.floor(az)))
    canvas.setAttribute('aria-valuetext', Math.round(az) + ' degrees, tilt ' + Math.round(el) + ' degrees')
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function rotate(x, y) {
    az = ((x % 360) + 360) % 360
    el = Math.max(-8, Math.min(86, y))
    schedule()
  }
  function change() {
    choice = root.querySelector('[data-mode][aria-pressed=true]').dataset.mode
    root.dataset.mode = choice
    root.dataset.trees = String(Boolean(checks?.checked))
    model.mode(choice, checks?.checked)
    schedule()
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return
    drag = { x: event.clientX, y: event.clientY, az, el }
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener('pointermove', event => {
    if (!drag || !event.isPrimary) return
    rotate(drag.az - (event.clientX - drag.x) * .55, drag.el + (event.clientY - drag.y) * .32)
  })
  canvas.addEventListener('lostpointercapture', () => { drag = undefined })
  canvas.addEventListener('keydown', e => {
    const delta = { ArrowRight: [8,0], ArrowLeft: [-8,0], ArrowUp: [0,5], ArrowDown: [0,-5] }[e.key]
    if (delta) { e.preventDefault(); rotate(az + delta[0], el + delta[1]) }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); rotate(e.key === 'Home' ? 0 : 359, el) }
  })
  for (const button of buttons) button.addEventListener('click', () => {
    for (const b of buttons) b.setAttribute('aria-pressed', b === button ? 'true' : 'false')
    change()
  })
  if (checks) {
    checks.parentElement.hidden = false
    checks.addEventListener('change', change)
  }
  root.querySelector('.modes').hidden = false
  canvas.hidden = false
  canvas.tabIndex = 0
  reset.hidden = false
  reset.addEventListener('click', () => rotate(...model.initial))
  change()
  draw()
  root.classList.add('rendered')
  new ResizeObserver(schedule).observe(stage)
  new IntersectionObserver(([entry]) => { if (entry.isIntersecting) schedule() }).observe(stage)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule() })
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    available = false
    root.classList.remove('rendered')
    canvas.hidden = reset.hidden = root.querySelector('.modes').hidden = true
    if (checks) checks.parentElement.hidden = true
  })
  canvas.addEventListener('webglcontextrestored', () => {
    available = true
    canvas.hidden = reset.hidden = root.querySelector('.modes').hidden = false
    if (checks) checks.parentElement.hidden = false
    root.classList.add('rendered')
    schedule()
  })
}

export async function inspect(root) {
  const name = root.dataset.lab, grade = name === 'terrain'
  const canvas = root.querySelector('canvas')
  const [raw, data] = await Promise.all([
    unpack(name, grade ? 4 : 3),
    read(grade ? 'toposolid.json' : 'window.json').then(r => r.json())
  ])
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' })
  if (gl) return orbit(root, canvas, gl, raw, data)
  if (grade) {
    const ground = []
    for (let i = 0; i < raw.length; i += 4) if (raw[i + 3] < 3) ground.push([raw[i],raw[i+1],raw[i+2]])
    linkSections(ground, data, () => {})
  }
  root.dataset.static = 'true'
  const buttons = root.querySelectorAll('[data-mode]')
  root.querySelector('.modes').hidden = false
  for (const button of buttons) button.addEventListener('click', () => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
    root.dataset.mode = button.dataset.mode
    root.querySelector('.standin').src = 'assets/views/' + name + '-' + button.dataset.mode + '.webp'
  })
}
