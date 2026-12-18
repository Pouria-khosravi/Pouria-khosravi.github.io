// All inputs are in the same local millimetre frame as the exported Revit faces.
const svgNS = 'http://www.w3.org/2000/svg'
function mark(svg, tag, props, label) {
  const node = document.createElementNS(svgNS, tag)
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v)
  if (label) node.textContent = label
  svg.append(node)
  return node
}

// The interval [lo, hi) is one subtree. Its midpoint stores the splitting
// point. Partitioning indices in place keeps the original survey intact.
export function makeIndex(points) {
  const ids = new Uint32Array(points.length)
  for (let i = 0; i < ids.length; i++) ids[i] = i
  const leafSize = 16

  function partition(lo, hi, mid, axis) {
    // Quickselect only the median. Equal coordinates are common in scan lines.
    while (lo < hi) {
      const pivot = points[ids[(lo + hi) >> 1]][axis]
      let i = lo, j = hi
      while (i <= j) {
        while (points[ids[i]][axis] < pivot) i++
        while (points[ids[j]][axis] > pivot) j--
        if (i <= j) {
          const t = ids[i]
          ids[i++] = ids[j]
          ids[j--] = t
        }
      }
      if (mid <= j) hi = j
      else if (mid >= i) lo = i
      else return
    }
  }

  function build(lo, hi, axis) {
    if (hi - lo <= leafSize) return
    const mid = (lo + hi) >> 1
    partition(lo, hi - 1, mid, axis)
    const next = (axis + 1) % 3
    build(lo, mid, next)
    build(mid + 1, hi, next)
  }
  build(0, ids.length, 0)

  return function nearest(q, k = 16) {
    const best = []
    if (k < 1) return best
    function offer(p) {
      const d2 = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
      let i = best.length
      while (i > 0 && best[i - 1].d2 > d2) i--
      if (i < k) {
        best.splice(i, 0, { point: p, d2 })
        if (best.length > k) best.pop()
      }
    }
    function visit(lo, hi, axis) {
      if (hi - lo <= leafSize) {
        for (let i = lo; i < hi; i++) offer(points[ids[i]])
        return
      }
      const mid = (lo + hi) >> 1
      const p = points[ids[mid]], delta = q[axis] - p[axis]
      const next = (axis + 1) % 3
      offer(p)
      if (delta < 0) visit(lo, mid, next)
      else visit(mid + 1, hi, next)
      // Only cross the plane if it intersects the current search radius.
      if (best.length < k || delta * delta <= best[k - 1].d2) {
        if (delta < 0) visit(mid + 1, hi, next)
        else visit(lo, mid, next)
      }
    }
    visit(0, ids.length, 0)
    return best
  }
}

function sectionSegments(part, project) {
  const segments = []
  for (const face of part.f) {
    if (face.some(i => part.v[i][2] < 0)) continue
    const tri = face.map(i => project(part.v[i]))
    const hits = []
    for (let j = 0; j < 3; j++) {
      const [x, z, t] = tri[j], [u, h, v] = tri[(j + 1) % 3]
      if (Math.abs(t) < 1e-6) hits.push([x, z])
      if (t * v < 0) {
        const f = t / (t - v)
        hits.push([x + f * (u - x), z + f * (h - z)])
      }
    }
    if (hits.length === 2) segments.push(hits)
  }
  return segments
}

