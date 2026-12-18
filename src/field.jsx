import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { camera2D, createCamera, imageFor } from './panorama.js'

const positions = [[3.35,1.9],[9.05,1.95],[15.26,1.88],[9.05,-3.36]]
const cameras = [34, 29, 310, 5]
const letters = 'ABCD'
const initialView = { station: 2, yaw: cameras[1], pitch: 10 }
const defaults = { revision: 0, views: [] }
const local = ['127.0.0.1','localhost','[::1]'].includes(location.hostname) &&
  new URLSearchParams(location.search).get('api') === 'local'

function move(view, yaw, pitch) {
  return { station: view.station, yaw: ((Math.round(yaw) % 360) + 360) % 360,
    pitch: Math.max(-70, Math.min(70, Math.round(pitch))) }
}
function select(i) { return { station: i + 1, yaw: cameras[i], pitch: 10 } }
function valid(v) {
  return v && Number.isInteger(v.station) && v.station >= 1 && v.station <= 4 &&
    Number.isFinite(v.yaw) && v.yaw >= 0 && v.yaw < 360 && Number.isFinite(v.pitch) && Math.abs(v.pitch) <= 70
}

function Panorama({ view, onChange }) {
  const ref = useRef(null), controller = useRef(null), drag = useRef(null)
  const [loaded, setLoaded] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const canvas = ref.current
    let draw = createCamera(canvas), active = true
    let pose, image, frame = 0, pending
    const render = () => {
      frame = 0
      if (active && image && pose) draw(image, pose)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(render)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(canvas)
    const lost = event => { event.preventDefault(); setFailed(true) }
    const restored = () => { draw = createCamera(canvas); setFailed(false); schedule() }
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)
    controller.current = next => {
      const station = next.station
      pose = next
      if (pending === station) { schedule(); return }
      pending = station
      setFailed(false)
      imageFor(station).then(photo => {
        if (!active || station !== pose.station) return
        image = photo
        setLoaded(station)
        schedule()
      }).catch(() => { if (active && station === pose.station) setFailed(true) })
    }
    return () => {
      active = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
    }
  }, [])
  useEffect(() => controller.current(view), [view])

  function keyboard(event) {
    const { yaw, pitch } = view
    const ops = { ArrowRight: [yaw+6,pitch], ArrowLeft: [yaw-6,pitch], ArrowDown: [yaw,pitch-5], ArrowUp: [yaw,pitch+5], Home: [0,pitch], End: [359,pitch] }
    if (!ops[event.key]) return
    event.preventDefault()
    onChange(move(view, ...ops[event.key]))
  }
  function down(event) {
    if (!event.isPrimary || event.button !== 0) return
    drag.current = { x: event.clientX, y: event.clientY, view }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function pan(event) {
    if (!drag.current || !event.isPrimary) return
    const { x, y, view: start } = drag.current
    const ratio = 110 / event.currentTarget.clientWidth
    onChange(move(start, start.yaw - (event.clientX - x) * ratio, start.pitch + (event.clientY - y) * ratio))
  }
  return <div className="pano">
    <canvas ref={ref} tabIndex={0} role="slider" aria-label="Pan across the workshop" aria-valuemin={0} aria-valuemax={359}
      aria-valuenow={view.yaw} aria-valuetext={view.yaw+' degrees, tilt '+view.pitch+' degrees'}
      onKeyDown={keyboard} onPointerDown={down} onPointerMove={pan} onLostPointerCapture={() => { drag.current = null }} />
    {loaded !== view.station && !failed && <span className="loading">Loading view…</span>}
    {failed && <span className="loading">Panorama unavailable. Select another station.</span>}
    <span className="crosshair" aria-hidden="true"></span>
    <div className="angle">{String(view.yaw).padStart(3,'0')}°</div>
    <div className="pan-buttons">
      <button type="button" aria-label="Turn left" onClick={() => onChange(move(view, view.yaw - 25, view.pitch))}>←</button>
      <button type="button" aria-label="Reset camera" onClick={() => onChange(select(view.station - 1))}>Reset</button>
      <button type="button" aria-label="Turn right" onClick={() => onChange(move(view, view.yaw + 25, view.pitch))}>→</button>
    </div>
  </div>
}

function Plan({ view, onChange }) {
  const [x,y] = positions[view.station - 1]
  return <div className="plan">
    <img width="360" height="320" alt="Workshop floor plan" src="assets/views/plan.svg"/>
    <svg viewBox="0 0 360 320" aria-hidden="true">
      <path d="M0 0 L-68 -73 A100 100 0 0 1 68 -73 Z" transform={'translate('+x*20+' '+(10-y)*20+')rotate('+view.yaw+')'}/>
    </svg>
    {positions.map(([u,v],i) =>
      <button type="button" key={i} style={{ left: u/18*100+'%', top: (10-v)/16*100+'%' }}
        aria-label={'Camera station '+letters[i]} aria-pressed={i === view.station - 1}
        onClick={() => onChange(select(i))}>{letters[i]}</button>
    )}
  </div>
}

