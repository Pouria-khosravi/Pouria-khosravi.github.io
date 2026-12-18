// A rectilinear camera inside an equirectangular panorama. Heading zero
// points at the top of the plan. Positive angles rotate clockwise.
const radians = Math.PI / 180
const field = 86 * radians
const bitmaps = new Map()
const src = station => 'assets/views/view-' + station + '.webp'
export function imageFor(station) {
  if (!bitmaps.has(station)) {
    const photo = new Image()
    photo.src = src(station)
    bitmaps.set(station, photo.decode().then(() => photo).catch(error => {
      bitmaps.delete(station)
      throw error
    }))
  }
  return bitmaps.get(station)
}

function shader(gl, type, source) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, '#version 300 es\n' + source)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh))
  return sh
}

function cameraGL(canvas, gl) {
  const vertex = shader(gl, gl.VERTEX_SHADER, 'out vec2 pos; void main(){' +
    'pos = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position=vec4(pos,0.,1.);}')
  const fragment = shader(gl, gl.FRAGMENT_SHADER, [
    'precision highp float; in vec2 pos; out vec4 pixel;',
    'uniform sampler2D pano; uniform vec4 camera;',
    'void main(){',
    ' vec2 p = pos * camera.zw;',
    ' float cy = cos(camera.y), sy = sin(camera.y);',
    ' float forward = cy - p.y * sy;',
    ' float theta = atan(p.x,forward) + camera.x;',
    ' float el = atan(sy + p.y * cy, length(vec2(p.x,forward)));',
    ' pixel=texture(pano,vec2(.5+theta/6.28318530718, .5-el/3.14159265359));',
    '}'
  ].join('\n'))
  const program = gl.createProgram()
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const camera = gl.getUniformLocation(program, 'camera')
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  let current = null
  return (photo, view) => {
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio)
    if (!w || !h || gl.isContextLost()) return
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    gl.viewport(0, 0, w, h)
    if (current !== photo) {
      let surface = photo
      if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < photo.naturalWidth) {
        surface = document.createElement('canvas')
        surface.width = gl.getParameter(gl.MAX_TEXTURE_SIZE)
        surface.height = surface.width / 2
        surface.getContext('2d').drawImage(photo, 0, 0, surface.width, surface.height)
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, surface)
      gl.generateMipmap(gl.TEXTURE_2D)
      current = photo
    }
    const scale = Math.tan(field / 2)
    gl.uniform4f(camera, view.yaw * radians, view.pitch * radians, scale, scale * h / w)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}

// Low resolution version for saved thumbnails and browsers with WebGL disabled.
export function camera2D(canvas, maxWidth) {
  const ctx = canvas.getContext('2d')
  const source = document.createElement('canvas')
  const temp = source.getContext('2d', { willReadFrequently: true })
  const width = maxWidth < 250 ? 768 : 2048, height = width / 2
  source.width = width
  source.height = height
  let current, frame
  return (photo, view) => {
    if (!canvas.clientWidth) return
    const w = Math.min(maxWidth, Math.round(canvas.clientWidth * 1.35))
    const h = Math.max(1, Math.round(w * canvas.clientHeight / canvas.clientWidth))
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w
      canvas.height = h
    }
    if (photo !== current) {
      temp.drawImage(photo, 0, 0, width, height)
      frame = new Uint32Array(temp.getImageData(0, 0, width, height).data.buffer)
      current = photo
    }
    const image = ctx.createImageData(w, h)
    const buffer = new Uint32Array(image.data.buffer)
    const t = Math.tan(field/2) * 2 / w
    const s = Math.sin(view.pitch * radians), c = Math.cos(view.pitch * radians)
    for (let j = 0; j < h; j++) {
      const y = (h / 2 - j - .5) * t
      const forward = c - y * s, up = s + y * c
      for (let i = 0; i < w; i++) {
        const x = (i + .5 - w / 2) * t
        const u = Math.floor((1.5 + (Math.atan2(x,forward) + view.yaw * radians)/(2*Math.PI)) * width) % width
        const v = Math.floor((.5 - Math.atan2(up, Math.sqrt(x*x + forward*forward))/Math.PI) * height)
        buffer[j*w + i] = frame[Math.min(height-1, v)*width + u]
      }
    }
    ctx.putImageData(image, 0, 0)
  }
}

export function createCamera(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'low-power' })
  return gl ? cameraGL(canvas, gl) : camera2D(canvas, 620)
}
