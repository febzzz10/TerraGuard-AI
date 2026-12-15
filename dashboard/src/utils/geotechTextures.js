import * as THREE from 'three'

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function finalizeTexture(canvas, { srgb = true, repeat = [1, 1], anisotropy = 4, clampT = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas)
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
  tex.repeat.set(repeat[0], repeat[1])
  tex.anisotropy = anisotropy
  tex.needsUpdate = true
  return tex
}

/**
 * 1024x512 Procedural Geological Strata PBR set (albedo + bump + roughness):
 * 1. Topsoil & Colluvium (0-13%) — dark rich earth brown with root tendrils
 * 2. Weathered Shale & Siltstone (13-40%) — ochre-tan & warm brown fractured sedimentary blocks
 * 3. Fractured Sandstone / Phyllite (40-72%) — iron-stained slate-grey fissured strata
 * 4. Deep Stable Bedrock (72-100%) — dense dark blue-grey metamorphic bedding seams
 */
export function createStrataPBR(maxAniso = 4) {
  const w = 1024
  const h = 512
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  const cRough = document.createElement('canvas')
  cMap.width = cBump.width = cRough.width = w
  cMap.height = cBump.height = cRough.height = h

  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rctx = cRough.getContext('2d')
  const rng = mulberry32(2049)

  // Base undulating horizon fills
  const horizonY = (x, baseFrac, amp, freq, phase) =>
    h * baseFrac + Math.sin(x * freq + phase) * amp + Math.cos(x * freq * 2.1 - phase) * (amp * 0.45)

  const fillBand = (yTopFn, yBotFn, topColor, botColor) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, topColor)
    grad.addColorStop(1, botColor)
    ctx.beginPath()
    ctx.moveTo(0, yTopFn(0))
    for (let x = 0; x <= w; x += 16) ctx.lineTo(x, yTopFn(x))
    for (let x = w; x >= 0; x -= 16) ctx.lineTo(x, yBotFn(x))
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()
  }

  const y0 = () => 0
  const y1 = (x) => horizonY(x, 0.13, 6, 0.011, 0.4)
  const y2 = (x) => horizonY(x, 0.40, 10, 0.009, 1.8)
  const y3 = (x) => horizonY(x, 0.72, 9, 0.008, 3.1)
  const y4 = () => h

  fillBand(y0, y1, '#3b3324', '#4d3b27')
  fillBand(y1, y2, '#8c6d48', '#6e543a')
  fillBand(y2, y3, '#5d6168', '#464d56')
  fillBand(y3, y4, '#323842', '#1f242c')

  // Neutral mid-bump & high-roughness base
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, w, h)
  rctx.fillStyle = '#e0e0e0'
  rctx.fillRect(0, 0, w, h)

  // Horizontal sedimentary & metamorphic bedding striations
  for (let y = 16; y < h; y += 4 + Math.floor(rng() * 7)) {
    const frac = y / h
    let col = 'rgba(24,20,16,0.28)'
    if (frac > 0.13 && frac < 0.40) {
      col = rng() > 0.45 ? 'rgba(182,145,96,0.34)' : 'rgba(52,38,24,0.38)'
    } else if (frac >= 0.40 && frac < 0.72) {
      col = rng() > 0.62 ? 'rgba(150,92,58,0.28)' : 'rgba(128,138,150,0.24)'
    } else if (frac >= 0.72) {
      col = rng() > 0.5 ? 'rgba(15,19,26,0.42)' : 'rgba(92,104,118,0.22)'
    }

    ctx.beginPath()
    bctx.beginPath()
    ctx.moveTo(0, y)
    bctx.moveTo(0, y)
    for (let x = 0; x <= w; x += 24) {
      const dy = Math.sin(x * 0.011 + frac * 11) * 5 + (rng() - 0.5) * 2.5
      ctx.lineTo(x, y + dy)
      bctx.lineTo(x, y + dy)
    }
    const lw = 1.2 + rng() * 3.2
    ctx.strokeStyle = col
    ctx.lineWidth = lw
    ctx.stroke()

    bctx.strokeStyle = rng() > 0.48 ? 'rgba(235,235,235,0.45)' : 'rgba(25,25,25,0.52)'
    bctx.lineWidth = lw
    bctx.stroke()
  }

  // Fractured rock block facets & vertical jointing fissures
  for (let i = 0; i < 340; i++) {
    const rx = rng() * w
    const ry = h * (0.14 + rng() * 0.78)
    const rw = 12 + rng() * 48
    const rh = 6 + rng() * 19
    const isLight = rng() > 0.48
    ctx.fillStyle = isLight ? 'rgba(255,238,210,0.09)' : 'rgba(12,14,18,0.24)'
    ctx.fillRect(rx, ry, rw, rh)
    ctx.strokeStyle = 'rgba(14,13,12,0.45)'
    ctx.lineWidth = 1.1
    ctx.strokeRect(rx, ry, rw, rh)

    bctx.fillStyle = isLight ? 'rgba(215,215,215,0.22)' : 'rgba(45,45,45,0.25)'
    bctx.fillRect(rx, ry, rw, rh)
    bctx.strokeStyle = 'rgba(12,12,12,0.7)'
    bctx.strokeRect(rx, ry, rw, rh)

    rctx.fillStyle = isLight ? 'rgba(175,175,175,0.35)' : 'rgba(235,235,235,0.35)'
    rctx.fillRect(rx, ry, rw, rh)
  }

  // Fine root tendrils hanging from topsoil into colluvium
  ctx.strokeStyle = 'rgba(38,26,15,0.68)'
  bctx.strokeStyle = 'rgba(200,200,200,0.4)'
  for (let i = 0; i < 65; i++) {
    let rx = rng() * w
    let ry = 1
    ctx.lineWidth = 0.8 + rng() * 1.1
    ctx.beginPath()
    bctx.beginPath()
    ctx.moveTo(rx, ry)
    bctx.moveTo(rx, ry)
    const steps = 4 + Math.floor(rng() * 5)
    for (let s = 0; s < steps; s++) {
      rx += (rng() - 0.5) * 14
      ry += 6 + rng() * 10
      const cy = Math.min(h * 0.16, ry)
      ctx.lineTo(rx, cy)
      bctx.lineTo(rx, cy)
    }
    ctx.stroke()
    bctx.stroke()
  }

  // Mineral speckle noise
  for (let i = 0; i < 4500; i++) {
    const gx = rng() * w
    const gy = rng() * h
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.1)'
    ctx.fillRect(gx, gy, 2, 2)
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, clampT: true, anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, clampT: true, anisotropy: maxAniso }),
    roughnessMap: finalizeTexture(cRough, { srgb: false, clampT: true, anisotropy: maxAniso }),
  }
}

