import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import {
  createBambooLeafTexture,
  createBarkPBR,
  createCorrugatedRoofPBR,
  createHighDPILabel,
  createHouseWallPBR,
  createPineFrondTexture,
  createRetainingWallPBR,
  createRoadPBR,
  createRockPBR,
  createShrubFoliageTexture,
  createSolarPanelPBR,
  createStrataPBR,
  createTerrainPBR,
} from '../utils/geotechTextures.js'

const RISK_HEX = {
  Low: 0x5eead4,
  Moderate: 0xe5a93c,
  High: 0xe07b39,
  Critical: 0xe5484d,
  FAULT: 0x7aa2f7,
}

const RISK_HUD = {
  Low: { color: '#5eead4', label: 'NORMAL RISK' },
  Moderate: { color: '#e5a93c', label: 'MODERATE RISK' },
  High: { color: '#e07b39', label: 'HIGH RISK' },
  Critical: { color: '#e5484d', label: 'CRITICAL RISK' },
  FAULT: { color: '#7aa2f7', label: 'SENSOR FAULT' },
}

// Tuned framing so entire telemetry mast (anemometer tip) and village houses sit with ~10% margin
const CAMERA_PRESETS = {
  isometric: {
    label: 'Isometric',
    pos: [5.2, 4.9, 9.8],
    target: [0.25, 1.32, 0.05],
  },
  cutaway: {
    label: 'Cutaway',
    pos: [-0.25, 2.05, 10.2],
    target: [-0.25, 1.25, 0.25],
  },
  mast: {
    label: 'Mast',
    pos: [1.55, 3.45, 4.75],
    target: [-0.82, 2.25, 1.85],
  },
}

// Deterministic 2D value-noise FBM for realistic hillside micro-relief
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

function fbm2D(x, z) {
  let v = 0
  let amp = 0.5
  let freq = 1.0
  for (let i = 0; i < 4; i++) {
    v += (valueNoise2D(x * freq, z * freq) - 0.5) * 2 * amp
    freq *= 2.04
    amp *= 0.48
  }
  return v
}

/**
 * High-detail NER hillside elevation over X in [-4, 4], Z in [-2.6, 2.6].
 * Shared by terrain mesh, vegetation placement, and debris-flow surface collision.
 */
function getTerrainHeight(x, z, tiltDeg) {
  const nx = (x + 4) / 8
  const logistic = 1 / (1 + Math.exp((nx - 0.44) * 6.6))
  const micro = fbm2D(x * 0.55 + 3.1, z * 0.55 - 1.7) * 0.14
  const tiltDrop = Math.min(tiltDeg, 12) * 0.035 * Math.max(0, nx - 0.28)
  let h = 0.42 + logistic * 2.75 + micro * (0.35 + 0.65 * logistic) - tiltDrop

  // 5 Carved agricultural hillside terraces on mid-upper right slope
  if (x > -0.35 && x < 0.98 && z > -1.95 && z < -0.05) {
    const fadeX = Math.min(1, Math.min((x + 0.35) / 0.2, (0.98 - x) / 0.14))
    const fadeZ = Math.min(1, Math.min((z + 1.95) / 0.25, (-0.05 - z) / 0.25))
    const mask = Math.max(0, fadeX * fadeZ)
    const stepSize = 0.28
    const terraced = Math.floor(h / stepSize) * stepSize + stepSize * 0.5
    h = h * (1 - mask * 0.82) + terraced * (mask * 0.82)
  }

  // Smoothly carved two-lane NH-54 highway bench around x = 1.64
  const roadCenter = 1.64
  const roadHalf = 0.48
  const distRoad = Math.abs(x - roadCenter)
  if (distRoad < roadHalf + 0.26) {
    const t = Math.max(0, Math.min(1, (distRoad - roadHalf) / 0.26))
    const smooth = t * t * (3 - 2 * t)
    const benchH = 0.74
    h = benchH * (1 - smooth) + h * smooth
  }

  return Math.max(0.3, h)
}

/**
 * Surface height including retaining wall crest & highway asphalt deck for realistic debris spillover.
 */
function getDebrisSurfaceHeight(x, z, tiltDeg, allowSpillover) {
  const terrainY = getTerrainHeight(x, z, tiltDeg)
  if (allowSpillover && x >= 0.95 && x <= 1.18) {
    return Math.max(terrainY, 1.36) // top crest of retaining wall
  }
  if (x > 1.16 && x <= 2.14) {
    return 0.77 // NH-54 asphalt surface
  }
  return terrainY
}

function createTexturedWallGeo(segmentsH, segmentsV) {
  const geo = new THREE.BufferGeometry()
  const vertCount = (segmentsH + 1) * (segmentsV + 1)
  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const colors = new Float32Array(vertCount * 3)
  const indices = []

  for (let i = 0; i <= segmentsH; i++) {
    for (let j = 0; j <= segmentsV; j++) {
      const idx = i * (segmentsV + 1) + j
      uvs[idx * 2] = i / segmentsH
      uvs[idx * 2 + 1] = 1 - j / segmentsV
      colors[idx * 3] = 1
      colors[idx * 3 + 1] = 1
      colors[idx * 3 + 2] = 1
    }
  }

  for (let i = 0; i < segmentsH; i++) {
    for (let j = 0; j < segmentsV; j++) {
      const a = i * (segmentsV + 1) + j
      const b = a + 1
      const c = (i + 1) * (segmentsV + 1) + j
      const d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setIndex(indices)
  return geo
}

function createNaturalPineTree(barkMat, frondMat, scale = 1.0, seed = 1) {
  const g = new THREE.Group()
  const trunkGeo = new THREE.CylinderGeometry(0.016, 0.046, 1.18, 8, 6)
  const pos = trunkGeo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 0.59
    pos.setX(i, pos.getX(i) + Math.sin(y * 2.4 + seed) * 0.025)
    pos.setZ(i, pos.getZ(i) + Math.cos(y * 2.1 + seed) * 0.02)
  }
  trunkGeo.computeVertexNormals()

  const trunk = new THREE.Mesh(trunkGeo, barkMat)
  trunk.position.y = 0.56
  trunk.castShadow = true
  trunk.receiveShadow = true
  g.add(trunk)

  const frondGeo = new THREE.PlaneGeometry(0.46, 0.46)
  const layers = 6
  for (let l = 0; l < layers; l++) {
    const lt = l / (layers - 1)
    const y = 0.36 + lt * 0.82
    const count = l === layers - 1 ? 2 : 4
    const radScale = 1.05 - lt * 0.62
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + l * 0.85 + seed
      const card = new THREE.Mesh(frondGeo, frondMat)
      card.scale.set(radScale, radScale * 0.92, 1)
      card.position.set(Math.cos(ang) * 0.08 * radScale, y, Math.sin(ang) * 0.08 * radScale)
      card.rotation.y = ang + Math.PI * 0.5
      card.rotation.x = -0.32 - lt * 0.12
      card.castShadow = true
      card.receiveShadow = true
      g.add(card)
    }
  }

  g.scale.setScalar(scale)
  return { group: g, disposables: [trunkGeo, frondGeo] }
}

function createBambooClump(leafMat) {
  const g = new THREE.Group()
  const culmMat = new THREE.MeshStandardMaterial({ color: 0x5c7c3d, roughness: 0.62, metalness: 0.05 })
  const nodeMat = new THREE.MeshStandardMaterial({ color: 0x3b4d26, roughness: 0.78 })
  const leafGeo = new THREE.PlaneGeometry(0.36, 0.36)
  const disposables = [culmMat, nodeMat, leafGeo]

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + 0.3
    const dist = 0.04 + (i % 3) * 0.06
    const h = 0.85 + (i % 4) * 0.16
    const arch = 0.16 + (i % 3) * 0.07
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * dist, 0, Math.sin(ang) * dist),
      new THREE.Vector3(Math.cos(ang) * (dist + arch * 0.35), h * 0.55, Math.sin(ang) * (dist + arch * 0.35)),
      new THREE.Vector3(Math.cos(ang) * (dist + arch), h, Math.sin(ang) * (dist + arch)),
    ])
    const tubeGeo = new THREE.TubeGeometry(curve, 10, 0.012, 6, false)
    disposables.push(tubeGeo)
    const culm = new THREE.Mesh(tubeGeo, culmMat)
    culm.castShadow = true
    g.add(culm)

    ;[0.28, 0.55, 0.78].forEach((t) => {
      const pt = curve.getPoint(t)
      const ringGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.014, 6)
      disposables.push(ringGeo)
      const ring = new THREE.Mesh(ringGeo, nodeMat)
      ring.position.copy(pt)
      g.add(ring)
    })

    const tip = curve.getPoint(0.92)
    for (let c = 0; c < 2; c++) {
      const card = new THREE.Mesh(leafGeo, leafMat)
      card.position.set(tip.x, tip.y - c * 0.12, tip.z)
      card.rotation.y = ang + c * 1.4
      card.rotation.x = 0.25
      card.castShadow = true
      g.add(card)
    }
  }

  return { group: g, disposables }
}

