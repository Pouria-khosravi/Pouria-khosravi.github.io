// Progressive enhancements for the illustrations on the CV page.
const select = s => document.querySelector(s)
const all = s => [...document.querySelectorAll(s)]
const motion = matchMedia('(prefers-reduced-motion: no-preference)')
const desktop = matchMedia('(min-width: 951px) and (min-height: 640px)')

function nearby(element, run, margin = '550px') {
  const start = () => Promise.resolve().then(() => run(element)).catch(() => {
    element.dataset.static = 'true'
  })
  if (!('IntersectionObserver' in window)) return start()
  const observer = new IntersectionObserver(entries => {
    if (entries.some(item => item.isIntersecting)) {
      observer.disconnect()
      start()
    }
  }, { rootMargin: margin })
  observer.observe(element)
}

function choose(nodes, key, action) {
  function pick(button) {
    for (const other of nodes) other.setAttribute('aria-pressed', String(other === button))
    action(button.dataset[key])
  }
  for (const b of nodes) b.addEventListener('click', () => pick(b))
  pick(nodes.find(b => b.getAttribute('aria-pressed') === 'true') || nodes[0])
  nodes[0].parentElement.hidden = false
}

function story() {
  const root = select('.story')
  const board = select('.story-board')
  const chapters = all('.chapter')
  const tabs = all('.story-switch button')
  const media = all('.scene-pane')
  const index = all('.index a')
  const content = index.map(a => select(a.hash))
  let active = -1, boundary = -1, tick = 0, selected = null
  function display(i) {
    root.dataset.panel = String(i)
    for (let j = 0; j < 2; j++) {
      tabs[j].setAttribute('aria-pressed', String(j === i))
      media[j].inert = desktop.matches && i !== j
    }
    active = i
  }
  function update() {
    tick = 0
    const point = innerHeight * .54
    const next = chapters[1].getBoundingClientRect().top <= point ? 1 : 0
    if (next !== boundary || desktop.matches !== root.classList.contains('paired')) {
      boundary = next
      root.classList.toggle('paired', desktop.matches)
      select('.story-switch').hidden = !desktop.matches
      if (!board.contains(document.activeElement) || !document.activeElement.matches(':focus-visible') || active < 0 || !desktop.matches) display(next)
    }
    const current = content.findLastIndex(item => item.getBoundingClientRect().top <= Math.min(innerHeight * .4, 240))
    const entry = index[Math.max(0, current)]
    if (selected !== entry) {
      selected?.removeAttribute('aria-current')
      entry.setAttribute('aria-current', 'location')
      selected = entry
    }
  }
  function schedule() {
    if (!tick) tick = requestAnimationFrame(update)
  }
  for (const tab of tabs) tab.addEventListener('click', () => display(+tab.dataset.panel))
  for (const event of ['scroll', 'resize', 'pageshow']) addEventListener(event, schedule, { passive: true })
  desktop.addEventListener('change', update)
  update()
}

function compare() {
  const control = select('#wipe'), wrap = control.parentElement
  let touched = false
  function position(v) {
    control.value = Math.round(v)
    wrap.style.setProperty('--split', v + '%')
    control.setAttribute('aria-valuetext', Math.round(v) + '% scan, ' + Math.round(100 - v) + '% reference')
  }
  control.hidden = false
  position(Number(control.value))
  control.addEventListener('input', () => {
    touched = true
    position(Number(control.value))
  })
  for (const event of ['pointerdown', 'keydown', 'focus']) {
    control.addEventListener(event, () => { touched = true })
  }
  // One short reveal on entry. Direct control always takes precedence.
  if (!motion.matches) return
  nearby(wrap, async () => {
    await Promise.all([...wrap.querySelectorAll('img')].map(img => img.decode()))
    const start = performance.now()
    function reveal(t) {
      if (touched) return
      const u = Math.min(1, Math.max(0, (t - start) / 1400))
      if (motion.matches && u < 1) {
        position(48 + 28 * Math.sin(Math.PI * u) ** 2)
        requestAnimationFrame(reveal)
      } else position(48)
    }
    requestAnimationFrame(reveal)
  }, '-12% 0px')
}