/**
 * 1024x1024 Procedural Terrain PBR (moss/olive hillside grass, soil patches, rocky scree).
 */
export function createTerrainPBR(maxAniso = 4) {
  const s = 1024
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  const cRough = document.createElement('canvas')
  cMap.width = cBump.width = cRough.width = s
  cMap.height = cBump.height = cRough.height = s

  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rctx = cRough.getContext('2d')
  const rng = mulberry32(4177)

  ctx.fillStyle = '#4c573c'
  ctx.fillRect(0, 0, s, s)
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, s, s)
  rctx.fillStyle = '#dadada'
  rctx.fillRect(0, 0, s, s)

  const patches = [
    'rgba(62, 77, 46, 0.24)',
    'rgba(92, 86, 56, 0.20)',
    'rgba(48, 60, 38, 0.25)',
    'rgba(110, 98, 70, 0.16)',
    'rgba(78, 76, 68, 0.15)',
  ]
  for (let i = 0; i < 1600; i++) {
    const x = rng() * s
    const y = rng() * s
    const r = 8 + rng() * 44
    ctx.fillStyle = patches[Math.floor(rng() * patches.length)]
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()

    bctx.fillStyle = rng() > 0.5 ? 'rgba(175,175,175,0.16)' : 'rgba(85,85,85,0.16)'
    bctx.beginPath()
    bctx.arc(x, y, r * 0.7, 0, Math.PI * 2)
    bctx.fill()
  }

  // Fine grass tufts & scree pebbles
  for (let i = 0; i < 8000; i++) {
    const x = rng() * s
    const y = rng() * s
    ctx.fillStyle = rng() > 0.45 ? 'rgba(180,195,140,0.08)' : 'rgba(22,26,18,0.12)'
    ctx.fillRect(x, y, 2, 3)
    bctx.fillStyle = rng() > 0.5 ? 'rgba(220,220,220,0.22)' : 'rgba(40,40,40,0.22)'
    bctx.fillRect(x, y, 2, 2)
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, repeat: [2.5, 2], anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, repeat: [2.5, 2], anisotropy: maxAniso }),
    roughnessMap: finalizeTexture(cRough, { srgb: false, repeat: [2.5, 2], anisotropy: maxAniso }),
  }
}