function createShrubCluster(mat, scale = 1.0, seed = 1) {
  const g = new THREE.Group()
  const geo = new THREE.PlaneGeometry(0.36, 0.32)
  for (let i = 0; i < 5; i++) {
    const card = new THREE.Mesh(geo, mat)
    card.position.set(Math.cos(i * 1.3 + seed) * 0.05, 0.12, Math.sin(i * 1.3 + seed) * 0.05)
    card.rotation.y = (i / 5) * Math.PI + seed
    card.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.18
    card.castShadow = true
    g.add(card)
  }
  g.scale.setScalar(scale)
  return { group: g, disposables: [geo] }
}

function createRockyOutcrop(rockMat, radius = 0.24, seed = 1) {
  const geo = new THREE.IcosahedronGeometry(radius, 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i)
    const vy = pos.getY(i)
    const vz = pos.getZ(i)
    const n = 1 - Math.abs(fbm2D(vx * 4.5 + seed, vz * 4.5 - vy * 2.5))
    const factor = 0.72 + n * 0.42
    pos.setXYZ(i, vx * factor * 1.25, vy * factor * 0.68, vz * factor)
  }
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, rockMat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return { mesh, geo }
}

function createNerDwelling(wallMat, roofMat, timberMat, stoneMat, winMat, scale = 1.0) {
  const g = new THREE.Group()

  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.56), stoneMat)
  pad.position.y = 0.02
  pad.receiveShadow = true
  pad.castShadow = true
  g.add(pad)

  const stiltGeo = new THREE.BoxGeometry(0.042, 0.24, 0.042)
  ;[
    [-0.24, -0.18],
    [0.24, -0.18],
    [-0.24, 0.18],
    [0.24, 0.18],
    [0, 0.18],
  ].forEach(([sx, sz]) => {
    const stilt = new THREE.Mesh(stiltGeo, timberMat)
    stilt.position.set(sx, 0.14, sz)
    stilt.castShadow = true
    g.add(stilt)
  })

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.3, 0.4), wallMat)
  body.position.y = 0.36
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  const postGeo = new THREE.BoxGeometry(0.036, 0.31, 0.036)
  ;[
    [-0.265, -0.195],
    [0.265, -0.195],
    [-0.265, 0.195],
    [0.265, 0.195],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(postGeo, timberMat)
    post.position.set(px, 0.36, pz)
    g.add(post)
  })

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.2, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x221c16, roughness: 0.9 })
  )
  door.position.set(-0.11, 0.31, 0.198)
  g.add(door)

  const addWindow = (x, y, z, rotY = 0) => {
    const wg = new THREE.Group()
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.025), timberMat)
    wg.add(frame)
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.075), winMat)
    pane.position.z = 0.015
    wg.add(pane)
    wg.position.set(x, y, z)
    wg.rotation.y = rotY
    g.add(wg)
  }
  addWindow(0.11, 0.37, 0.2, 0)
  addWindow(-0.27, 0.37, 0.0, -Math.PI / 2)

  const roofPanelGeo = new THREE.BoxGeometry(0.66, 0.022, 0.31)
  const leftRoof = new THREE.Mesh(roofPanelGeo, roofMat)
  leftRoof.position.set(0, 0.58, -0.115)
  leftRoof.rotation.x = -0.46
  leftRoof.castShadow = true
  leftRoof.receiveShadow = true
  g.add(leftRoof)

  const rightRoof = new THREE.Mesh(roofPanelGeo, roofMat)
  rightRoof.position.set(0, 0.58, 0.115)
  rightRoof.rotation.x = 0.46
  rightRoof.castShadow = true
  rightRoof.receiveShadow = true
  g.add(rightRoof)

  const ridgeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.67, 6), roofMat)
  ridgeCap.rotation.z = Math.PI / 2
  ridgeCap.position.y = 0.65
  g.add(ridgeCap)

  g.scale.setScalar(scale)
  return g
}