async function data(file) {
  const response = await fetch('assets/' + file)
  if (!response.ok) throw new Error('Sample unavailable')
  return response.json()
}

// The box, saved mask and difference are evaluated in the same source pixels.
function detailsFor(items) {
  const panel = select('#detail')
  if (!panel.showModal) return
  const canvas = panel.querySelector('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })
  const labels = { photo: 'Photograph', box: 'Enclosing box', mask: 'Saved mask in green', extra: 'Pixels inside the box and outside the mask in orange' }
  const format = n => n.toLocaleString('en-US')
  let selected, current
  function draw(mode) {
    current = mode
    if (!selected) return
    const { cell, source, item: { w, h, bbox: [x,y,width,height], px } } = selected
    const img = cell.querySelector('img')
    const area = width * height
    canvas.width = w
    canvas.height = h
    canvas.setAttribute('aria-label', img.alt + '. ' + labels[mode])
    ctx.drawImage(img, 0, 0, w, h)
    if (mode === 'extra' || mode === 'mask') {
      const pixels = ctx.getImageData(0, 0, w, h)
      const ink = mode === 'extra' ? [255, 142, 49] : [0, 189, 154]
      for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) {
        const k = 4 * (j * w + i)
        if ((source[k] > 127) !== (mode === 'mask')) continue
        for (let c = 0; c < 3; c++) pixels.data[k+c] = .42 * pixels.data[k+c] + .58 * ink[c]
      }
      ctx.putImageData(pixels, 0, 0)
    }
    if (mode === 'extra' || mode === 'box') {
      ctx.lineWidth = Math.max(1, h / 200)
      ctx.strokeStyle = mode === 'extra' ? '#ffd4a7' : '#7effe2'
      ctx.strokeRect(x, y, width, height)
    }
    select('#coverage').textContent = ({
      photo: 'The cropped photograph measures ' + w + ' × ' + h + ' pixels.',
      box: 'The enclosing box measures ' + width + ' × ' + height + ' pixels, covering ' + format(area) + ' pixels in total.',
      mask: 'The saved mask covers ' + format(px) + ' pixels, or ' + Math.round(100 * px / area) + '% of the box.',
      extra: 'The orange area marks ' + format(area - px) + ' pixels inside the box but outside the saved mask (' + Math.round(100 * (area - px) / area) + '%).'
    })[mode]
  }
  choose(all('#detail [data-view]'), 'view', draw)
  for (const info of items) {
    const button = document.createElement('button')
    const name = info.cell.querySelector('span').textContent
    button.type = 'button'
    button.setAttribute('aria-label', 'Inspect ' + name.toLowerCase())
    button.setAttribute('aria-haspopup', 'dialog')
    button.addEventListener('click', async () => {
      const img = info.cell.querySelector('img')
      try { await img.decode() } catch { return }
      selected = info
      select('#detail-title').textContent = name
      draw(current)
      panel.showModal()
    })
    info.cell.append(button)
  }
  panel.addEventListener('click', event => {
    if (event.target !== panel) return
    const box = panel.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) panel.close()
  })
  select('#detections .hint').textContent = 'Select a close-up'
}