/**
 * 512x1024 Procedural Two-Lane Asphalt Mountain Highway PBR.
 */
export function createRoadPBR(maxAniso = 4) {
  const w = 512
  const h = 1024
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  const cRough = document.createElement('canvas')
  cMap.width = cBump.width = cRough.width = w
  cMap.height = cBump.height = cRough.height = h

  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rctx = cRough.getContext('2d')
  const rng = mulberry32(991)

  ctx.fillStyle = '#31353b'
  ctx.fillRect(0, 0, w, h)
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, w, h)
  rctx.fillStyle = '#d0d0d0'
  rctx.fillRect(0, 0, w, h)

  // Concrete drainage gutter along uphill edge (left)
  ctx.fillStyle = '#5a5f66'
  ctx.fillRect(0, 0, 28, h)
  ctx.fillStyle = '#24272c'
  ctx.fillRect(26, 0, 6, h)

  // Fine asphalt mineral aggregate
  for (let i = 0; i < 12000; i++) {
    const x = 32 + rng() * (w - 32)
    const y = rng() * h
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)'
    ctx.fillRect(x, y, 2, 2)
    bctx.fillStyle = rng() > 0.5 ? 'rgba(185,185,185,0.28)' : 'rgba(70,70,70,0.28)'
    bctx.fillRect(x, y, 2, 2)
  }

  // Worn tire tracks (slightly smoother roughness + darker albedo)
  ctx.fillStyle = 'rgba(18,20,24,0.24)'
  rctx.fillStyle = '#a8a8a8'
  ;[112, 198, 314, 400].forEach((tx) => {
    ctx.fillRect(tx, 0, 36, h)
    rctx.fillRect(tx, 0, 36, h)
  })

  // Solid white shoulder lines
  ctx.fillStyle = 'rgba(236,240,244,0.88)'
  ctx.fillRect(46, 0, 10, h)
  ctx.fillRect(w - 36, 0, 10, h)

  // Dashed center lane line
  ctx.fillStyle = 'rgba(244,246,250,0.92)'
  for (let y = 24; y < h; y += 116) {
    ctx.fillRect(w / 2 + 4, y, 12, 62)
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, repeat: [1, 2], anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, repeat: [1, 2], anisotropy: maxAniso }),
    roughnessMap: finalizeTexture(cRough, { srgb: false, repeat: [1, 2], anisotropy: maxAniso }),
  }
}

/**
 * 1024x256 Procedural Poured Concrete Retaining Wall PBR + Central Gabion Mesh Bay.
 */