export function linkSections(ground, { parts }, drawLine) {
  const input = document.getElementById('station')
  const plot = document.getElementById('profile-plot')
  const nearest = makeIndex(ground)
  const edge = parts[0].edge
  let fetchID = 0
  async function report(probe, hits) {
    const id = ++fetchID
    const heights = hits.map(v => v.point[2] / 1000).sort((a,b) => a - b)
    const result = {
      count: hits.length, height: (heights[7] + heights[8]) / 2,
      radius: Math.sqrt(hits.at(-1).d2) / 1000, fromApi: false
    }
    if (['localhost','127.0.0.1','[::1]'].includes(location.hostname) && new URLSearchParams(location.search).get('api') === 'local') {
      const [x,y,z] = probe.map(v => v / 1000)
      try {
        const res = await fetch('/api/ground?' + new URLSearchParams({x, y, z}))
        if (!res.ok) throw Error()
        const data = await res.json()
        Object.assign(result, { count: data.count, height: data.height_m, radius: data.radius_m, fromApi: true })
      } catch { /* The same k-d query remains available in the browser. */ }
    }
    if (id === fetchID) document.dispatchEvent(new CustomEvent('survey:probe', { detail: result }))
  }
  function select() {
    const n = Number(input.value) - 1
    const [x, y, low] = edge[n], high = parts[1].edge[n][2]
    const dx = edge[n + 1][0] - edge[n - 1][0]
    const dy = edge[n + 1][1] - edge[n - 1][1]
    const length = Math.hypot(dx, dy), a = -dy / length, b = dx / length
    const at = (u, h) => [x + a * u, y + b * u, h]
    const project = ([i, j, h]) => [(i - x) * a + (j - y) * b, h, (i - x) * b - (j - y) * a]
    const probe = at(-145, low), road = nearest(probe)
    report(probe, road)
    const neighbours = [...road, ...nearest(at(145, high))]
    const rise = high - low
    document.getElementById('rise').textContent = rise + ' mm rise'
    input.setAttribute('aria-valuetext', 'Section ' + (n + 1) + ', ' + rise + ' millimetres of rise')
    document.getElementById('nearest').textContent = neighbours.length + ' neighbours in orange'
    plot.replaceChildren()
    plot.setAttribute('aria-label', 'Curb cross-section ' + (n + 1) + '. Modelled step of ' + rise + ' mm. Survey points in grey, nearest returns in orange.')
    const X = u => 380 + u * .48, Y = h => 106 - (h - low) * .48
    for (let k = -1; k < 4; k++) {
      mark(plot, 'path', { d: 'M0 ' + Y(low + k * 65) + ' h760', stroke: '#d8dad2', 'stroke-width': 1 })
    }
    for (const p of ground) {
      const dx = p[0] - x, dy = p[1] - y
      if (Math.abs(dx * b - dy * a) > 65) continue
      const u = dx * a + dy * b
      if (Math.abs(u) > 798) continue
      mark(plot, 'circle', { cx: X(u), cy: Y(p[2]), r: 2.45, fill: '#596c74', opacity: .63 })
    }
    for (const [i, part] of parts.entries()) {
      const paths = sectionSegments(part, project)
      const d = paths.map(([[u, h], [v, k]]) => 'M' + X(u) + ' ' + Y(h) + ' L' + X(v) + ' ' + Y(k)).join(' ')
      mark(plot, 'path', { d, stroke: i ? '#406647' : '#1a5369', fill: 'none', 'stroke-width': 3.5 })
    }
    mark(plot, 'line', { x1: 380, x2: 380, y1: Y(low), y2: Y(high), stroke: '#ab4920', 'stroke-width': 4 })
    for (const { point } of neighbours) {
      const [u, h] = project(point)
      mark(plot, 'circle', { cx: X(u), cy: Y(h), r: 3.65, fill: '#c05019' })
    }
    const label = { 'font-family': 'Source Sans 3, sans-serif', 'font-size': 20, 'font-weight': 600, fill: '#233739' }
    mark(plot, 'text', { x: 16, y: 33, ...label }, 'Asphalt')
    mark(plot, 'text', { x: 742, y: 149, 'text-anchor': 'end', ...label }, 'Planting bed')
    mark(plot, 'path', { d: 'M18 146h96m-96-6v10m96-10v10', stroke: '#465656', 'stroke-width': 2 })
    mark(plot, 'text', { x: 128, y: 152, ...label, 'font-size': 17 }, '20 cm')
    drawLine([at(-850, low + 48), at(0, low + 48), at(0, high + 48), at(850, high + 98)])
  }
  input.addEventListener('input', select)
  input.parentElement.hidden = false
  select()
}