export default function SlopeCrossSection({ node, telemetry, risk, health }) {
  const mountRef = useRef(null)
  const [webglError, setWebglError] = useState(false)
  const [activePreset, setActivePreset] = useState('isometric')
  const presetTargetRef = useRef(null)

  // Always read live telemetry from telemetryRef inside requestAnimationFrame (no stale closures)
  const telemetryRef = useRef({
    rain: 0,
    moisture: 35,
    tilt: 0.4,
    vibration: 0.02,
    riskLevel: 'Low',
    riskScore: 10,
    isFault: false,
    elevation: 1132,
  })

  useEffect(() => {
    const rainVal = Number(telemetry?.rainfall_mm_hr ?? telemetry?.rainfall ?? 0)
    const moistVal = Number(telemetry?.soil_moisture_pct ?? telemetry?.moisture ?? 35)
    const tiltVal = Number(telemetry?.tilt_deg ?? telemetry?.tilt ?? 0.4)
    const vibVal = Number(telemetry?.vibration_g ?? telemetry?.vibration ?? 0.02)

    telemetryRef.current = {
      rain: Number.isFinite(rainVal) ? Math.max(0, rainVal) : 0,
      moisture: Number.isFinite(moistVal) ? Math.min(100, Math.max(0, moistVal)) : 35,
      tilt: Number.isFinite(tiltVal) ? Math.max(0, tiltVal) : 0.4,
      vibration: Number.isFinite(vibVal) ? Math.max(0, vibVal) : 0.02,
      riskLevel: risk?.risk_level || 'Low',
      riskScore: Number(risk?.risk_score ?? 0),
      isFault: health?.status === 'FAULT' || Boolean(risk?.suppressed_due_to_fault),
      elevation: node?.elevation_m || 1132,
    }
  }, [node, telemetry, risk, health])

  const handleSelectPreset = (key) => {
    setActivePreset(key)
    const p = CAMERA_PRESETS[key]
    if (p) {
      presetTargetRef.current = {
        pos: new THREE.Vector3(...p.pos),
        target: new THREE.Vector3(...p.target),
      }
    }
  }

  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    let renderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      })
    } catch {
      setWebglError(true)
      return
    }

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4)

    // 1. Renderer, Tone Mapping, Soft Shadows & IBL (RoomEnvironment)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0x0d0f12, 1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap

    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0x0d0f12, 0.026)
    scene.fog = fog

    const pmremGenerator = new THREE.PMREMGenerator(renderer)
    const roomEnv = new RoomEnvironment()
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04)
    scene.environment = envRT.texture
    scene.environmentIntensity = 0.45

    const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 100)
    camera.position.set(...CAMERA_PRESETS.isometric.pos)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.07
    controls.enableZoom = false
    controls.enablePan = false
    controls.minPolarAngle = 0.34
    controls.maxPolarAngle = Math.PI * 0.48
    controls.target.set(...CAMERA_PRESETS.isometric.target)
    controls.update()

    const onControlStart = () => {
      presetTargetRef.current = null
    }
    controls.addEventListener('start', onControlStart)

    // Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xbdd7f5, 0x3b3329, 0.58)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0xfff2de, 1.85)
    keyLight.position.set(-5.5, 10.5, 7.5)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.near = 2
    keyLight.shadow.camera.far = 26
    keyLight.shadow.camera.left = -6.5
    keyLight.shadow.camera.right = 6.5
    keyLight.shadow.camera.top = 6.5
    keyLight.shadow.camera.bottom = -5.5
    keyLight.shadow.bias = -0.0004
    keyLight.shadow.normalBias = 0.02
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0x7cc4fa, 0.85)
    rimLight.position.set(-7.5, 5.0, -6.5)
    scene.add(rimLight)

    // Subtle dark matte ground grid
    const grid = new THREE.GridHelper(18, 28, 0x4b5563, 0x333a44)
    grid.position.y = -0.02
    if (Array.isArray(grid.material)) {
      grid.material.forEach((m) => {
        m.transparent = true
        m.opacity = 0.14
      })
    } else {
      grid.material.transparent = true
      grid.material.opacity = 0.14
    }
    scene.add(grid)

    // Procedural PBR textures
    const strataPBR = createStrataPBR(maxAniso)
    const terrainPBR = createTerrainPBR(maxAniso)
    const roadPBR = createRoadPBR(maxAniso)
    const wallPBR = createRetainingWallPBR(maxAniso)
    const roofPBR = createCorrugatedRoofPBR(maxAniso)
    const houseWallPBR = createHouseWallPBR(maxAniso)
    const rockPBR = createRockPBR(maxAniso)
    const barkPBR = createBarkPBR(maxAniso)
    const solarPBR = createSolarPanelPBR(maxAniso)
    const pineFrondTex = createPineFrondTexture(maxAniso)
    const bambooLeafTex = createBambooLeafTexture(maxAniso)
    const shrubTex = createShrubFoliageTexture(false, maxAniso)
    const rhodoTex = createShrubFoliageTexture(true, maxAniso)

    const trackedDisposables = [
      strataPBR.map, strataPBR.bumpMap, strataPBR.roughnessMap,
      terrainPBR.map, terrainPBR.bumpMap, terrainPBR.roughnessMap,
      roadPBR.map, roadPBR.bumpMap, roadPBR.roughnessMap,
      wallPBR.map, wallPBR.bumpMap, wallPBR.roughnessMap,
      roofPBR.map, roofPBR.bumpMap, roofPBR.roughnessMap,
      houseWallPBR.map, houseWallPBR.bumpMap,
      rockPBR.map, rockPBR.bumpMap,
      barkPBR.map, barkPBR.bumpMap,
      solarPBR.map, solarPBR.roughnessMap,
      pineFrondTex, bambooLeafTex, shrubTex, rhodoTex,
    ]

    // 2. High-Density Terrain (96x96 segments) + Vertex Color AO + Clean Quad Contour Grid
    const segX = 96
    const segZ = 96
    const widthX = 8.0
    const depthZ = 5.2
    const terrainGeo = new THREE.PlaneGeometry(widthX, depthZ, segX, segZ)
    terrainGeo.rotateX(-Math.PI / 2)
    terrainGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(terrainGeo.attributes.position.count * 3), 3)
    )

    const terrainMat = new THREE.MeshStandardMaterial({
      map: terrainPBR.map,
      bumpMap: terrainPBR.bumpMap,
      bumpScale: 0.045,
      roughnessMap: terrainPBR.roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
      vertexColors: true,
    })
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat)
    terrainMesh.receiveShadow = true
    terrainMesh.castShadow = true
    scene.add(terrainMesh)

    const quadStep = 6
    const xLinesCount = Math.floor(segX / quadStep) + 1
    const zLinesCount = Math.floor(segZ / quadStep) + 1
    const quadVertCount = (xLinesCount * segZ + zLinesCount * segX) * 2
    const quadGridGeo = new THREE.BufferGeometry()
    quadGridGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quadVertCount * 3), 3))
    const quadGridMat = new THREE.LineBasicMaterial({
      color: 0xd4dec8,
      transparent: true,
      opacity: 0.085,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
    scene.add(new THREE.LineSegments(quadGridGeo, quadGridMat))

    const terraceStoneMat = new THREE.MeshStandardMaterial({
      map: rockPBR.map,
      bumpMap: rockPBR.bumpMap,
      bumpScale: 0.05,
      color: 0x8b867a,
      roughness: 0.94,
    })
    ;[
      { x: -0.1, z: -1.0, w: 0.14, d: 1.48 },
      { x: 0.16, z: -1.0, w: 0.14, d: 1.42 },
      { x: 0.42, z: -1.0, w: 0.14, d: 1.36 },
      { x: 0.68, z: -1.0, w: 0.14, d: 1.28 },
    ].forEach((tb) => {
      const gy = getTerrainHeight(tb.x, tb.z, 0.4)
      const riser = new THREE.Mesh(new THREE.BoxGeometry(tb.w, 0.22, tb.d), terraceStoneMat)
      riser.position.set(tb.x, gy - 0.09, tb.z)
      riser.castShadow = true
      riser.receiveShadow = true
      scene.add(riser)
    })

    // 3. Displaced Geological Cutaway Walls + Volumetric Water Table Overlay
    const wallSegH = 64
    const wallSegV = 16
    const strataMat = new THREE.MeshStandardMaterial({
      map: strataPBR.map,
      bumpMap: strataPBR.bumpMap,
      bumpScale: 0.11,
      roughnessMap: strataPBR.roughnessMap,
      roughness: 0.9,
      metalness: 0.04,
      vertexColors: true,
      side: THREE.DoubleSide,
    })

    const frontWallGeo = createTexturedWallGeo(wallSegH, wallSegV)
    const backWallGeo = createTexturedWallGeo(wallSegH, wallSegV)
    const leftWallGeo = createTexturedWallGeo(36, wallSegV)
    const rightWallGeo = createTexturedWallGeo(36, wallSegV)

    ;[frontWallGeo, backWallGeo, leftWallGeo, rightWallGeo].forEach((g) => {
      const m = new THREE.Mesh(g, strataMat)
      m.receiveShadow = true
      m.castShadow = true
      scene.add(m)
    })

    const waterWedgeGeo = createTexturedWallGeo(wallSegH, 1)
    const waterWedgeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.27,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const waterWedge = new THREE.Mesh(waterWedgeGeo, waterWedgeMat)
    scene.add(waterWedge)

    const phreaticLineGeo = new THREE.BufferGeometry()
    phreaticLineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((wallSegH + 1) * 3), 3))
    const phreaticLineMat = new THREE.LineDashedMaterial({
      color: 0x5eead4,
      dashSize: 0.16,
      gapSize: 0.08,
    })
    const phreaticLine = new THREE.Line(phreaticLineGeo, phreaticLineMat)
    scene.add(phreaticLine)

    const waterLabelObj = createHighDPILabel('WATER TABLE', '#bae6fd', 32, maxAniso)
    waterLabelObj.sprite.scale.set(1.5, 0.36, 1)
    scene.add(waterLabelObj.sprite)
    trackedDisposables.push(waterLabelObj.texture, waterLabelObj.material)

    // 4. Recessed Flush Borehole Slot + Detailed Scientific Telemetry Mast
    const mastX = -0.82
    const mastZ = depthZ / 2 - 0.14

    const boreholeGroup = new THREE.Group()
    const slotBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 2.18, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.95 })
    )
    slotBack.position.set(mastX, 1.12, depthZ / 2 - 0.01)
    boreholeGroup.add(slotBack)

    const casingMat = new THREE.MeshStandardMaterial({
      color: 0x8a95a3,
      metalness: 0.78,
      roughness: 0.32,
      side: THREE.DoubleSide,
    })
    const casingTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 2.16, 16, 1, true, Math.PI * 0.25, Math.PI * 1.5),
      casingMat
    )
    casingTube.position.set(mastX, 1.12, depthZ / 2 + 0.005)
    boreholeGroup.add(casingTube)

    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 2.08, 8),
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, metalness: 0.5, roughness: 0.3 })
    )
    cable.position.set(mastX, 1.1, depthZ / 2 + 0.015)
    boreholeGroup.add(cable)

    const podMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.85,
      metalness: 0.4,
      roughness: 0.25,
    })
    ;[1.82, 1.32, 0.82, 0.34].forEach((py) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.08, 10), podMat)
      pod.position.set(mastX, py, depthZ / 2 + 0.02)
      boreholeGroup.add(pod)
    })

    ;[
      { text: '2m —', y: 1.92 },
      { text: '-10m —', y: 1.40 },
      { text: '-20m —', y: 0.88 },
      { text: '-30m —', y: 0.36 },
    ].forEach(({ text, y }) => {
      const lbl = createHighDPILabel(text, '#e2e8f0', 30, maxAniso)
      lbl.sprite.scale.set(0.88, 0.22, 1)
      lbl.sprite.position.set(mastX - 0.42, y, depthZ / 2 + 0.14)
      boreholeGroup.add(lbl.sprite)
      trackedDisposables.push(lbl.texture, lbl.material)
    })
    scene.add(boreholeGroup)

    const mastGroup = new THREE.Group()
    const galvSteelMat = new THREE.MeshStandardMaterial({
      color: 0xc8d1dc,
      metalness: 0.8,
      roughness: 0.35,
    })

    const collarPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.27, 0.12, 8),
      new THREE.MeshStandardMaterial({ map: wallPBR.map, roughness: 0.88 })
    )
    collarPad.position.y = 0.06
    collarPad.castShadow = true
    collarPad.receiveShadow = true
    mastGroup.add(collarPad)

    const legH = 1.65
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3 + 0.3
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, legH, 8), galvSteelMat)
      leg.position.set(Math.cos(ang) * 0.065, legH * 0.5 + 0.08, Math.sin(ang) * 0.065)
      leg.rotation.z = Math.cos(ang) * 0.065
      leg.rotation.x = -Math.sin(ang) * 0.065
      leg.castShadow = true
      mastGroup.add(leg)

      ;[0.45, 0.95, 1.42].forEach((by) => {
        const nextAng = ((i + 1) * Math.PI * 2) / 3 + 0.3
        const p1 = new THREE.Vector3(Math.cos(ang) * 0.06, by, Math.sin(ang) * 0.06)
        const p2 = new THREE.Vector3(Math.cos(nextAng) * 0.06, by + 0.18, Math.sin(nextAng) * 0.06)
        const braceGeo = new THREE.TubeGeometry(new THREE.LineCurve3(p1, p2), 2, 0.006, 4, false)
        trackedDisposables.push(braceGeo)
        mastGroup.add(new THREE.Mesh(braceGeo, galvSteelMat))
      })
    }

    const nemaBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.3, 0.17),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.12 })
    )
    nemaBox.position.set(-0.15, 0.68, 0.05)
    nemaBox.castShadow = true
    mastGroup.add(nemaBox)

    const doorSeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.21, 0.27, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 })
    )
    doorSeam.position.set(-0.15, 0.68, 0.135)
    mastGroup.add(doorSeam)

    const statusLedMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x5eead4,
      emissiveIntensity: 1.8,
    })
    const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 10), statusLedMat)
    statusLed.position.set(-0.08, 0.77, 0.145)
    mastGroup.add(statusLed)

    const solarPanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.024, 0.33),
      new THREE.MeshStandardMaterial({
        map: solarPBR.map,
        roughnessMap: solarPBR.roughnessMap,
        roughness: 0.18,
        metalness: 0.35,
      })
    )
    solarPanel.position.set(-0.16, 1.12, 0.16)
    solarPanel.rotation.x = 0.54
    solarPanel.rotation.z = 0.16
    solarPanel.castShadow = true
    mastGroup.add(solarPanel)

    const shieldMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.48 })
    for (let p = 0; p < 5; p++) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.022, 14), shieldMat)
      disc.position.set(0.16, 1.3 + p * 0.032, 0)
      disc.castShadow = true
      mastGroup.add(disc)
    }

    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.56, 6), galvSteelMat)
    whip.position.set(-0.05, 2.02, 0)
    mastGroup.add(whip)

    const anemometerGroup = new THREE.Group()
    anemometerGroup.position.set(0.21, 1.78, 0)
    const crossArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.018), galvSteelMat)
    crossArm.position.set(0.1, 1.73, 0)
    mastGroup.add(crossArm)
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 6), galvSteelMat)
      spoke.rotation.z = Math.PI / 2
      spoke.rotation.y = a
      spoke.position.set(Math.cos(a) * 0.065, 0, Math.sin(a) * 0.065)
      anemometerGroup.add(spoke)
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8, 0, Math.PI), galvSteelMat)
      cup.position.set(Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13)
      cup.rotation.y = a + Math.PI * 0.5
      anemometerGroup.add(cup)
    }
    mastGroup.add(anemometerGroup)
    scene.add(mastGroup)

    // 5. NH-54 Highway Corridor, Retaining Wall, Anchor Plates, Weep Holes & W-Beam Guardrail
    const highwayGroup = new THREE.Group()

    const roadMat = new THREE.MeshStandardMaterial({
      map: roadPBR.map,
      bumpMap: roadPBR.bumpMap,
      bumpScale: 0.03,
      roughnessMap: roadPBR.roughnessMap,
      roughness: 0.88,
      metalness: 0.08,
    })
    const roadDeck = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, depthZ - 0.04), roadMat)
    roadDeck.position.set(1.64, 0.74, 0)
    roadDeck.receiveShadow = true
    highwayGroup.add(roadDeck)

    const retainingWallMat = new THREE.MeshStandardMaterial({
      map: wallPBR.map,
      bumpMap: wallPBR.bumpMap,
      bumpScale: 0.06,
      roughnessMap: wallPBR.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    })
    const retainingWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, depthZ - 0.06), retainingWallMat)
    retainingWall.position.set(1.06, 1.02, 0)
    retainingWall.castShadow = true
    retainingWall.receiveShadow = true
    highwayGroup.add(retainingWall)

    const plateGeo = new THREE.BoxGeometry(0.035, 0.085, 0.085)
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.78, roughness: 0.4 })
    const platePositions = []
    const weepZList = []
    for (let z = -2.25; z <= 2.25; z += 0.42) {
      if (Math.abs(z) < 0.72) continue
      platePositions.push([1.165, 1.18, z], [1.165, 0.96, z])
      weepZList.push(z)
    }
    const anchorPlates = new THREE.InstancedMesh(plateGeo, plateMat, platePositions.length)
    const pDummy = new THREE.Object3D()
    platePositions.forEach(([px, py, pz], idx) => {
      pDummy.position.set(px, py, pz)
      pDummy.updateMatrix()
      anchorPlates.setMatrixAt(idx, pDummy.matrix)
    })
    anchorPlates.castShadow = true
    highwayGroup.add(anchorPlates)

    const weepGeo = new THREE.BoxGeometry(0.025, 0.045, 0.055)
    const weepMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.95 })
    weepZList.forEach((z) => {
      const weep = new THREE.Mesh(weepGeo, weepMat)
      weep.position.set(1.158, 0.8, z)
      highwayGroup.add(weep)
    })

    const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.32 })
    const railUpper = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.045, depthZ - 0.1), railMat)
    railUpper.position.set(2.11, 0.94, 0)
    railUpper.castShadow = true
    highwayGroup.add(railUpper)
    const railLower = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, depthZ - 0.1), railMat)
    railLower.position.set(2.1, 0.89, 0)
    railLower.castShadow = true
    highwayGroup.add(railLower)

    const postCount = 12
    const postGeo = new THREE.BoxGeometry(0.028, 0.24, 0.032)
    const postsMesh = new THREE.InstancedMesh(postGeo, railMat, postCount)
    for (let i = 0; i < postCount; i++) {
      const pz = -2.32 + (i / (postCount - 1)) * 4.64
      pDummy.position.set(2.11, 0.85, pz)
      pDummy.updateMatrix()
      postsMesh.setMatrixAt(i, pDummy.matrix)
    }
    postsMesh.castShadow = true
    highwayGroup.add(postsMesh)
    scene.add(highwayGroup)
    trackedDisposables.push(roadMat, retainingWallMat, plateGeo, plateMat, weepGeo, weepMat, railMat, postGeo)

    // 6. Naturalistic Vegetation & Rocky Outcrops (100% preserved)
    const barkMat = new THREE.MeshStandardMaterial({
      map: barkPBR.map,
      bumpMap: barkPBR.bumpMap,
      bumpScale: 0.04,
      roughness: 0.92,
    })
    const pineFrondMat = new THREE.MeshStandardMaterial({
      map: pineFrondTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.85,
    })
    const bambooLeafMat = new THREE.MeshStandardMaterial({
      map: bambooLeafTex,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.82,
    })
    const shrubMat = new THREE.MeshStandardMaterial({
      map: shrubTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.86,
    })
    const rhodoMat = new THREE.MeshStandardMaterial({
      map: rhodoTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.84,
    })
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockPBR.map,
      bumpMap: rockPBR.bumpMap,
      bumpScale: 0.07,
      roughness: 0.92,
      flatShading: true,
    })
    trackedDisposables.push(barkMat, pineFrondMat, bambooLeafMat, shrubMat, rhodoMat, rockMat)

    const vegRefs = []
    ;[
      [-3.4, -1.65, 1.05, 1], [-2.7, -1.1, 0.95, 2], [-3.35, 0.4, 1.02, 3],
      [-2.35, 1.4, 0.92, 4], [-1.8, -1.9, 0.88, 5], [-1.9, 0.25, 1.04, 6],
      [-0.6, -0.35, 0.86, 7], [-3.0, 1.85, 0.94, 8], [-1.35, -1.25, 0.96, 9],
      [0.2, 0.55, 0.82, 10], [-2.6, -0.1, 0.9, 11], [-0.15, -1.75, 0.78, 12],
      [0.45, -1.95, 0.72, 13],
    ].forEach(([tx, tz, sc, sd]) => {
      const { group, disposables } = createNaturalPineTree(barkMat, pineFrondMat, sc, sd)
      scene.add(group)
      vegRefs.push({ obj: group, x: tx, z: tz, yOff: -0.04 })
      trackedDisposables.push(...disposables)
    })

    const bamboo = createBambooClump(bambooLeafMat)
    scene.add(bamboo.group)
    vegRefs.push({ obj: bamboo.group, x: 0.72, z: -2.05, yOff: -0.05 })
    trackedDisposables.push(...bamboo.disposables)

    ;[
      [-2.55, 0.92, true, 1.0, 1],
      [-1.38, 0.95, true, 0.92, 2],
      [-0.38, 1.18, false, 1.05, 3],
      [0.12, 1.15, false, 0.85, 4],
      [-3.1, -0.65, true, 0.88, 5],
    ].forEach(([sx, sz, isRhodo, sc, sd]) => {
      const sh = createShrubCluster(isRhodo ? rhodoMat : shrubMat, sc, sd)
      scene.add(sh.group)
      vegRefs.push({ obj: sh.group, x: sx, z: sz, yOff: -0.02 })
      trackedDisposables.push(...sh.disposables)
    })

    ;[
      [-2.15, 1.3, 0.22, 1],
      [0.18, 1.42, 0.28, 2],
      [0.54, 1.72, 0.2, 3],
      [-1.38, 1.82, 0.17, 4],
      [0.52, 0.95, 0.19, 5],
    ].forEach(([rx, rz, rr, sd]) => {
      const { mesh, geo } = createRockyOutcrop(rockMat, rr, sd)
      scene.add(mesh)
      vegRefs.push({ obj: mesh, x: rx, z: rz, yOff: -0.03 })
      trackedDisposables.push(geo)
    })

    // 7. Terraced Northeast Indian Village Dwellings (100% preserved)
    const dwellingWallMat = new THREE.MeshStandardMaterial({
      map: houseWallPBR.map,
      bumpMap: houseWallPBR.bumpMap,
      bumpScale: 0.03,
      roughness: 0.88,
    })
    const dwellingRoofMat = new THREE.MeshStandardMaterial({
      map: roofPBR.map,
      bumpMap: roofPBR.bumpMap,
      bumpScale: 0.055,
      roughnessMap: roofPBR.roughnessMap,
      roughness: 0.6,
      metalness: 0.32,
    })
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x4a392a, roughness: 0.9 })
    const winEmissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffcf7a,
      emissive: 0xffb84d,
      emissiveIntensity: 1.35,
    })
    trackedDisposables.push(dwellingWallMat, dwellingRoofMat, timberMat, winEmissiveMat)

    const houseSpecs = [
      { x: 2.82, z: -1.48, rot: 0.08, scale: 0.98 },
      { x: 3.22, z: -0.42, rot: -0.06, scale: 0.92 },
      { x: 2.9, z: 0.78, rot: 0.05, scale: 1.04 },
      { x: 3.36, z: 1.74, rot: -0.1, scale: 0.84 },
    ]
    houseSpecs.forEach((hs) => {
      const house = createNerDwelling(
        dwellingWallMat,
        dwellingRoofMat,
        timberMat,
        terraceStoneMat,
        winEmissiveMat,
        hs.scale
      )
      house.position.set(hs.x, getTerrainHeight(hs.x, hs.z, 0.4) - 0.14, hs.z)
      house.rotation.y = hs.rot
      scene.add(house)
    })

    // =========================================================================
    // 8. HIGH-VISIBILITY MONSOON RAIN, SPLASHES & WEEP-HOLE SEEPAGE SYSTEMS
    // =========================================================================

    // A. Wind-slanted monsoon rain streaks (650 streaks, frustumCulled = false)
    const maxDrops = 650
    const rainPos = new Float32Array(maxDrops * 2 * 3)
    const dropMeta = Array.from({ length: maxDrops }, () => ({
      x: (Math.random() - 0.5) * (widthX + 2.4),
      y: 0.8 + Math.random() * 5.6,
      z: (Math.random() - 0.5) * (depthZ + 1.6),
      speed: 5.2 + Math.random() * 3.8,
      len: 0.34 + Math.random() * 0.24,
    }))
    const rainGeo = new THREE.BufferGeometry()
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xb8dcff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
    const rainLines = new THREE.LineSegments(rainGeo, rainMat)
    rainLines.frustumCulled = false
    scene.add(rainLines)

    // B. Surface rain splashes on NH-54 asphalt & village roofs (InstancedMesh, frustumCulled = false)
    const splashCount = 56
    const splashGeo = new THREE.RingGeometry(0.02, 0.055, 14)
    splashGeo.rotateX(-Math.PI / 2)
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, splashCount)
    splashMesh.frustumCulled = false
    const splashMeta = Array.from({ length: splashCount }, (_, i) => {
      const onRoof = i >= 44
      const hs = houseSpecs[i % houseSpecs.length]
      return {
        x: onRoof ? hs.x + (Math.random() - 0.5) * 0.42 : 1.2 + Math.random() * 0.86,
        z: onRoof ? hs.z + (Math.random() - 0.5) * 0.32 : (Math.random() - 0.5) * (depthZ - 0.3),
        y: onRoof ? getTerrainHeight(hs.x, hs.z, 0.4) + 0.48 : 0.778,
        age: Math.random(),
        speed: 1.6 + Math.random() * 1.4,
      }
    })
    scene.add(splashMesh)

    // C. Retaining wall weep-hole water seepage trickles (LineSegments, frustumCulled = false)
    const seepageSegs = weepZList.length * 4
    const seepagePos = new Float32Array(seepageSegs * 2 * 3)
    const seepageGeo = new THREE.BufferGeometry()
    seepageGeo.setAttribute('position', new THREE.BufferAttribute(seepagePos, 3))
    const seepageMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    })
    const seepageLines = new THREE.LineSegments(seepageGeo, seepageMat)
    seepageLines.frustumCulled = false
    scene.add(seepageLines)

    // =========================================================================
    // 9. MULTI-STAGE LANDSLIDE, SLIP PLANE, TENSION CRACKS, DEBRIS & MUDFLOW
    // =========================================================================

    // A. Glowing dashed rotational slip-surface arc + "SLIP PLANE" label
    const slipPointsCount = 30
    const slipGeo = new THREE.BufferGeometry()
    slipGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(slipPointsCount * 3), 3))
    const slipMat = new THREE.LineDashedMaterial({
      color: 0xe5484d,
      dashSize: 0.18,
      gapSize: 0.09,
      transparent: true,
      opacity: 0.95,
    })
    const slipLine = new THREE.Line(slipGeo, slipMat)
    slipLine.visible = false
    scene.add(slipLine)

    const slipLabelObj = createHighDPILabel('SLIP PLANE', '#fca5a5', 28, maxAniso)
    slipLabelObj.sprite.scale.set(1.25, 0.3, 1)
    slipLabelObj.sprite.visible = false
    scene.add(slipLabelObj.sprite)
    trackedDisposables.push(slipLabelObj.texture, slipLabelObj.material)

    // B. Upper-slope mud scarp & jagged tension fissures (High/Critical)
    const scarpGeo = new THREE.PlaneGeometry(1.65, 1.5, 14, 12)
    scarpGeo.rotateX(-Math.PI / 2)
    const scarpMat = new THREE.MeshStandardMaterial({
      color: 0x3b2a1e,
      bumpMap: rockPBR.bumpMap,
      bumpScale: 0.08,
      roughness: 0.28,
      metalness: 0.05,
      transparent: true,
      opacity: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    const scarpMesh = new THREE.Mesh(scarpGeo, scarpMat)
    scarpMesh.receiveShadow = true
    scene.add(scarpMesh)

    const crackGeo = new THREE.BufferGeometry()
    const crackSegments = 24
    crackGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(crackSegments * 2 * 3), 3))
    const crackMat = new THREE.LineBasicMaterial({
      color: 0x1a120b,
      transparent: true,
      opacity: 0.0,
    })
    const crackLines = new THREE.LineSegments(crackGeo, crackMat)
    crackLines.frustumCulled = false
    scene.add(crackLines)

    // C. Active GPU-Instanced Rockfall & Debris Avalanche (128 deformed rock/mud clods, frustumCulled = false)
    const debrisCount = 128
    const debrisGeo = new THREE.IcosahedronGeometry(0.072, 1)
    const dPos = debrisGeo.attributes.position
    for (let i = 0; i < dPos.count; i++) {
      const f = 0.78 + hash2(i * 3.1, i * 1.7) * 0.44
      dPos.setXYZ(i, dPos.getX(i) * f * 1.2, dPos.getY(i) * f * 0.82, dPos.getZ(i) * f)
    }
    debrisGeo.computeVertexNormals()
    const debrisMat = new THREE.MeshStandardMaterial({
      map: rockPBR.map,
      bumpMap: rockPBR.bumpMap,
      bumpScale: 0.05,
      color: 0x76604c,
      roughness: 0.72,
      flatShading: true,
    })
    const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisCount)
    debrisMesh.castShadow = true
    debrisMesh.receiveShadow = true
    debrisMesh.frustumCulled = false

    const dummy = new THREE.Object3D()
    const debrisState = Array.from({ length: debrisCount }, (_, i) => ({
      x: -1.45 + Math.random() * 1.65,
      z: -0.55 + Math.random() * 2.35, // concentrated in active failure chute above road
      vx: 0.55 + Math.random() * 1.25,
      vz: (Math.random() - 0.5) * 0.22,
      rotSpeed: (Math.random() - 0.5) * 8,
      rot: Math.random() * Math.PI,
      scale: 0.5 + Math.random() * 1.05,
      phase: i / debrisCount,
      settled: false,
      settleTimer: 0,
    }))
    scene.add(debrisMesh)

    // D. Wet Mudflow Slurry Lobe creeping over retaining wall onto NH-54 asphalt (Critical)
    const mudLobeGeo = new THREE.PlaneGeometry(1.95, 1.55, 22, 14)
    mudLobeGeo.rotateX(-Math.PI / 2)
    const mudLobeMat = new THREE.MeshStandardMaterial({
      color: 0x3e2b1d,
      bumpMap: terrainPBR.bumpMap,
      bumpScale: 0.06,
      roughness: 0.2,
      metalness: 0.08,
      transparent: true,
      opacity: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
    const mudLobeMesh = new THREE.Mesh(mudLobeGeo, mudLobeMat)
    mudLobeMesh.receiveShadow = true
    scene.add(mudLobeMesh)

    // E. Impact Dust / Mud-Spray Plume at retaining wall & road (InstancedMesh, frustumCulled = false)
    const plumeCount = 36
    const plumeGeo = new THREE.SphereGeometry(0.11, 8, 8)
    const plumeMat = new THREE.MeshBasicMaterial({
      color: 0x8b7e72,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
    const plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, plumeCount)
    plumeMesh.frustumCulled = false
    const plumeMeta = Array.from({ length: plumeCount }, () => ({
      x: 1.08 + Math.random() * 0.72,
      z: -0.45 + Math.random() * 2.1,
      age: Math.random(),
      speed: 0.45 + Math.random() * 0.55,
      baseScale: 0.6 + Math.random() * 0.9,
    }))
    scene.add(plumeMesh)

    // F. Subtle Pulsing Crimson Hazard Strip along threatened NH-54 road section (Critical)
    const hazardStripGeo = new THREE.PlaneGeometry(0.96, 2.35)
    hazardStripGeo.rotateX(-Math.PI / 2)
    const hazardStripMat = new THREE.MeshBasicMaterial({
      color: 0xe5484d,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    })
    const hazardStrip = new THREE.Mesh(hazardStripGeo, hazardStripMat)
    hazardStrip.position.set(1.64, 0.776, 0.55)
    scene.add(hazardStrip)

    trackedDisposables.push(
      splashGeo, splashMat, seepageGeo, seepageMat,
      scarpGeo, scarpMat, crackGeo, crackMat,
      mudLobeGeo, mudLobeMat, plumeGeo, plumeMat,
      hazardStripGeo, hazardStripMat
    )

    // Geometry updater
    const updateWall = (geo, segH, getXZ, effTilt, satFrac, isFault, bumpAxis) => {
      const pos = geo.attributes.position
      const col = geo.attributes.color
      for (let i = 0; i <= segH; i++) {
        const [x, z] = getXZ(i / segH)
        const topY = getTerrainHeight(x, z, effTilt)
        const waterY = topY * (0.18 + satFrac * 0.72)
        for (let j = 0; j <= wallSegV; j++) {
          const depthFrac = j / wallSegV
          const y = topY * (1 - depthFrac)
          const ledge =
            j > 0 && j < wallSegV ? Math.sin(depthFrac * 22 + i * 0.45) * 0.014 : 0
          const wx = bumpAxis === 'x' ? x + ledge : x
          const wz = bumpAxis === 'z' ? z + ledge : z
          const idx = i * (wallSegV + 1) + j
          pos.setXYZ(idx, wx, y, wz)

          const wetShade = !isFault && y <= waterY ? 0.65 : 1.0
          col.setXYZ(idx, wetShade, wetShade * (wetShade < 1 ? 1.06 : 1), wetShade * (wetShade < 1 ? 1.12 : 1))
        }
      }
      pos.needsUpdate = true
      col.needsUpdate = true
      geo.computeVertexNormals()
    }

    const updateDynamicTerrainAndOverlays = (tiltVal, moistureVal, tSec, isFault, riskLevel, mudProgress) => {
      const effTilt = isFault ? 0.4 : tiltVal
      const satFrac = Math.min(1, Math.max(0.08, (isFault ? 38 : moistureVal) / 100))

      // 1. Displace 96x96 terrain + AO + moisture darkening
      const tPos = terrainGeo.attributes.position
      const tCol = terrainGeo.attributes.color
      for (let i = 0; i < tPos.count; i++) {
        const vx = tPos.getX(i)
        const vz = tPos.getZ(i)
        const vy = getTerrainHeight(vx, vz, effTilt)
        tPos.setY(i, vy)

        const nearWall = Math.max(0, 1 - Math.abs(vx - 1.06) / 0.45)
        const ao = 1.0 - nearWall * 0.24
        const damp = !isFault && satFrac > 0.45 ? 1.0 - (satFrac - 0.45) * 0.42 : 1.0
        const shade = ao * damp
        tCol.setXYZ(i, shade, shade, shade)
      }
      tPos.needsUpdate = true
      tCol.needsUpdate = true
      terrainGeo.computeVertexNormals()

      // 2. Clean Quad Contour/Survey Grid
      const qArr = quadGridGeo.attributes.position.array
      let qIdx = 0
      const yLift = 0.014
      for (let ix = 0; ix <= segX; ix += quadStep) {
        const x = -widthX / 2 + (ix / segX) * widthX
        for (let iz = 0; iz < segZ; iz++) {
          const z0 = -depthZ / 2 + (iz / segZ) * depthZ
          const z1 = -depthZ / 2 + ((iz + 1) / segZ) * depthZ
          qArr[qIdx++] = x
          qArr[qIdx++] = getTerrainHeight(x, z0, effTilt) + yLift
          qArr[qIdx++] = z0
          qArr[qIdx++] = x
          qArr[qIdx++] = getTerrainHeight(x, z1, effTilt) + yLift
          qArr[qIdx++] = z1
        }
      }
      for (let iz = 0; iz <= segZ; iz += quadStep) {
        const z = -depthZ / 2 + (iz / segZ) * depthZ
        for (let ix = 0; ix < segX; ix++) {
          const x0 = -widthX / 2 + (ix / segX) * widthX
          const x1 = -widthX / 2 + ((ix + 1) / segX) * widthX
          qArr[qIdx++] = x0
          qArr[qIdx++] = getTerrainHeight(x0, z, effTilt) + yLift
          qArr[qIdx++] = z
          qArr[qIdx++] = x1
          qArr[qIdx++] = getTerrainHeight(x1, z, effTilt) + yLift
          qArr[qIdx++] = z
        }
      }
      quadGridGeo.attributes.position.needsUpdate = true

      vegRefs.forEach((v) => {
        v.obj.position.set(v.x, getTerrainHeight(v.x, v.z, effTilt) + v.yOff, v.z)
      })

      updateWall(frontWallGeo, wallSegH, (u) => [-widthX / 2 + u * widthX, depthZ / 2], effTilt, satFrac, isFault, 'z')
      updateWall(backWallGeo, wallSegH, (u) => [-widthX / 2 + u * widthX, -depthZ / 2], effTilt, satFrac, isFault, 'z')
      updateWall(leftWallGeo, 36, (u) => [-widthX / 2, -depthZ / 2 + u * depthZ], effTilt, satFrac, isFault, 'x')
      updateWall(rightWallGeo, 36, (u) => [widthX / 2, -depthZ / 2 + u * depthZ], effTilt, satFrac, isFault, 'x')

      // 3. Water Table Overlay & Phreatic Line
      waterWedge.visible = !isFault
      phreaticLineMat.color.setHex(isFault ? 0x94a3b8 : 0x5eead4)
      waterLabelObj.sprite.visible = true

      const wPos = waterWedgeGeo.attributes.position
      const pPos = phreaticLineGeo.attributes.position
      for (let i = 0; i <= wallSegH; i++) {
        const x = -widthX / 2 + (i / wallSegH) * widthX
        const maxH = getTerrainHeight(x, depthZ / 2, effTilt) - 0.08
        const wave = reducedMotion || isFault ? 0 : Math.sin(tSec * 2.1 + x * 1.1) * 0.018
        const wy = Math.min(maxH, Math.max(0.08, maxH * (0.18 + satFrac * 0.72) + wave))
        wPos.setXYZ(i * 2, x, wy, depthZ / 2 + 0.028)
        wPos.setXYZ(i * 2 + 1, x, 0.0, depthZ / 2 + 0.028)
        pPos.setXYZ(i, x, wy, depthZ / 2 + 0.042)
      }
      wPos.needsUpdate = true
      pPos.needsUpdate = true
      phreaticLine.computeLineDistances()

      const lblX = -2.65
      const lblMaxH = getTerrainHeight(lblX, depthZ / 2, effTilt) - 0.08
      const lblY = Math.min(lblMaxH, Math.max(0.25, lblMaxH * (0.18 + satFrac * 0.72))) + 0.22
      waterLabelObj.sprite.position.set(lblX, lblY, depthZ / 2 + 0.16)

      // 4. Slip-surface rotational arc + "SLIP PLANE" label (High / Critical)
      const showSlip = !isFault && (riskLevel === 'High' || riskLevel === 'Critical' || effTilt >= 2.2)
      slipLine.visible = showSlip
      slipLabelObj.sprite.visible = showSlip
      if (showSlip) {
        const sPos = slipGeo.attributes.position
        const x0 = -2.35
        const x1 = 1.04
        const y0 = getTerrainHeight(x0, depthZ / 2, effTilt)
        const y1 = getTerrainHeight(x1, depthZ / 2, effTilt)
        for (let i = 0; i < slipPointsCount; i++) {
          const u = i / (slipPointsCount - 1)
          const x = x0 + (x1 - x0) * u
          const linearY = y0 + (y1 - y0) * u
          const sag = Math.sin(u * Math.PI) * 0.92
          sPos.setXYZ(i, x, Math.max(0.2, linearY - sag), depthZ / 2 + 0.065)
        }
        sPos.needsUpdate = true
        slipLine.computeLineDistances()
        slipMat.opacity = reducedMotion ? 0.92 : 0.65 + 0.35 * Math.sin(tSec * 5.2)

        const midX = -0.65
        const midY = (y0 + y1) * 0.5 - 0.72
        slipLabelObj.sprite.position.set(midX, Math.max(0.45, midY), depthZ / 2 + 0.22)
      }

      // 5. Upper-slope mud scarp & tension cracks conformed to live terrain
      if (scarpMat.opacity > 0.01) {
        const scPos = scarpGeo.attributes.position
        const cx = -0.32
        const cz = 0.65
        for (let i = 0; i < scPos.count; i++) {
          const lx = scPos.getX(i)
          const lz = scPos.getZ(i)
          const wx = cx + lx
          const wz = cz + lz
          scPos.setY(i, getTerrainHeight(wx, wz, effTilt) + 0.018)
        }
        scPos.needsUpdate = true
        scarpMesh.position.set(cx, 0, cz)

        // Jagged tension fissures near upper crown of failure zone
        const cArr = crackGeo.attributes.position.array
        let cIdx = 0
        for (let k = 0; k < 3; k++) {
          let fx = -1.25 + k * 0.18
          let fz = -0.15 + k * 0.32
          for (let s = 0; s < 8; s++) {
            const nx = fx + (s % 2 === 0 ? 0.08 : -0.04)
            const nz = fz + 0.16
            cArr[cIdx++] = fx
            cArr[cIdx++] = getTerrainHeight(fx, fz, effTilt) + 0.032
            cArr[cIdx++] = fz
            cArr[cIdx++] = nx
            cArr[cIdx++] = getTerrainHeight(nx, nz, effTilt) + 0.032
            cArr[cIdx++] = nz
            fx = nx
            fz = nz
          }
        }
        crackGeo.attributes.position.needsUpdate = true
      }

      // 6. Wet Mudflow Slurry Lobe creeping over retaining wall onto NH-54 asphalt
      if (mudProgress > 0.01) {
        const mPos = mudLobeGeo.attributes.position
        const startX = -0.15
        const endX = 0.92 + mudProgress * 1.12 // creeps from wall across road lanes
        const cz = 0.62
        for (let i = 0; i < mPos.count; i++) {
          const u = (mPos.getX(i) + 1.95 / 2) / 1.95 // 0..1 along flow
          const v = mPos.getZ(i) / (1.55 / 2) // -1..1 across width
          const wx = startX + u * (endX - startX)
          // Fan wider as it spills onto road
          const fanWidth = 0.48 + u * 0.38 * mudProgress
          const wz = cz + v * fanWidth
          const baseH = getDebrisSurfaceHeight(wx, wz, effTilt, true)
          const dome = Math.max(0, 1 - v * v) * 0.065 * mudProgress
          mPos.setXYZ(i, wx, baseH + dome + 0.014, wz)
        }
        mPos.needsUpdate = true
        mudLobeGeo.computeVertexNormals()
      }
    }

    const resize = () => {
      const w = Math.max(1, container.clientWidth)
      const h = Math.max(1, container.clientHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    const state = {
      rain: telemetryRef.current.rain,
      moisture: telemetryRef.current.moisture,
      tilt: telemetryRef.current.tilt,
      vibration: telemetryRef.current.vibration,
      mudProgress: 0,
      scarpAlpha: 0,
      t: 0,
    }

    const clearFogCol = new THREE.Color(0x0d0f12)
    const stormFogCol = new THREE.Color(0x111722)
    const curFogCol = new THREE.Color()

    let rafId = 0
    let lastTime = performance.now()

    const animate = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now

      const target = telemetryRef.current
      const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 4.8)
      state.rain += (target.rain - state.rain) * k
      state.moisture += (target.moisture - state.moisture) * k
      state.tilt += (target.tilt - state.tilt) * k
      state.vibration += (target.vibration - state.vibration) * k
      if (!reducedMotion) state.t += dt

      const isCritical = !target.isFault && (target.riskLevel === 'Critical' || target.riskScore >= 80 || state.tilt >= 3.8)
      const isHigh = !target.isFault && (target.riskLevel === 'High' || isCritical)
      const isModerate = !target.isFault && target.riskLevel === 'Moderate'

      // Smoothly interpolate mudflow lobe & tension scarp visibility
      const targetMud = isCritical ? 1.0 : 0.0
      const targetScarp = isCritical ? 0.78 : isHigh ? 0.42 : 0.0
      state.mudProgress += (targetMud - state.mudProgress) * (reducedMotion ? 1 : 1 - Math.exp(-dt * 2.2))
      state.scarpAlpha += (targetScarp - state.scarpAlpha) * (reducedMotion ? 1 : 1 - Math.exp(-dt * 3.0))

      scarpMat.opacity = state.scarpAlpha
      crackMat.opacity = state.scarpAlpha * 0.9
      mudLobeMat.opacity = state.mudProgress * 0.88
      mudLobeMesh.visible = state.mudProgress > 0.01

      // Smooth camera preset glide
      if (presetTargetRef.current) {
        const ck = reducedMotion ? 1 : 1 - Math.exp(-dt * 6.5)
        camera.position.lerp(presetTargetRef.current.pos, ck)
        controls.target.lerp(presetTargetRef.current.target, ck)
        if (camera.position.distanceTo(presetTargetRef.current.pos) < 0.02) {
          presetTargetRef.current = null
        }
      }

      // Dynamic Storm Mood & Wet Surface Gloss Response
      const rainNorm = target.isFault ? 0 : Math.min(1, state.rain / 70)
      const wetNorm = target.isFault ? 0 : Math.min(1, Math.max(rainNorm, (state.moisture - 45) / 50))
      roadMat.roughness = 0.88 - wetNorm * 0.68          // glistening wet asphalt (0.20)
      retainingWallMat.roughness = 0.9 - wetNorm * 0.52  // damp sheen on concrete (0.38)
      terrainMat.roughness = 0.92 - wetNorm * 0.46       // saturated slope sheen (0.46)
      keyLight.intensity = 1.85 - rainNorm * 0.58        // overcast storm dimming
      hemiLight.intensity = 0.58 + rainNorm * 0.22
      fog.density = 0.026 + rainNorm * 0.018
      curFogCol.copy(clearFogCol).lerp(stormFogCol, rainNorm)
      fog.color.copy(curFogCol)
      renderer.setClearColor(curFogCol, 1)

      // Status LED pulse & Slip-plane color
      const hex = RISK_HEX[target.isFault ? 'FAULT' : target.riskLevel] || RISK_HEX.Low
      statusLedMat.color.setHex(hex)
      statusLedMat.emissive.setHex(hex)
      statusLedMat.emissiveIntensity =
        isCritical && !reducedMotion
          ? 1.4 + 1.8 * Math.abs(Math.sin(state.t * 8.0))
          : isHigh && !reducedMotion
            ? 1.2 + 0.9 * Math.abs(Math.sin(state.t * 4.0))
            : 1.5
      slipMat.color.setHex(isCritical ? 0xe5484d : 0xe07b39)

      // Pulsing crimson highway hazard strip at Critical risk
      hazardStripMat.opacity =
        isCritical ? (reducedMotion ? 0.28 : 0.14 + 0.18 * Math.abs(Math.sin(state.t * 4.5))) : 0.0

      updateDynamicTerrainAndOverlays(
        state.tilt,
        state.moisture,
        state.t,
        target.isFault,
        target.riskLevel,
        state.mudProgress
      )

      // Amplified Telemetry Mast Downslope Lean + High-Frequency Micro-Tremor
      const mastY = getTerrainHeight(mastX, mastZ, target.isFault ? 0.4 : state.tilt)
      const tremorAmp =
        !reducedMotion && !target.isFault && (isHigh || state.vibration > 0.18)
          ? Math.min(0.065, 0.014 + state.vibration * 0.055)
          : 0
      const tremorX = tremorAmp ? Math.sin(state.t * 58) * tremorAmp : 0
      const tremorZ = tremorAmp ? Math.cos(state.t * 47) * tremorAmp * 0.6 : 0
      mastGroup.position.set(mastX + tremorX, mastY - 0.04, mastZ + tremorZ)
      const visualTiltDeg = target.isFault ? 0 : Math.min(26, state.tilt * 3.6)
      mastGroup.rotation.z = -(visualTiltDeg * Math.PI) / 180

      if (!reducedMotion) {
        anemometerGroup.rotation.y += dt * (2.2 + state.rain * 0.16)
      }

      // 1. Update Wind-Slanted Monsoon Rain Streaks (0 -> 650 streaks)
      const activeDrops =
        target.isFault || state.rain < 1.5
          ? 0
          : Math.min(maxDrops, Math.max(45, Math.round((state.rain / 70) * maxDrops)))
      rainMat.opacity = activeDrops > 0 ? 0.35 + rainNorm * 0.4 : 0.0

      const rArr = rainGeo.attributes.position.array
      for (let i = 0; i < maxDrops; i++) {
        const idx = i * 6
        if (i >= activeDrops) {
          rArr[idx + 1] = -30
          rArr[idx + 4] = -30
          continue
        }
        const d = dropMeta[i]
        if (!reducedMotion) {
          const speedMul = 0.85 + rainNorm * 0.9
          d.y -= dt * d.speed * speedMul
          d.x -= dt * (1.45 * speedMul) // ~15 deg wind slant
          const gx = Math.max(-4, Math.min(4, d.x))
          const gz = Math.max(-2.6, Math.min(2.6, d.z))
          const ground = getTerrainHeight(gx, gz, state.tilt)
          if (d.y < ground) {
            d.y = 4.6 + Math.random() * 2.0
            d.x = (Math.random() - 0.5) * (widthX + 2.4) + 0.9
            d.z = (Math.random() - 0.5) * (depthZ + 1.4)
          }
        }
        const streakLen = d.len * (0.85 + rainNorm * 0.65)
        rArr[idx] = d.x
        rArr[idx + 1] = d.y
        rArr[idx + 2] = d.z
        rArr[idx + 3] = d.x - streakLen * 0.27
        rArr[idx + 4] = d.y - streakLen
        rArr[idx + 5] = d.z
      }
      rainGeo.attributes.position.needsUpdate = true

      // 2. Surface Rain Splashes on Asphalt & Roofs (when rain > 15 mm/hr)
      const showSplashes = !target.isFault && state.rain > 15
      splashMat.opacity = showSplashes ? 0.25 + rainNorm * 0.35 : 0.0
      for (let i = 0; i < splashCount; i++) {
        if (!showSplashes) {
          dummy.position.set(0, -30, 0)
          dummy.scale.setScalar(0.001)
          dummy.updateMatrix()
          splashMesh.setMatrixAt(i, dummy.matrix)
          continue
        }
        const sp = splashMeta[i]
        if (!reducedMotion) {
          sp.age += dt * sp.speed
          if (sp.age > 1.0) {
            sp.age = 0
            if (i < 44) {
              sp.x = 1.2 + Math.random() * 0.86
              sp.z = (Math.random() - 0.5) * (depthZ - 0.3)
            }
          }
        }
        const sc = 0.25 + sp.age * 1.45
        dummy.position.set(sp.x, sp.y, sp.z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(sc, 1, sc)
        dummy.updateMatrix()
        splashMesh.setMatrixAt(i, dummy.matrix)
      }
      splashMesh.instanceMatrix.needsUpdate = true

      // 3. Retaining Wall Weep-Hole Seepage Trickles (High rain or saturation)
      const showSeepage = !target.isFault && (state.rain >= 25 || state.moisture >= 72)
      seepageMat.opacity = showSeepage ? 0.45 + wetNorm * 0.3 : 0.0
      if (showSeepage) {
        const sArr = seepageGeo.attributes.position.array
        let sIdx = 0
        weepZList.forEach((wz, wi) => {
          for (let seg = 0; seg < 4; seg++) {
            const t0 = seg / 4
            const t1 = (seg + 1) / 4
            const flow = reducedMotion ? 0 : ((state.t * 1.8 + wi * 0.23) % 1) * 0.02
            const x0 = 1.16 + t0 * 0.14 + flow
            const x1 = 1.16 + t1 * 0.14 + flow
            const y0 = 0.8 - t0 * t0 * 0.03
            const y1 = 0.8 - t1 * t1 * 0.03
            sArr[sIdx++] = x0
            sArr[sIdx++] = y0
            sArr[sIdx++] = wz
            sArr[sIdx++] = x1
            sArr[sIdx++] = y1
            sArr[sIdx++] = wz
          }
        })
        seepageGeo.attributes.position.needsUpdate = true
      }

      // 4. Multi-Stage GPU-Instanced Rockfall & Debris Avalanche
      const activeDebris = target.isFault
        ? 0
        : isCritical
          ? debrisCount
          : isHigh
            ? 48
            : isModerate
              ? 12
              : 0

      for (let i = 0; i < debrisCount; i++) {
        if (i >= activeDebris) {
          dummy.position.set(0, -30, 0)
          dummy.scale.setScalar(0.001)
          dummy.updateMatrix()
          debrisMesh.setMatrixAt(i, dummy.matrix)
          continue
        }
        const d = debrisState[i]
        const allowSpill = isCritical
        const maxX = allowSpill ? 2.04 : isHigh ? 0.94 : 0.62

        if (!reducedMotion) {
          const speedMul = isCritical ? 1.85 : isHigh ? 1.05 : 0.35
          d.x += dt * d.vx * speedMul
          d.z += dt * d.vz * speedMul
          d.rot += dt * d.rotSpeed * speedMul

          if (d.x > maxX || Math.abs(d.z) > depthZ * 0.46) {
            // Brief accumulation pause on highway/wall before recycling
            d.settleTimer += dt
            if (d.settleTimer > (allowSpill ? 0.75 : 0.35)) {
              d.x = -1.55 + Math.random() * 1.45
              d.z = -0.55 + Math.random() * 2.3
              d.settleTimer = 0
            } else {
              d.x = Math.min(d.x, maxX)
            }
          }
        }

        const surfY = getDebrisSurfaceHeight(d.x, d.z, state.tilt, allowSpill)
        // Slight bounce while actively tumbling, resting flush when settled at road/wall
        const isMoving = d.x < maxX - 0.03
        const bounce = reducedMotion || !isMoving ? 0.02 : Math.abs(Math.sin(d.x * 6.5 + d.phase * 12)) * 0.11
        dummy.position.set(d.x, surfY + 0.045 * d.scale + bounce, d.z)
        dummy.rotation.set(d.rot, d.rot * 0.7, d.rot * 0.45)
        dummy.scale.setScalar(d.scale * (isCritical ? 1.15 : isHigh ? 0.9 : 0.6))
        dummy.updateMatrix()
        debrisMesh.setMatrixAt(i, dummy.matrix)
      }
      debrisMesh.instanceMatrix.needsUpdate = true

      // 5. Impact Dust / Mud-Spray Plume (Critical)
      plumeMat.opacity = isCritical ? 0.22 : 0.0
      for (let i = 0; i < plumeCount; i++) {
        if (!isCritical) {
          dummy.position.set(0, -30, 0)
          dummy.scale.setScalar(0.001)
          dummy.updateMatrix()
          plumeMesh.setMatrixAt(i, dummy.matrix)
          continue
        }
        const pm = plumeMeta[i]
        if (!reducedMotion) {
          pm.age += dt * pm.speed
          if (pm.age > 1.0) {
            pm.age = 0
            pm.x = 1.05 + Math.random() * 0.8
            pm.z = -0.4 + Math.random() * 2.0
          }
        }
        const sc = pm.baseScale * (0.4 + pm.age * 1.35) * (1 - pm.age * 0.45)
        dummy.position.set(pm.x + pm.age * 0.22, 0.85 + pm.age * 0.65, pm.z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.setScalar(Math.max(0.01, sc))
        dummy.updateMatrix()
        plumeMesh.setMatrixAt(i, dummy.matrix)
      }
      plumeMesh.instanceMatrix.needsUpdate = true

      controls.update()
      renderer.render(scene, camera)

      if (!document.hidden) {
        rafId = requestAnimationFrame(animate)
      }
    }

    const onVisibility = () => {
      if (!document.hidden) {
        lastTime = performance.now()
        rafId = requestAnimationFrame(animate)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    rafId = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(rafId)
      document.removeEventListener('visibilitychange', onVisibility)
      controls.removeEventListener('start', onControlStart)
      ro.disconnect()
      controls.dispose()
      roomEnv.dispose()
      envRT.dispose()
      pmremGenerator.dispose()

      const toDispose = new Set(trackedDisposables)
      scene.traverse((obj) => {
        if (obj.geometry) toDispose.add(obj.geometry)
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          mats.forEach((mat) => {
            if (!mat) return
            toDispose.add(mat)
            if (mat.map) toDispose.add(mat.map)
            if (mat.bumpMap) toDispose.add(mat.bumpMap)
            if (mat.roughnessMap) toDispose.add(mat.roughnessMap)
            if (mat.normalMap) toDispose.add(mat.normalMap)
            if (mat.emissiveMap) toDispose.add(mat.emissiveMap)
            if (mat.alphaMap) toDispose.add(mat.alphaMap)
          })
        }
      })
      toDispose.forEach((resource) => resource?.dispose?.())
      renderer.dispose()
    }
  }, [])

  const isFault = health?.status === 'FAULT'
  const level = isFault ? 'FAULT' : risk?.risk_level || 'Low'
  const hud = RISK_HUD[level] || RISK_HUD.Low
  const moistPct = Math.min(100, Math.max(0, Number(telemetry?.soil_moisture_pct ?? 38)))
  const waterDepthM = (22.0 - (moistPct / 100) * 19.9).toFixed(1)
  const waterRegime =
    moistPct >= 75 ? 'NEAR-SURFACE SATURATION' : moistPct >= 55 ? 'MONSOON RECHARGE' : 'SEASONAL BASELINE'

  return (
    <div className="rounded-2xl border border-[#ededed]/[0.08] bg-[#19191b] p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-[#ededed]">
            3D geotechnical slope cutaway &amp; highway corridor
          </h2>
          <p className="font-mono text-xs text-[#85858b]">
            Three.js WebGL &middot; Drag to orbit
          </p>
        </div>

        {/* Camera View Presets */}
        <div className="flex items-center gap-1 rounded-lg border border-[#ededed]/[0.08] bg-[#141415] p-1">
          {Object.entries(CAMERA_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              onClick={() => handleSelectPreset(key)}
              className={`rounded-md px-2.5 py-1 text-xs transition-colors duration-150 ${
                activePreset === key
                  ? 'border border-[#ededed]/15 bg-[#232325] text-[#ededed]'
                  : 'border border-transparent text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-80 w-full overflow-hidden rounded-xl border border-[#ededed]/[0.08] bg-[#0d0f12] lg:h-[400px]">
        {webglError ? (
          <div className="flex h-full items-center justify-center text-xs text-[#85858b]">
            WebGL unavailable in this browser context
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
        )}

        {/* Viewport HUD */}
        <div className="pointer-events-none absolute top-3 left-3.5 font-mono text-xs text-[#d4d4d8]">
          ELEV {node?.elevation_m ?? 1132} m &middot; {node?.node_id}
        </div>
        <div
          className="pointer-events-none absolute top-3 right-3.5 font-mono text-xs"
          style={{ color: hud.color }}
        >
          TELEMETRY: {isFault ? 'FAULT' : 'ONLINE'} &bull; {hud.label}
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3.5 font-mono text-xs text-[#d4d4d8]">
          {isFault
            ? 'WATER TABLE — 14.4 m (ESTIMATED BASELINE • SENSOR FAULT)'
            : `WATER TABLE — ${waterDepthM} m (${waterRegime})`}
        </div>
      </div>
    </div>
  )
}