export function createRetainingWallPBR(maxAniso = 4) {
  const w = 1024
  const h = 256
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  const cRough = document.createElement('canvas')
  cMap.width = cBump.width = cRough.width = w
  cMap.height = cBump.height = cRough.height = h

  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rctx = cRough.getContext('2d')
  const rng = mulberry32(319)

  // Weathered concrete gradient (grime toward bottom)
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#969ba1')
  g.addColorStop(0.7, '#7e8389')
  g.addColorStop(1, '#585d5c')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, w, h)
  rctx.fillStyle = '#d8d8d8'
  rctx.fillRect(0, 0, w, h)

  for (let i = 0; i < 3200; i++) {
    const x = rng() * w
    const y = rng() * h
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(20,24,28,0.09)'
    ctx.fillRect(x, y, 3, 3)
    bctx.fillStyle = rng() > 0.5 ? 'rgba(170,170,170,0.22)' : 'rgba(90,90,90,0.22)'
    bctx.fillRect(x, y, 2, 2)
  }

  // Formwork panel vertical seams
  ctx.strokeStyle = 'rgba(32,35,40,0.52)'
  bctx.strokeStyle = 'rgba(20,20,20,0.75)'
  ctx.lineWidth = 2
  bctx.lineWidth = 2
  for (let x = 0; x <= w; x += 64) {
    ctx.beginPath()
    bctx.beginPath()
    ctx.moveTo(x, 0)
    bctx.moveTo(x, 0)
    ctx.lineTo(x, h)
    bctx.lineTo(x, h)
    ctx.stroke()
    bctx.stroke()
  }

  // Faint water-stain streaks below weep-hole positions (actual 3D weep holes sit over these)
  for (let x = 32; x < w; x += 64) {
    if (x > 360 && x < 660) continue
    const sg = ctx.createLinearGradient(0, 184, 0, h)
    sg.addColorStop(0, 'rgba(30,36,34,0.45)')
    sg.addColorStop(1, 'rgba(30,36,34,0.05)')
    ctx.fillStyle = sg
    ctx.fillRect(x - 6, 184, 12, h - 184)
    rctx.fillStyle = '#888888'
    rctx.fillRect(x - 5, 184, 10, h - 184)
  }

  // Central Gabion / Geogrid Stone-Mesh Bay
  const gx = 368
  const gw = 288
  ctx.fillStyle = '#484c52'
  ctx.fillRect(gx, 14, gw, h - 22)
  bctx.fillStyle = '#404040'
  bctx.fillRect(gx, 14, gw, h - 22)

  for (let i = 0; i < 420; i++) {
    const rx = gx + 4 + rng() * (gw - 16)
    const ry = 18 + rng() * (h - 34)
    const rw = 8 + rng() * 12
    const rh = 6 + rng() * 9
    ctx.fillStyle = rng() > 0.5 ? '#6e7176' : '#3d4045'
    ctx.fillRect(rx, ry, rw, rh)
    ctx.strokeStyle = 'rgba(15,16,18,0.45)'
    ctx.strokeRect(rx, ry, rw, rh)
    bctx.fillStyle = rng() > 0.5 ? '#d0d0d0' : '#656565'
    bctx.fillRect(rx, ry, rw, rh)
  }

  // Crisp galvanized wire-mesh grid over gabion rock
  ctx.strokeStyle = 'rgba(215,222,230,0.52)'
  bctx.strokeStyle = 'rgba(245,245,245,0.6)'
  ctx.lineWidth = 1.4
  bctx.lineWidth = 1.4
  for (let x = gx; x <= gx + gw; x += 18) {
    ctx.beginPath()
    bctx.beginPath()
    ctx.moveTo(x, 14)
    bctx.moveTo(x, 14)
    ctx.lineTo(x, h - 8)
    bctx.lineTo(x, h - 8)
    ctx.stroke()
    bctx.stroke()
  }
  for (let y = 14; y <= h - 8; y += 18) {
    ctx.beginPath()
    bctx.beginPath()
    ctx.moveTo(gx, y)
    bctx.moveTo(gx, y)
    ctx.lineTo(gx + gw, y)
    bctx.lineTo(gx + gw, y)
    ctx.stroke()
    bctx.stroke()
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, clampT: true, anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, clampT: true, anisotropy: maxAniso }),
    roughnessMap: finalizeTexture(cRough, { srgb: false, clampT: true, anisotropy: maxAniso }),
  }
}

