import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { makeIndex } from '../assets/section.js'
import { decodePoints } from '../assets/scans.js'

const asset = name => readFileSync(new URL('../assets/labs/' + name, import.meta.url))

function check(points, nearest, query, k) {
  const all = points.map(p => p.reduce((d, x, i) => d + (x - query[i]) ** 2, 0))
  const expected = all.sort((a, b) => a - b).slice(0, k)
  assert.deepEqual(nearest(query, k).map(hit => hit.d2), expected)
}

test('curb probes agree with exhaustive search on both sides of each section', () => {
  const data = decodePoints(gunzipSync(asset('terrain.pack')), 4)
  const ground = []
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 3) ground.push([data[i], data[i + 1], data[i + 2]])
  }
  assert.equal(ground.length, 98498)
  const nearest = makeIndex(ground)
  const { parts } = JSON.parse(asset('toposolid.json'))
  for (const [side, { edge }] of parts.entries()) {
    for (let i = 1; i < edge.length - 1; i++) {
      const [x, y, z] = edge[i]
      const dx = edge[i + 1][0] - edge[i - 1][0]
      const dy = edge[i + 1][1] - edge[i - 1][1]
      const scale = (side === 0 ? -145 : 145) / Math.hypot(dx, dy)
      check(ground, nearest, [x - dy * scale, y + dx * scale, z], 16)
    }
  }
})

test('coincident points, flat surfaces and queries outside the crop', () => {
  for (const count of [0, 1, 16, 17, 33, 1000]) {
    const points = Array.from({ length: count }, (_, i) => [i % 7, i % 3, 0])
    const original = structuredClone(points)
    const nearest = makeIndex(points)
    for (const k of [0, 1, 8, 16, 30]) {
      check(points, nearest, [0, 0, 0], k)
      check(points, nearest, [8, -14, 2], k)
    }
    assert.deepEqual(points, original)
  }
})