function Snapshot({ pose, onChange }) {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    let active = true
    const draw = camera2D(canvas, 176)
    imageFor(pose.station).then(photo => {
      if (active && canvas.clientWidth) draw(photo, pose)
    }).catch(() => {})
    return () => { active = false }
  }, [pose])
  return <button type="button" onClick={() => onChange(pose)} aria-label={'Reopen station ' + letters[pose.station-1] + ' at ' + pose.yaw + ' degrees'}>
    <canvas ref={ref} aria-hidden="true" width="104" height="62" />
    <span>{letters[pose.station-1]} · {pose.yaw}°</span>
  </button>
}

function FieldApp() {
  const [view, setView] = useState(initialView)
  const [log, setLog] = useState(defaults)
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const channel = useRef(null), latest = useRef({ view, log })
  latest.current = { view, log }
  function change(pose) {
    setView(pose)
    channel.current?.postMessage({ type: 'camera', pose })
  }
  useEffect(() => {
    if (local) {
      // The local example can be opened in different browsers.
      let active = true
      async function refresh() {
        if (document.hidden) return
        try {
          const res = await fetch('/api/views?after=' + latest.current.log.revision, { cache: 'no-store' })
          if (res.status === 204 || !active) return
          if (!res.ok) throw Error()
          const next = await res.json()
          if (active && next.revision > latest.current.log.revision) {
            setLog(next)
            if (next.views[0]) setView(next.views[0])
            setMessage('Updated from FastAPI')
          }
        } catch { if (active) setMessage('Local API unavailable') }
      }
      refresh()
      const timer = setInterval(refresh, 4000)
      document.addEventListener('visibilitychange', refresh)
      return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
    }
    if (!('BroadcastChannel' in window)) return
    const bus = channel.current = new BroadcastChannel('survey-example-v1')
    const peer = document.querySelector('.peer')
    peer.hidden = false
    bus.onmessage = ({ data }) => {
      if (data?.type === 'join') {
        bus.postMessage({ type: 'init', pose: latest.current.view, log: latest.current.log })
        return
      }
      if (!valid(data?.pose)) return
      if (data.type === 'init' && latest.current.log.revision > data.log?.revision) return
      setView(data.pose)
      if (data.log?.views?.length <= 3 && data.log.views.every(valid)) {
        setLog(data.log)
        setMessage(data.type === 'init' ? 'Connected to the other view' : 'Updated from the other view')
      }
    }
    bus.postMessage({ type: 'join' })
    return () => { bus.close(); channel.current = null }
  }, [])

  async function submit(reset) {
    if (pending) return
    setPending(true)
    try {
      let next
      if (local) {
        const method = reset ? 'DELETE' : 'POST'
        const res = await fetch('/api/views', {
          method, headers: { 'Content-Type': 'application/json' },
          body: reset ? undefined : JSON.stringify(view)
        })
        if (!res.ok) throw Error()
        next = await res.json()
      } else {
        const views = reset ? [] : [view, ...log.views].slice(0, 3)
        next = { views, revision: log.revision + 1 }
        channel.current?.postMessage({ type: 'log', pose: view, log: next })
      }
      setLog(next)
      setMessage(reset ? 'Saved views cleared' : 'View saved at station ' + letters[view.station - 1])
    } catch { setMessage('Could not reach the local API') }
    finally { setPending(false) }
  }
  return <div className="linked">
    <div className="desktop">
      <div className="screenbar">
        <span>Desktop <span className="muted">/</span> Station {letters[view.station - 1]}</span>
        <span>Drag to look around</span>
      </div>
      <Panorama view={view} onChange={change}/>
      <div className="filmstrip">
        <span>Saved views</span>
        {log.views.length === 0 && <span className="muted">Save a view from the plan to see it here.</span>}
        {log.views.map((pose,i) => <Snapshot key={log.revision-i} pose={pose} onChange={change}/>)}
        {log.views.length > 0 && <button className="clear" type="button" onClick={() => submit(true)}>Clear</button>}
      </div>
    </div>
    <div className="phone">
      <div className="phone-heading"><span>Mobile</span><span>Floor plan</span></div>
      <Plan view={view} onChange={change}/>
      <div className="phone-position">
        <span>Station {letters[view.station-1]}</span><span>{String(view.yaw).padStart(3,'0')}°</span>
      </div>
      <button className="save" type="button" disabled={pending} onClick={() => submit(false)}>Save view</button>
      <div className="live-note" role="status">{message || 'Select A, B, C or D'}</div>
    </div>
  </div>
}

export function mount(container) {
  if (!('ResizeObserver' in window)) return
  if (local) {
    const label = document.querySelector('#walkthrough figcaption span')
    label.textContent = 'Local FastAPI example. Saved views sync between clients every four seconds.'
  }
  createRoot(container).render(<FieldApp/>)
}