/**
 * 512x512 Corrugated Galvanized Tin Roof PBR (ridges + monsoon rust + moss).
 */
export function createCorrugatedRoofPBR(maxAniso = 4) {
  const s = 512
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  const cRough = document.createElement('canvas')
  cMap.width = cBump.width = cRough.width = s
  cMap.height = cBump.height = cRough.height = s

  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rctx = cRough.getContext('2d')
  const rng = mulberry32(613)

  for (let x = 0; x < s; x += 8) {
    ctx.fillStyle = '#9aa2ab'
    ctx.fillRect(x, 0, 4, s)
    ctx.fillStyle = '#656c75'
    ctx.fillRect(x + 4, 0, 4, s)

    bctx.fillStyle = '#d8d8d8'
    bctx.fillRect(x, 0, 4, s)
    bctx.fillStyle = '#383838'
    bctx.fillRect(x + 4, 0, 4, s)
  }
  rctx.fillStyle = '#9a9a9a'
  rctx.fillRect(0, 0, s, s)

  // Orange-brown monsoon rust & moss patina patches
  for (let i = 0; i < 65; i++) {
    const x = rng() * s
    const y = rng() * s
    const r = 10 + rng() * 38
    const isRust = rng() > 0.25
    ctx.fillStyle = isRust ? 'rgba(146, 78, 38, 0.34)' : 'rgba(62, 82, 48, 0.26)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()

    rctx.fillStyle = 'rgba(235,235,235,0.65)'
    rctx.beginPath()
    rctx.arc(x, y, r, 0, Math.PI * 2)
    rctx.fill()
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, anisotropy: maxAniso }),
    roughnessMap: finalizeTexture(cRough, { srgb: false, anisotropy: maxAniso }),
  }
}

/**
 * 256x256 Weathered Plaster & Wood-Plank Village Wall PBR.
 */
export function createHouseWallPBR(maxAniso = 4) {
  const s = 256
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  cMap.width = cBump.width = s
  cMap.height = cBump.height = s
  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rng = mulberry32(811)

  const g = ctx.createLinearGradient(0, 0, 0, s)
  g.addColorStop(0, '#cfc8b8')
  g.addColorStop(1, '#a99f8c')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, s, s)

  for (let y = 0; y < s; y += 24) {
    ctx.strokeStyle = 'rgba(60,52,42,0.22)'
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(s, y)
    ctx.stroke()
    bctx.strokeStyle = 'rgba(40,40,40,0.45)'
    bctx.beginPath()
    bctx.moveTo(0, y)
    bctx.lineTo(s, y)
    bctx.stroke()
  }

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(40,35,28,0.09)'
    ctx.fillRect(rng() * s, rng() * s, 3, 3)
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, anisotropy: maxAniso }),
  }
}

/**
 * 256x256 Fractured Himalayan Rock Outcrop PBR.
 */
export function createRockPBR(maxAniso = 4) {
  const s = 256
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  cMap.width = cBump.width = s
  cMap.height = cBump.height = s
  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rng = mulberry32(433)

  ctx.fillStyle = '#6d7074'
  ctx.fillRect(0, 0, s, s)
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, s, s)

  for (let i = 0; i < 450; i++) {
    const x = rng() * s
    const y = rng() * s
    const r = 4 + rng() * 18
    ctx.fillStyle = rng() > 0.5 ? 'rgba(155,152,144,0.18)' : 'rgba(42,44,48,0.25)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    bctx.fillStyle = rng() > 0.5 ? 'rgba(210,210,210,0.28)' : 'rgba(40,40,40,0.28)'
    bctx.beginPath()
    bctx.arc(x, y, r * 0.7, 0, Math.PI * 2)
    bctx.fill()
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, anisotropy: maxAniso }),
  }
}