async function objects(root) {
  const cases = await data('objects/cases.json')
  const layers = await Promise.all(cases.map(async item => {
    const { name, w, h, bbox: [x,y,width,height], px } = item
    const cell = root.querySelector('[data-sample="' + name + '"]')
    const mask = new Image()
    mask.src = 'assets/objects/' + name + '.png'
    await mask.decode()
    const out = document.createElement('canvas')
    out.setAttribute('aria-hidden', 'true')
    out.width = w
    out.height = h
    const ctx = out.getContext('2d')
    ctx.drawImage(mask, 0, 0)
    const source = ctx.getImageData(0, 0, w, h).data
    const result = ctx.createImageData(w, h)
    const thickness = Math.max(1, Math.round(h / 155))
    const on = (x, y) => source[4*(y*w+x)] > 127
    // Trace the saved binary mask at its actual pixel resolution.
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (!on(i,j)) continue
      const t = thickness, edge = !on(i-t,j) || !on(i+t,j) || !on(i,j-t) || !on(i,j+t)
      result.data.set(edge ? [125, 255, 227, 255] : [4, 136, 115, 82], 4*(j*w+i))
    }
    const percent = Math.round(px * 100 / (width * height))
    cell.append(out)
    function paint(mode) {
      ctx.clearRect(0, 0, w, h)
      if (mode === 'mask') ctx.putImageData(result, 0, 0)
      if (mode === 'box') {
        ctx.lineWidth = thickness + 2
        ctx.strokeStyle = '#132f35'
        ctx.strokeRect(x, y, width, height)
        ctx.lineWidth = thickness
        ctx.strokeStyle = '#7dffe3'
        ctx.strokeRect(x, y, width, height)
      }
      cell.querySelector('span').dataset.ratio = percent + '%'
    }
    return { cell, item, source, paint }
  }))
  choose(all('#detections [data-layer]'), 'layer', mode => {
    root.dataset.layer = mode
    layers.forEach(layer => layer.paint(mode))
    select('#object-note').textContent = ({
      photo: 'Close-ups from survey panoramas, cropped to the individual fixtures.',
      box: 'The smallest axis-aligned box containing each saved mask.',
      mask: 'Saved masks. Each percentage is the fraction of the box covered by the mask.'
    })[mode]
  })
  detailsFor(layers)
}

async function ranking(root) {
  const scores = await data('objects/similarity.json')
  const control = select('#model-weight')
  const photos = [
    ['img/window.png', 'Window with a transom and roller shutter'],
    ['objects/query-1.png', 'Two-pane window with a transom'],
    ['objects/query-2.png', 'Window with a metal security grille']
  ]
  let query = 0
  function rank() {
    const weight = Number(control.value)
    const sorted = scores[query].map(([a,b], i) => ({ i, score: (a * (100-weight) + b * weight) / 100 }))
      .sort((a,b) => b.score - a.score)
    const labels = root.querySelectorAll('.weights b')
    labels[0].textContent = 100 - weight + '%'
    labels[1].textContent = weight + '%'
    control.setAttribute('aria-valuetext', weight + '% DINOv2 and ' + (100 - weight) + '% OpenCLIP')
    for (const [j, id] of ['#match-a','#match-b'].entries()) {
      const match = select(id)
      const row = sorted[j]
      match.src = 'assets/objects/match-' + row.i + '.png'
      match.nextElementSibling.querySelector('b').textContent = row.score.toFixed(3)
      match.alt = 'Rank ' + (j + 1) + ', window family ' + (row.i + 1) + ' of 36'
    }
  }
  control.addEventListener('input', rank)
  choose(all('#ranking [data-choice]'), 'choice', value => {
    query = Number(value)
    select('#query').src = 'assets/' + photos[query][0]
    select('#query').alt = photos[query][1]
    rank()
  })
  select('.weights').hidden = false
}

async function features() {
  const { pairs, fits } = await data('labs/matches.json')
  const input = select('#tolerance'), show = select('.outliers'), svg = select('#pair-overlay')
  // Sample the candidates consistently at every tolerance so the same
  // correspondence can change colour as it enters or leaves the consensus set.
  const sample = Array.from({ length: 28 }, (_, i) => Math.floor((i + .4) * pairs.length / 28))
  function update() {
    const fit = fits[Math.round(Number(input.value)*2)]
    const keep = new Set(fit.inliers)
    const includeBad = show.getAttribute('aria-pressed') === 'true'
    const layers = [[], []]
    for (const index of sample) {
      const [x,y,u,v] = pairs[index]
      const good = keep.has(index)
      if (!good && !includeBad) continue
      const color = good ? '#54f8d2' : '#ff9967'
      layers[good ? 0 : 1].push('<g stroke="' + color + '" fill="' + color +
        '"><path d="M' + x + ' ' + y + ' L' + (u+736) + ' ' + v + '"/><circle cx="' +
        x + '" cy="' + y + '" r="5.8"/><circle cx="' + (u+736) + '" cy="' + v + '" r="5.8"/></g>')
    }
    svg.innerHTML = layers.flat().join('')
    select('#threshold').textContent = input.value + ' px'
    input.setAttribute('aria-valuetext', input.value + ' pixels, ' + keep.size + ' inliers')
    select('#pair-score').textContent = keep.size + ' inliers out of ' + pairs.length + ' pairs'
    select('.line-key').textContent = includeBad ? 'Sample · green inliers, orange outliers' : 'Sample · inliers only'
  }
  input.addEventListener('input', update)
  show.addEventListener('click', () => {
    show.setAttribute('aria-pressed', String(show.getAttribute('aria-pressed') !== 'true'))
    update()
  })
  input.parentElement.hidden = false
  update()
}