/**
 * 128x256 Pinus kesiya Pine Bark PBR.
 */
export function createBarkPBR(maxAniso = 4) {
  const w = 128
  const h = 256
  const cMap = document.createElement('canvas')
  const cBump = document.createElement('canvas')
  cMap.width = cBump.width = w
  cMap.height = cBump.height = h
  const ctx = cMap.getContext('2d')
  const bctx = cBump.getContext('2d')
  const rng = mulberry32(127)

  ctx.fillStyle = '#4e3b2c'
  ctx.fillRect(0, 0, w, h)
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, w, h)

  for (let i = 0; i < 180; i++) {
    const x = rng() * w
    const y = rng() * h
    ctx.fillStyle = rng() > 0.5 ? 'rgba(105,78,56,0.38)' : 'rgba(28,19,12,0.52)'
    ctx.fillRect(x, y, 3 + rng() * 4, 16 + rng() * 34)
    bctx.fillStyle = rng() > 0.5 ? '#c8c8c8' : '#303030'
    bctx.fillRect(x, y, 3, 20)
  }

  return {
    map: finalizeTexture(cMap, { srgb: true, anisotropy: maxAniso }),
    bumpMap: finalizeTexture(cBump, { srgb: false, anisotropy: maxAniso }),
  }
}

/**
 * 256x256 Monocrystalline Photovoltaic Solar Panel PBR.
 */
export function createSolarPanelPBR(maxAniso = 4) {
  const s = 256
  const cMap = document.createElement('canvas')
  const cRough = document.createElement('canvas')
  cMap.width = cRough.width = s
  cMap.height = cRough.height = s
  const ctx = cMap.getContext('2d')
  const rctx = cRough.getContext('2d')

  ctx.fillStyle = '#121f38'
  ctx.fillRect(0, 0, s, s)
  rctx.fillStyle = '#242424' // low-roughness glossy glass
  rctx.fillRect(0, 0, s, s)

  ctx.strokeStyle = 'rgba(170,205,245,0.48)'
  ctx.lineWidth = 2
  rctx.strokeStyle = '#909090'
  rctx.lineWidth = 2
  for (let i = 16; i < s; i += 32) {
    ctx.beginPath()
    rctx.beginPath()
    ctx.moveTo(i, 12)
    ctx.lineTo(i, s - 12)
    ctx.moveTo(12, i)
    ctx.lineTo(s - 12, i)
    ctx.stroke()
    rctx.moveTo(i, 12)
    rctx.lineTo(i, s - 12)
    rctx.stroke()
  }

  // Brushed aluminum frame bezel
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 14
  ctx.strokeRect(7, 7, s - 14, s - 14)

  return {
    map: finalizeTexture(cMap, { srgb: true, anisotropy: maxAniso }),
    roughnessMap: finalizeTexture(cRough, { srgb: false, anisotropy: maxAniso }),
  }
}

/**
 * 256x256 Alpha-Tested Pine Bough / Needle Frond Card (replaces solid ConeGeometry).
 */
export function createPineFrondTexture(maxAniso = 4) {
  const s = 256
  const canvas = document.createElement('canvas')
  canvas.width = s
  canvas.height = s
  const ctx = canvas.getContext('2d')
  const rng = mulberry32(909)
  ctx.clearRect(0, 0, s, s)

  // Woody central twig
  ctx.strokeStyle = '#4b3828'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(s * 0.5, s * 0.94)
  ctx.lineTo(s * 0.5, s * 0.14)
  ctx.stroke()

  // Radiating needle sub-branches & feathery Pinus kesiya needle fans
  for (let b = 0; b < 22; b++) {
    const t = b / 21
    const y = s * (0.86 - t * 0.72)
    const span = s * (0.42 * (1 - t * 0.68))
    const side = b % 2 === 0 ? 1 : -1

    ctx.strokeStyle = '#3f3022'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(s * 0.5, y)
    ctx.lineTo(s * 0.5 + side * span, y - 16)
    ctx.stroke()

    for (let n = 0; n < 26; n++) {
      const nt = n / 25
      const nx = s * 0.5 + side * span * nt
      const ny = y - 16 * nt
      const ang = (side > 0 ? -0.35 : Math.PI + 0.35) + (rng() - 0.5) * 1.35
      const len = 14 + rng() * 18
      const greens = ['#264228', '#335432', '#42663a', '#537642']
      ctx.strokeStyle = greens[Math.floor(rng() * greens.length)]
      ctx.lineWidth = 2.1
      ctx.beginPath()
      ctx.moveTo(nx, ny)
      ctx.lineTo(nx + Math.cos(ang) * len, ny + Math.sin(ang) * len)
      ctx.stroke()
    }
  }

  return finalizeTexture(canvas, { srgb: true, clampT: true, anisotropy: maxAniso })
}

/**
 * 256x256 Alpha-Tested Bamboo Leaf Cluster Texture.
 */
export function createBambooLeafTexture(maxAniso = 4) {
  const s = 256
  const canvas = document.createElement('canvas')
  canvas.width = s
  canvas.height = s
  const ctx = canvas.getContext('2d')
  const rng = mulberry32(607)
  ctx.clearRect(0, 0, s, s)

  for (let i = 0; i < 42; i++) {
    const cx = s * (0.28 + rng() * 0.44)
    const cy = s * (0.22 + rng() * 0.56)
    const ang = -Math.PI * 0.5 + (rng() - 0.5) * 2.4
    const len = 26 + rng() * 32
    const greens = ['#4c7036', '#5e8542', '#6f964e', '#3c5b2b']
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(ang)
    ctx.fillStyle = greens[Math.floor(rng() * greens.length)]
    ctx.beginPath()
    ctx.ellipse(len * 0.5, 0, len * 0.5, 4.2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  return finalizeTexture(canvas, { srgb: true, clampT: true, anisotropy: maxAniso })
}

/**
 * 256x256 Alpha-Tested Shrub / Rhododendron Foliage Card.
 */
export function createShrubFoliageTexture(withBlooms = false, maxAniso = 4) {
  const s = 256
  const canvas = document.createElement('canvas')
  canvas.width = s
  canvas.height = s
  const ctx = canvas.getContext('2d')
  const rng = mulberry32(withBlooms ? 521 : 523)
  ctx.clearRect(0, 0, s, s)

  for (let i = 0; i < 110; i++) {
    const ang = rng() * Math.PI * 2
    const dist = Math.sqrt(rng()) * (s * 0.39)
    const x = s * 0.5 + Math.cos(ang) * dist
    const y = s * 0.52 + Math.sin(ang) * dist * 0.85
    const rx = 8 + rng() * 12
    const ry = 5 + rng() * 8
    const greens = ['#2d4729', '#3b5933', '#496a3d', '#243a21']
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rng() * Math.PI)
    ctx.fillStyle = greens[Math.floor(rng() * greens.length)]
    ctx.beginPath()
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  if (withBlooms) {
    for (let i = 0; i < 18; i++) {
      const x = s * (0.25 + rng() * 0.5)
      const y = s * (0.24 + rng() * 0.45)
      ctx.fillStyle = rng() > 0.4 ? '#c46374' : '#d98494'
      ctx.beginPath()
      ctx.arc(x, y, 4.5 + rng() * 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  return finalizeTexture(canvas, { srgb: true, clampT: true, anisotropy: maxAniso })
}

/**
 * High-DPI crisp monospace CAD label sprite (e.g. "-10m —", "WATER TABLE").
 */
export function createHighDPILabel(text, color = '#e2e8f0', fontSize = 36, maxAniso = 4) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = `500 ${fontSize}px "IBM Plex Mono", ui-monospace, monospace`
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, canvas.width / 2, canvas.height / 2)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = maxAniso
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  return { sprite: new THREE.Sprite(mat), texture: tex, material: mat }
}