function colourCode() {
  const pattern = /(?:["'][^"'\\\n]*(?:\\.[^"'\\\n]*)*["'])|(?:^|\s)#[^\n]*|\b(?:async|await|def|from|return|class|new|const|let|var|if|for|in|import|true|false|double|bool|float|int|void|None|public|private|using)\b|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_]\w*(?=\s*\()/gm
  for (const code of all('pre code')) {
    const source = code.textContent, output = document.createDocumentFragment()
    let last = 0
    for (const token of source.matchAll(pattern)) {
      output.append(source.slice(last, token.index))
      const el = document.createElement('span'), word = token[0]
      el.className = word.trim().startsWith('#') ? 'comment' :
        /^['"]|^\d/.test(word) ? 'literal' : /^\s*\(/.test(source.slice(token.index + word.length)) ? 'fn' : 'word'
      el.textContent = word
      output.append(el)
      last = token.index + word.length
    }
    output.append(source.slice(last))
    code.replaceChildren(output)
  }
}

function samples() {
  colourCode()
  const context = select('#code-context')
  const sources = {
    tree: ['#probe', 'Curb cross-section ↑', '16 neighbours on each side of the curb.'],
    three: ['#window', 'Revit comparison ↑', '22,717 simulated returns in the window view.'],
    react: ['#viewer', 'Panorama and floor plan ↑', 'Both panels use the same camera pose.'],
    api: ['#terrain', 'Survey sample ↑', 'The Python example queries the same survey.']
  }
  let keyNow
  function info() {
    const [href, label, note] = sources[keyNow]
    context.hidden = false
    const a = context.querySelector('a')
    a.href = href
    a.textContent = label
    context.querySelector('span').textContent = note
  }
  document.addEventListener('survey:probe', event => {
    const { count, height, radius, fromApi } = event.detail
    sources.tree[2] = count + ' neighbours, farthest ' + Math.round(radius*1000) + ' mm from the asphalt probe.'
    sources.api[2] = (fromApi ? 'FastAPI' : 'Browser') + ' · Median local elevation ' + height.toFixed(3) + ' m.'
    info()
  })
  const buttons = all('[data-code]')
  const examples = all('#code-examples details')
  choose(buttons, 'code', key => {
    keyNow = key
    info()
    const index = buttons.findIndex(button => button.dataset.code === key)
    for (const [j, snippet] of examples.entries()) {
      snippet.open = j === index
      snippet.hidden = j !== index
    }
    select('.examples').classList.add('interactive')
  })
  for (const link of all('[data-code-link]')) link.addEventListener('click', () =>
    buttons.find(b => b.dataset.code === link.dataset.codeLink)?.click())
  if (!navigator.clipboard) return
  for (const b of all('.copy')) {
    b.hidden = false
    b.addEventListener('click', async () => {
      const code = b.closest('.codebox').querySelector('code')
      try {
        await navigator.clipboard.writeText(code.textContent)
        b.textContent = 'Copied'
      } catch {
        const range = document.createRange()
        range.selectNodeContents(code)
        const selection = getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        b.textContent = 'Selected'
      }
      setTimeout(() => { b.textContent = 'Copy code' }, 1800)
    })
  }
}

story()
compare()
samples()
nearby(select('#detections'), objects)
nearby(select('#ranking'), ranking)
nearby(select('#pairs'), features)
for (const lab of all('[data-lab]')) {
  if ('DecompressionStream' in window && 'ResizeObserver' in window) {
    nearby(lab, async () => (await import('./scans.js')).inspect(lab))
  } else lab.dataset.static = 'true'
}
nearby(select('.field-app'), async root => {
  const { mount } = await import('./field.min.js')
  mount(root)
})

async function tunnel(root) {
  const img = root.querySelector('.tube-map img')
  const map = root.querySelector('.tube-map svg')
  const input = select('#defect')
  const [sample] = await Promise.all([data('labs/tunnel.json'), img.decode()])
  const { defects, thetaMax, ppm, radius } = sample
  const xy = d => [d.chainage * ppm, (d.theta + thetaMax) * radius * ppm]
  const labels = { crack: 'Crack', damp: 'Damp patch', spall: 'Spalling' }
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d')
  function render() {
    const index = +input.value - 1
    const d = defects[index]
    const [u,v] = xy(d)
    const x = 155 + Math.sin(d.theta) * 120, y = 125 - Math.cos(d.theta) * 120
    const angle = (d.theta * 180/Math.PI).toFixed(1) + '°'
    select('#kind').textContent = labels[d.type]
    select('#chainage').textContent = d.chainage.toFixed(2) + ' m'
    select('#angle').textContent = angle.replace('-', '−')
    input.setAttribute('aria-valuetext', [labels[d.type], d.chainage + ' metres', angle + ' from crown'].join(', '))
    select('#tube-count').textContent = 'Observation ' + (index + 1) + ' of ' + defects.length
    select('#tube-mark').setAttribute('cx', x)
    select('#tube-mark').setAttribute('cy', y)
    select('#tube-ray').setAttribute('d', 'M155 125L' + x + ' ' + y)
    ctx.fillStyle = '#d7d4cb'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    const [l,t,r,b] = d.bbox_px
    const side = Math.max(105, r - l, b - t) * 1.21
    const ht = side * canvas.height / canvas.width
    ctx.drawImage(img, (l+r-side)/2, (t+b-ht)/2, side, ht, 0, 0, canvas.width, canvas.height)
    map.innerHTML = defects.map((item, i) => {
      const [a,z] = xy(item)
      return '<circle class="target' + (i === index ? ' picked' : '') + '" cx="' + a + '" cy="' + z + '" r="' + (i === index ? 65 : 28) + '"/>'
    }).join('') + '<path d="M' + u + ' 0V' + (v-78) + ' M' + u + ' 872V' + (v+78) + '"/>'
  }
  input.addEventListener('input', render)
  for (const [j, b] of all('.tube-select button').entries()) b.addEventListener('click', () => {
    input.value = 1 + ((Number(input.value) - 1 + (j ? 1 : -1) + defects.length) % defects.length)
    render()
  })
  map.addEventListener('click', event => {
    const bb = map.getBoundingClientRect()
    const x = (event.clientX - bb.left) * img.naturalWidth / bb.width
    const y = (event.clientY - bb.top) * img.naturalHeight / bb.height
    const dist = defects.map(d => {
      const [a,b] = xy(d)
      return Math.hypot(x-a,y-b)
    })
    input.value = dist.indexOf(Math.min(...dist)) + 1
    render()
  })
  input.parentElement.hidden = false
  root.classList.add('ready')
  render()
}
nearby(select('#lining'), tunnel)

// Let the browser fetch below-the-fold stills at low priority after the first
// paint on fast connections. A print request may arrive before the first scroll.
function loadStills() {
  for (const img of document.images) {
    if (img.loading === 'lazy') {
      img.fetchPriority = 'low'
      img.loading = 'eager'
    }
  }
}
window.addEventListener('beforeprint', loadStills)
const network = navigator.connection
if (!network?.saveData && (!network?.effectiveType || network.effectiveType === '4g')) {
  window.addEventListener('load', () => {
    if (window.requestIdleCallback) requestIdleCallback(loadStills, { timeout: 3500 })
    else setTimeout(loadStills, 1000)
  }, { once: true })
}
