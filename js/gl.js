/* ==========================================================================
   LUUP · js/gl.js — Unified Three.js 3D Stage & Ice-Cool On-Demand 60fps Engine
   ========================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  $, clamp, lerp, lerpSnap, smoothstep, hashStr, shadeHex,
  isYtFallbackArt, loadedImageCache, failedImageUrls, loadCorsImage,
} from './utils.js';
import { state, getActiveShelfTracks, getCurrentTrack } from './state.js';
import {
  paletteCache, resolveVinylSpec, extractPaletteFromImage,
  getTrackPalette, getEffectiveRealSet, classifyMediumScan,
} from './pressings.js';
import {
  VINYL_VERT, VINYL_FRAG, POLY_VERT, POLY_FRAG, REFL_VERT, REFL_FRAG,
  LIGHTING_PRESETS, makeWaterUniformArrays, updateWaterUniforms,
} from './shaders.js';
import {
  setTextureAnisoProvider, buildPaperGrainTextures, buildLabelStamperBump,
  buildTonearmShadowTex, buildVinylArtTexture, buildCenterLabelTexture,
  buildSleeveFrontTexture, buildSleeveBackTexture, buildInnerInsertTexture,
  buildSleeveSpineTexture, buildSleeveOpenEdgeTexture,
} from './textures.js';
import { Foley } from './foley.js';
import { upgradeMeta } from './api.js';

const _glCbs = {
  onFocusedShelfChanged: null,
  updateAnatomyHotspots: null,
  updateCompareHudUI: null,
  updateShelfMeta: null,
  paintDetailPressingUI: null,
};
export function registerGlCallbacks(cbs = {}) { Object.assign(_glCbs, cbs); }

const SLEEVE_SIZE = 3.60;
const SLEEVE_DEPTH = 0.074; // Authentic slim 6.2mm LP cardboard jacket thickness with clean 3D depth clearance!
const VINYL_RAD = 1.714;    // Exact 300/315 real-world disc-to-jacket ratio!
const VINYL_THICK = 0.022;  // Authentic wafer-thin 1.9mm 180g PVC thickness!
const MAX_COVER_SLOTS = 11;

function makeDummyTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([16, 16, 20, 255]), 1, 1);
  tex.needsUpdate = true; return tex;
}

const IS_TOUCH_DEVICE = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window);


const GL = {
  ready: false,
  renderer: null, scene: null, camera: null, dummyTex: null, envRT: null,
  lights: null, lightPresetIdx: 0, curLight: null,
  paperBumpTex: null, paperRoughTex: null, labelBumpTex: null, shadowTex: null,
  sleeveGroup: null, sleeves: [],
  vinylGroup: null, vinylBody: null, vinylShaderMat: null, vinylEdgeMat: null,
  topFace: null, bottomFace: null, labelMesh: null, labelMat: null, labelMeshB: null, labelMatB: null,
  holeRing: null, hole: null, holeRingB: null, holeB: null,
  // Side-by-Side 3D Compare Pressing B rig (shares exact lighting preset & synchronized 360° orbit!)
  compareBlend: 0, compareVinylGroup: null, compareVinylBody: null, compareVinylShaderMat: null,
  compareVinylEdgeMat: null, compareTopFace: null, compareBottomFace: null,
  compareLabelMesh: null, compareLabelMat: null, compareLabelMeshB: null, compareLabelMatB: null,
  compareHoleRing: null, compareHole: null, compareHoleRingB: null, compareHoleB: null,
  activeCompareKey: '', compareTexPack: null,
  // Single-sheet insert + 2-Panel Hinged 3D Gatefold rig
  insertGroup: null, insertMesh: null, insertFrontMat: null, insertBackMat: null, insertEdgeMat: null,
  gatefoldGroup: null, gfLeftPivot: null, gfRightPivot: null,
  gfLeftFrontMat: null, gfLeftBackMat: null, gfRightFrontMat: null, gfRightBackMat: null,
  insertAspectFront: 1.0, insertAspectBack: 1.0, insertIsGatefold: false, gatefoldOpen: 0,
  deckGroup: null, tonearmPivot: null, tonearmArmGroup: null, tonearmShadowPivot: null, tonearmShadowMat: null,
  tonearmState: { angle: 0.04, lift: 1.0, prevPlaying: false, prevUid: '', scrubCueTimer: 0, landed: false },
  deckMaterials: [], deckOpacity: 0,
  sleeveTexCache: new Map(), vinylTexCache: new Map(), waxArtCache: new Map(), insertTexCache: new Map(),
  activeVinylKey: '', activeInsertKey: '',
  // Cached layout rects (updated via ResizeObserver / resize / view change — ZERO per-frame DOM reflows!)
  rects: { shelf: null, detail: null, player: null },
  detailScrollTop: 0, isDualPane: false,
  detailHiResReady: false, detailHiResTimer: null,
  vinylRebuildTimer: null, insertRebuildTimer: null,
  pendingVinylRebuild: null, pendingInsertRebuild: null, pendingHiResUpgrade: false, deferredFlushTimer: null,
  baseDpr: 1.5, currentDpr: 1.5, dprRestoreTimer: null,
  shelfPos: 0, shelfTarget: 0, shelfVel: 0, isDraggingShelf: false,
  tiltX: 0, tiltY: 0, tiltTargetX: 0, tiltTargetY: 0,
  inspectMode: 'front', orbitY: 0, orbitTargetY: 0, orbitX: 0, orbitTargetX: 0, insertSlide: 0, vinylFocus: 0,
  fsBlend: 0, fsZoom: 1.0, fsZoomTarget: 1.0,
  pkgPivot: { x: 0, y: 0, z: 1.6, scale: 1 },
  vinylPose: { x: 0, y: 0, z: 0, rx: 0, ry: 0, scale: 1, spin: 0, spinVel: 0, opacity: 0, shadow: 0, sleeveEdgeX: 0 },
  detailSleevePose: { x: 0, y: 0, z: 0, rx: 0, ry: 0, baseRy: 0, scale: 1 },
  pullOutProgress: 0, reinsertAnim: 0,
  rafId: null, awakeUntil: 0, lastRenderT: 0,
  isOrbiting: false, isScrubbing: false,
  lastT: 0, width: 1, height: 1,
};

/* Adaptive DPR for buttery 60–120fps on touch/mobile GPUs during drag/swipe/compare */
function getBaseDpr() {
  return Math.min(window.devicePixelRatio || 1, IS_TOUCH_DEVICE ? 1.35 : 1.5);
}
function applyRendererDpr(targetDpr) {
  if (!GL.renderer) return;
  const d = Math.max(1.0, Math.round(targetDpr * 100) / 100);
  if (Math.abs(GL.currentDpr - d) < 0.02) return;
  GL.currentDpr = d;
  GL.renderer.setPixelRatio(d);
  if (GL.width > 1 && GL.height > 1) GL.renderer.setSize(GL.width, GL.height, false);
}
function setDynamicDprActive(interacting) {
  if (!IS_TOUCH_DEVICE || !GL.renderer) return;
  clearTimeout(GL.dprRestoreTimer);
  if (interacting || state.compareActive) {
    applyRendererDpr(Math.min(GL.baseDpr, 1.1));
  } else {
    GL.dprRestoreTimer = setTimeout(() => {
      if (!GL.isDraggingShelf && !GL.isOrbiting && !state.compareActive) { applyRendererDpr(GL.baseDpr); requestRender(250); }
    }, 250);
  }
}

/* Cache bounding rects for #shelfStage, #dtPreviewSlot, #plDeckSlot (ZERO getBoundingClientRect in tickGL!) */
function measureCachedRects() {
  const W = GL.width || window.innerWidth || 390;
  const H = GL.height || window.innerHeight || 844;
  const snap = el => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return null;
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  const sh = snap($('shelfStage'));
  if (sh) GL.rects.shelf = sh;
  else if (!GL.rects.shelf) GL.rects.shelf = { left: 0, top: 64, right: W, bottom: Math.max(120, H - 180), width: W, height: Math.max(120, H - 244) };

  const scrollEl = $('dtScroll');
  const st = scrollEl ? (scrollEl.scrollTop || 0) : 0;
  GL.detailScrollTop = st;
  // Detect dual-pane foldable layout (where .dt-scroll becomes a 2-column non-scrolling grid)
  GL.isDualPane = scrollEl ? (window.getComputedStyle(scrollEl).display === 'grid') : false;
  const dt = snap($('dtPreviewSlot'));
  if (dt) {
    // Store un-scrolled base rect so live scrolled position = baseTop - GL.detailScrollTop without reflow!
    const scrollOff = GL.isDualPane ? 0 : st;
    GL.rects.detail = {
      left: dt.left, top: dt.top + scrollOff, right: dt.right, bottom: dt.bottom + scrollOff,
      width: dt.width, height: dt.height
    };
  } else if (!GL.rects.detail) {
    GL.rects.detail = { left: 16, top: 76, right: W - 16, bottom: 340, width: Math.max(200, W - 32), height: 264 };
  }

  const pl = snap($('plDeckSlot'));
  if (pl) GL.rects.player = pl;
  else if (!GL.rects.player) {
    const side = Math.min(W * 0.82, H * 0.44, 390);
    GL.rects.player = { left: (W - side) / 2, top: 80, right: (W + side) / 2, bottom: 80 + side, width: side, height: side };
  }
}

function bakeRoomEnvironment() {
  if (!GL.renderer || !GL.scene) return;
  try {
    if (GL.envRT) { GL.envRT.dispose(); GL.envRT = null; }
    const pmrem = new THREE.PMREMGenerator(GL.renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    GL.scene.environment = envRT.texture;
    GL.scene.environmentIntensity = LIGHTING_PRESETS[GL.lightPresetIdx].envIntensity;
    GL.envRT = envRT;
    roomEnv.dispose();
    pmrem.dispose();
  } catch (e) {}
}

function initGL() {
  const canvas = $('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'default' });
  setTextureAnisoProvider(() => GL.renderer ? GL.renderer.capabilities.getMaxAnisotropy() : 4);
  GL.baseDpr = getBaseDpr();
  GL.currentDpr = GL.baseDpr;
  renderer.setPixelRatio(GL.baseDpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  GL.renderer = renderer;
  GL.dummyTex = makeDummyTexture();

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    GL.sleeveTexCache.clear(); GL.vinylTexCache.clear(); GL.waxArtCache.clear(); GL.insertTexCache.clear();
    GL.activeVinylKey = ''; GL.activeInsertKey = ''; GL.activeCompareKey = '';
    bakeRoomEnvironment(); resizeGL(); requestRender(800);
  }, false);

  const scene = new THREE.Scene(); GL.scene = scene;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
  camera.position.set(0, 0.12, 12.2);
  GL.camera = camera;

  // Studio IBL reflections via RoomEnvironment + PMREMGenerator (disposed immediately after bake!)
  bakeRoomEnvironment();

  // Reusable procedural tactile surface maps (baked once!)
  const paperMaps = buildPaperGrainTextures();
  GL.paperBumpTex = paperMaps.bump;
  GL.paperRoughTex = paperMaps.rough;
  GL.labelBumpTex = buildLabelStamperBump();
  GL.shadowTex = buildTonearmShadowTex();

  const p0 = LIGHTING_PRESETS[GL.lightPresetIdx] || LIGHTING_PRESETS[0];
  const amb  = new THREE.AmbientLight(p0.ambCol, p0.ambInt); scene.add(amb);
  const key  = new THREE.DirectionalLight(p0.keyCol, p0.keyInt); key.position.set(...p0.keyPos); scene.add(key);
  const rim  = new THREE.DirectionalLight(p0.rimCol, p0.rimInt); rim.position.set(...p0.rimPos); scene.add(rim);
  const fill = new THREE.DirectionalLight(p0.fillCol, p0.fillInt); fill.position.set(...p0.fillPos); scene.add(fill);
  GL.lights = { amb, key, rim, fill };
  GL.curLight = {
    envIntensity: p0.envIntensity, backlight: p0.backlight,
    vDir1: new THREE.Vector3(...p0.vDir1), vDir2: new THREE.Vector3(...p0.vDir2), vDir3: new THREE.Vector3(...p0.vDir3),
    vCol1: new THREE.Color(...p0.vCol1),   vCol2: new THREE.Color(...p0.vCol2),   vCol3: new THREE.Color(...p0.vCol3),
  };

  buildSleevesPool();
  buildVinylRecord();
  buildCompareRig();
  buildInnerInsert();
  buildTurntableDeck();

  resizeGL();
  // Observe layout slots via ResizeObserver so tickGL() NEVER triggers per-frame DOM reflows!
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => { measureCachedRects(); requestRender(350); });
    [$('shelfStage'), $('dtPreviewSlot'), $('plDeckSlot')].forEach(el => { if (el) ro.observe(el); });
  }
  window.addEventListener('resize', resizeGL);
  window.addEventListener('orientationchange', () => { setTimeout(resizeGL, 120); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeGL);
  GL.ready = true;
  GL.lastT = performance.now();
  requestRender(1000);
}

function buildSleevesPool() {
  GL.sleeveGroup = new THREE.Group();
  GL.scene.add(GL.sleeveGroup);

  const boxGeo = new THREE.BoxGeometry(SLEEVE_SIZE, SLEEVE_SIZE, SLEEVE_DEPTH);
  const frontReflGeo = new THREE.PlaneGeometry(SLEEVE_SIZE, SLEEVE_SIZE * 0.50);
  const spineReflGeo = new THREE.PlaneGeometry(SLEEVE_DEPTH, SLEEVE_SIZE * 0.50);
  // Archival clear polyethylene outer sleeve geometry (wraps tightly around cardboard jacket)
  const polyGeo = new THREE.BoxGeometry(SLEEVE_SIZE * 1.012, SLEEVE_SIZE * 1.012, SLEEVE_DEPTH * 1.38);

  for (let i = 0; i < MAX_COVER_SLOTS; i++) {
    const group = new THREE.Group();
    const openMat  = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.78, metalness: 0.04, transparent: false });
    const spineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.76, metalness: 0.03,
      bumpMap: GL.paperBumpTex, bumpScale: 0.008, roughnessMap: GL.paperRoughTex, transparent: false
    });
    const edgeMat  = new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 0.68, metalness: 0.04, transparent: false });
    const frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.74, metalness: 0.03,
      bumpMap: GL.paperBumpTex, bumpScale: 0.008, roughnessMap: GL.paperRoughTex, transparent: false
    });
    const backMat  = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.80, metalness: 0.03,
      bumpMap: GL.paperBumpTex, bumpScale: 0.008, roughnessMap: GL.paperRoughTex, transparent: false
    });

    const mesh = new THREE.Mesh(boxGeo, [openMat, spineMat, edgeMat, edgeMat, frontMat, backMat]);
    group.add(mesh);

    // View-dependent Fresnel Clear Poly Outer Sleeve (invisible head-on, crisp sheen at angles & edges!)
    const polyMat = new THREE.ShaderMaterial({
      vertexShader: POLY_VERT, fragmentShader: POLY_FRAG,
      uniforms: { uOpacity: { value: 1.0 }, uTint: { value: new THREE.Color(0xf6f8ff) } },
      transparent: true, depthWrite: false, side: THREE.FrontSide
    });
    const polyMesh = new THREE.Mesh(polyGeo, polyMat);
    group.add(polyMesh);

    const reflFrontMat = new THREE.ShaderMaterial({
      vertexShader: REFL_VERT, fragmentShader: REFL_FRAG,
      uniforms: { uMap: { value: GL.dummyTex }, uOpacity: { value: 0.38 }, uTint: { value: 1.0 } },
      transparent: true, depthWrite: false, side: THREE.FrontSide
    });
    const reflFront = new THREE.Mesh(frontReflGeo, reflFrontMat);
    reflFront.position.set(0, -SLEEVE_SIZE * 0.5 - SLEEVE_SIZE * 0.25 - 0.04, SLEEVE_DEPTH * 0.5);
    group.add(reflFront);

    const reflSpineMat = new THREE.ShaderMaterial({
      vertexShader: REFL_VERT, fragmentShader: REFL_FRAG,
      uniforms: { uMap: { value: GL.dummyTex }, uOpacity: { value: 0.44 }, uTint: { value: 1.0 } },
      transparent: true, depthWrite: false, side: THREE.FrontSide
    });
    const reflSpine = new THREE.Mesh(spineReflGeo, reflSpineMat);
    reflSpine.position.set(-SLEEVE_SIZE * 0.5, -SLEEVE_SIZE * 0.5 - SLEEVE_SIZE * 0.25 - 0.04, 0);
    reflSpine.rotation.y = -Math.PI / 2;
    group.add(reflSpine);

    group.visible = false;
    GL.sleeveGroup.add(group);
    GL.sleeves.push({
      group, mesh, polyMesh, polyMat,
      reflFront, reflFrontMat, reflSpine, reflSpineMat,
      frontMat, backMat, spineMat, openMat, edgeMat,
      boundKey: null
    });
  }
}

function setSleeveOpacity(slot, op) {
  const trans = op < 0.99;
  [slot.frontMat, slot.backMat, slot.spineMat, slot.openMat, slot.edgeMat].forEach(m => {
    if (m.transparent !== trans) { m.transparent = trans; m.needsUpdate = true; }
    m.opacity = op;
  });
}

function buildVinylRecord() {
  const group = new THREE.Group();
  GL.vinylGroup = group;

  const vinylShaderMat = new THREE.ShaderMaterial({
    vertexShader: VINYL_VERT, fragmentShader: VINYL_FRAG,
    uniforms: {
      uArtMap:       { value: GL.dummyTex },
      uRadius:       { value: VINYL_RAD },
      uTrackSeed:    { value: 1.0 },
      uTranslucency: { value: 0.0 },
      uPictureDisc:  { value: 0.0 },
      uWaterFilled:  { value: 0.0 },
      uGlitter:      { value: 0.0 },
      uRealScan:     { value: 0.0 },
      uTime:         { value: 0.0 },
      uWaterTilt:    { value: 0.0 },
      uSpinAngle:    { value: 0.0 },
      uBaseColor:    { value: new THREE.Color(0x111114) },
      uSleeveShadow: { value: 0.0 },
      uSleeveEdgeX:  { value: 0.0 },
      uOpacity:      { value: 1.0 },
      uLightDir1:    { value: new THREE.Vector3(-0.45, 0.72, 0.85) },
      uLightDir2:    { value: new THREE.Vector3(0.75, -0.35, 0.62) },
      uLightDir3:    { value: new THREE.Vector3(0.15, 0.35, 0.95) },
      uLightCol1:    { value: new THREE.Color(1.0, 0.99, 0.97) },
      uLightCol2:    { value: new THREE.Color(1.0, 0.87, 0.72) },
      uLightCol3:    { value: new THREE.Color(0.84, 0.91, 1.0) },
      uBacklight:    { value: 0.0 },
      uWaterLobes:   { value: makeWaterUniformArrays().lobes },
      uAirPockets:   { value: makeWaterUniformArrays().pockets },
    },
    transparent: true, side: THREE.FrontSide,
  });
  GL.vinylShaderMat = vinylShaderMat;
  updateWaterUniforms(vinylShaderMat, 0);

  const discGeo = new THREE.CircleGeometry(VINYL_RAD, 128);
  // Side A face (+Z)
  const topFace = new THREE.Mesh(discGeo, vinylShaderMat);
  topFace.position.z = VINYL_THICK / 2 + 0.001;
  GL.topFace = topFace;
  group.add(topFace);

  // Side B face (-Z, rotated 180° around Y so full 360° inspection shows authentic double-sided vinyl!)
  const bottomFace = new THREE.Mesh(discGeo, vinylShaderMat);
  bottomFace.position.z = -VINYL_THICK / 2 - 0.001;
  bottomFace.rotation.y = Math.PI;
  GL.bottomFace = bottomFace;
  group.add(bottomFace);

  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.22, metalness: 0.14, transparent: true, opacity: 1.0 });
  GL.vinylEdgeMat = edgeMat;
  // Open-ended cylinder renders ONLY the crisp outer 3D disc edge (never depth-culls top/bottom faces or center labels!)
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(VINYL_RAD, VINYL_RAD, VINYL_THICK, 96, 1, true),
    edgeMat
  );
  body.rotation.x = Math.PI / 2;
  GL.vinylBody = body;
  group.add(body);

  const lblGeo = new THREE.CircleGeometry(VINYL_RAD * 0.3333, 96);
  // True 100mm LP center paper label — Side A (+Z) with debossed 32mm & 68mm stamper relief!
  const labelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.76, metalness: 0.02,
    bumpMap: GL.labelBumpTex, bumpScale: 0.012,
    transparent: true, opacity: 1.0
  });
  GL.labelMat = labelMat;
  const labelMesh = new THREE.Mesh(lblGeo, labelMat);
  labelMesh.position.z = VINYL_THICK / 2 + 0.0035;
  GL.labelMesh = labelMesh;
  group.add(labelMesh);

  // True 100mm LP center paper label — Side B (-Z) with debossed 32mm & 68mm stamper relief!
  const labelMatB = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.76, metalness: 0.02,
    bumpMap: GL.labelBumpTex, bumpScale: 0.012,
    transparent: true, opacity: 1.0
  });
  GL.labelMatB = labelMatB;
  const labelMeshB = new THREE.Mesh(lblGeo, labelMatB);
  labelMeshB.position.z = -VINYL_THICK / 2 - 0.0035;
  labelMeshB.rotation.y = Math.PI;
  GL.labelMeshB = labelMeshB;
  group.add(labelMeshB);

  // True 7.24mm center spindle hole on both Side A & Side B
  const ringGeo = new THREE.RingGeometry(VINYL_RAD * 0.0241, VINYL_RAD * 0.032, 32);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x222228, roughness: 0.35, metalness: 0.4 });
  const holeGeo = new THREE.CircleGeometry(VINYL_RAD * 0.0241, 32);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x050507 });

  const holeRing = new THREE.Mesh(ringGeo, ringMat);
  holeRing.position.z = VINYL_THICK / 2 + 0.0045;
  GL.holeRing = holeRing; group.add(holeRing);
  const hole = new THREE.Mesh(holeGeo, holeMat);
  hole.position.z = VINYL_THICK / 2 + 0.005;
  GL.hole = hole; group.add(hole);

  const holeRingB = new THREE.Mesh(ringGeo, ringMat);
  holeRingB.position.z = -VINYL_THICK / 2 - 0.0045;
  holeRingB.rotation.y = Math.PI;
  GL.holeRingB = holeRingB; group.add(holeRingB);
  const holeB = new THREE.Mesh(holeGeo, holeMat);
  holeB.position.z = -VINYL_THICK / 2 - 0.005;
  holeB.rotation.y = Math.PI;
  GL.holeB = holeB; group.add(holeB);

  group.visible = false;
  GL.scene.add(group);
}

/* Second double-sided 3D Vinyl rig for Side-by-Side 3D Pressing Compare (shares lighting & orbit!) */
function buildCompareRig() {
  const group = new THREE.Group();
  GL.compareVinylGroup = group;

  const shaderMat = new THREE.ShaderMaterial({
    vertexShader: VINYL_VERT, fragmentShader: VINYL_FRAG,
    uniforms: {
      uArtMap:       { value: GL.dummyTex },
      uRadius:       { value: VINYL_RAD },
      uTrackSeed:    { value: 2.3 },
      uTranslucency: { value: 0.0 },
      uPictureDisc:  { value: 0.0 },
      uWaterFilled:  { value: 0.0 },
      uGlitter:      { value: 0.0 },
      uRealScan:     { value: 0.0 },
      uTime:         { value: 0.0 },
      uWaterTilt:    { value: 0.0 },
      uSpinAngle:    { value: 0.0 },
      uBaseColor:    { value: new THREE.Color(0x111114) },
      uSleeveShadow: { value: 0.0 },
      uSleeveEdgeX:  { value: 0.0 },
      uOpacity:      { value: 0.0 },
      uLightDir1:    { value: new THREE.Vector3(-0.45, 0.72, 0.85) },
      uLightDir2:    { value: new THREE.Vector3(0.75, -0.35, 0.62) },
      uLightDir3:    { value: new THREE.Vector3(0.15, 0.35, 0.95) },
      uLightCol1:    { value: new THREE.Color(1.0, 0.99, 0.97) },
      uLightCol2:    { value: new THREE.Color(1.0, 0.87, 0.72) },
      uLightCol3:    { value: new THREE.Color(0.84, 0.91, 1.0) },
      uBacklight:    { value: 0.0 },
      uWaterLobes:   { value: makeWaterUniformArrays().lobes },
      uAirPockets:   { value: makeWaterUniformArrays().pockets },
    },
    transparent: true, side: THREE.FrontSide,
  });
  GL.compareVinylShaderMat = shaderMat;
  updateWaterUniforms(shaderMat, 0);

  const discGeo = new THREE.CircleGeometry(VINYL_RAD, 112);
  const topFace = new THREE.Mesh(discGeo, shaderMat);
  topFace.position.z = VINYL_THICK / 2 + 0.001;
  GL.compareTopFace = topFace; group.add(topFace);

  const bottomFace = new THREE.Mesh(discGeo, shaderMat);
  bottomFace.position.z = -VINYL_THICK / 2 - 0.001;
  bottomFace.rotation.y = Math.PI;
  GL.compareBottomFace = bottomFace; group.add(bottomFace);

  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.22, metalness: 0.14, transparent: true, opacity: 0.0 });
  GL.compareVinylEdgeMat = edgeMat;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(VINYL_RAD, VINYL_RAD, VINYL_THICK, 80, 1, true), edgeMat);
  body.rotation.x = Math.PI / 2;
  GL.compareVinylBody = body; group.add(body);

  const lblGeo = new THREE.CircleGeometry(VINYL_RAD * 0.3333, 80);
  const labelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.76, metalness: 0.02,
    bumpMap: GL.labelBumpTex, bumpScale: 0.012, transparent: true, opacity: 0.0
  });
  GL.compareLabelMat = labelMat;
  const labelMesh = new THREE.Mesh(lblGeo, labelMat);
  labelMesh.position.z = VINYL_THICK / 2 + 0.0035;
  GL.compareLabelMesh = labelMesh; group.add(labelMesh);

  const labelMatB = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.76, metalness: 0.02,
    bumpMap: GL.labelBumpTex, bumpScale: 0.012, transparent: true, opacity: 0.0
  });
  GL.compareLabelMatB = labelMatB;
  const labelMeshB = new THREE.Mesh(lblGeo, labelMatB);
  labelMeshB.position.z = -VINYL_THICK / 2 - 0.0035;
  labelMeshB.rotation.y = Math.PI;
  GL.compareLabelMeshB = labelMeshB; group.add(labelMeshB);

  const ringGeo = new THREE.RingGeometry(VINYL_RAD * 0.0241, VINYL_RAD * 0.032, 24);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x222228, roughness: 0.35, metalness: 0.4 });
  const holeGeo = new THREE.CircleGeometry(VINYL_RAD * 0.0241, 24);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x050507 });
  const hr = new THREE.Mesh(ringGeo, ringMat); hr.position.z = VINYL_THICK / 2 + 0.0045; GL.compareHoleRing = hr; group.add(hr);
  const hl = new THREE.Mesh(holeGeo, holeMat); hl.position.z = VINYL_THICK / 2 + 0.005;  GL.compareHole = hl; group.add(hl);
  const hrB = new THREE.Mesh(ringGeo, ringMat); hrB.position.z = -VINYL_THICK / 2 - 0.0045; hrB.rotation.y = Math.PI; GL.compareHoleRingB = hrB; group.add(hrB);
  const hlB = new THREE.Mesh(holeGeo, holeMat); hlB.position.z = -VINYL_THICK / 2 - 0.005;  hlB.rotation.y = Math.PI; GL.compareHoleB = hlB; group.add(hlB);

  group.visible = false;
  GL.scene.add(group);
}

function buildInnerInsert() {
  const group = new THREE.Group();
  GL.insertGroup = group;

  const makePaperMat = () => new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.84, metalness: 0.01,
    bumpMap: GL.paperBumpTex, bumpScale: 0.008, roughnessMap: GL.paperRoughTex,
    transparent: true, opacity: 1.0
  });
  const frontMat = makePaperMat();
  const backMat  = makePaperMat();
  const edgeMat  = new THREE.MeshStandardMaterial({ color: 0xdad3c4, roughness: 0.82, metalness: 0.02, transparent: true, opacity: 1.0 });
  GL.insertFrontMat = frontMat;
  GL.insertBackMat  = backMat;
  GL.insertEdgeMat  = edgeMat;

  // 1) Standard single-sheet insert / inner sleeve / booklet (scales cleanly to true aspect 0.62..1.44)
  const S = SLEEVE_SIZE * 0.955;
  const geo = new THREE.BoxGeometry(S, S, 0.012);
  const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat]);
  GL.insertMesh = mesh;
  group.add(mesh);

  // 2) True 2-Panel Hinged 3D Gatefold (pivoted around central spine axis x = 0!)
  const gfGroup = new THREE.Group();
  const panelW = S * 0.5;
  const panelGeo = new THREE.BoxGeometry(panelW, S, 0.016);
  const lfMat = makePaperMat(), lbMat = makePaperMat();
  const rfMat = makePaperMat(), rbMat = makePaperMat();
  GL.gfLeftFrontMat = lfMat; GL.gfLeftBackMat = lbMat;
  GL.gfRightFrontMat = rfMat; GL.gfRightBackMat = rbMat;

  const leftPivot = new THREE.Group();
  const leftPanel = new THREE.Mesh(panelGeo, [edgeMat, edgeMat, edgeMat, edgeMat, lfMat, lbMat]);
  leftPanel.position.x = -panelW * 0.5;
  leftPivot.add(leftPanel);

  const rightPivot = new THREE.Group();
  const rightPanel = new THREE.Mesh(panelGeo, [edgeMat, edgeMat, edgeMat, edgeMat, rfMat, rbMat]);
  rightPanel.position.x = panelW * 0.5;
  rightPivot.add(rightPanel);

  gfGroup.add(leftPivot);
  gfGroup.add(rightPivot);
  gfGroup.visible = false;
  GL.gatefoldGroup = gfGroup;
  GL.gfLeftPivot = leftPivot;
  GL.gfRightPivot = rightPivot;
  group.add(gfGroup);

  group.visible = false;
  GL.scene.add(group);
}

function buildTurntableDeck() {
  const deck = new THREE.Group();
  GL.deckGroup = deck;

  const platterMat = new THREE.MeshStandardMaterial({ color: 0x16161b, roughness: 0.30, metalness: 0.78, transparent: true, opacity: 0 });
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(VINYL_RAD * 1.045, VINYL_RAD * 1.07, 0.14, 128), platterMat);
  platter.rotation.x = Math.PI / 2; platter.position.z = -0.095; deck.add(platter);

  const ringMat = new THREE.MeshStandardMaterial({ color: 0x8a8680, roughness: 0.22, metalness: 0.90, transparent: true, opacity: 0 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(VINYL_RAD * 1.045, 0.014, 16, 128), ringMat);
  ring.position.z = -0.02; deck.add(ring);

  const spindleMat = new THREE.MeshStandardMaterial({ color: 0xd4d0c8, roughness: 0.18, metalness: 0.92, transparent: true, opacity: 0 });
  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.040, 0.20, 24), spindleMat);
  spindle.rotation.x = Math.PI / 2; spindle.position.z = 0.075; deck.add(spindle);

  const wandLen = VINYL_RAD * 1.32;

  // Soft radial contact shadow plane lying right on the platter/vinyl surface beneath the tonearm & headshell!
  const shadowPivot = new THREE.Group();
  shadowPivot.position.set(VINYL_RAD * 1.14 + 0.045, VINYL_RAD * 0.88 - 0.055, 0.026);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: GL.shadowTex, transparent: true, opacity: 0.0, depthWrite: false
  });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.68, wandLen * 1.24), shadowMat);
  shadowMesh.position.set(0.04, -wandLen * 0.58, 0);
  shadowPivot.add(shadowMesh);
  deck.add(shadowPivot);
  GL.tonearmShadowPivot = shadowPivot;
  GL.tonearmShadowMat = shadowMat;

  const armPivot = new THREE.Group();
  armPivot.position.set(VINYL_RAD * 1.14, VINYL_RAD * 0.88, 0.13);
  GL.tonearmPivot = armPivot;

  const metalDark = new THREE.MeshStandardMaterial({ color: 0x26262d, roughness: 0.30, metalness: 0.84, transparent: true, opacity: 0 });
  const metalSilver = new THREE.MeshStandardMaterial({ color: 0xc8c4bc, roughness: 0.20, metalness: 0.92, transparent: true, opacity: 0 });
  const brassAccent = new THREE.MeshStandardMaterial({ color: 0xd8a45e, roughness: 0.26, metalness: 0.88, transparent: true, opacity: 0 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.27, 0.16, 32), metalDark); base.rotation.x = Math.PI / 2; armPivot.add(base);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.20, 32), metalSilver); cap.rotation.x = Math.PI / 2; armPivot.add(cap);

  // Sub-group for realistic vertical Z-axis cueing (lifts counterweight, wand & headshell smoothly off the vinyl!)
  const armGroup = new THREE.Group();
  const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.26, 24), metalDark); weight.position.set(0, 0.32, 0.04); armGroup.add(weight);

  const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, wandLen, 16), metalSilver);
  wand.position.set(0, -wandLen / 2, 0.04); armGroup.add(wand);

  const headshell = new THREE.Group();
  headshell.position.set(0, -wandLen, 0.04);
  headshell.rotation.z = 0.28;
  const shellBox = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.32, 0.065), metalDark); shellBox.position.set(0, -0.14, -0.02); headshell.add(shellBox);
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.17, 0.065), brassAccent); cart.position.set(0, -0.22, -0.05); headshell.add(cart);
  armGroup.add(headshell);

  armPivot.add(armGroup);
  GL.tonearmArmGroup = armGroup;

  deck.add(armPivot);
  deck.visible = false;
  GL.scene.add(deck);
  GL.deckMaterials = [platterMat, ringMat, spindleMat, metalDark, metalSilver, brassAccent];
}

function resizeGL() {
  if (!GL.renderer) return;
  const W = window.innerWidth || document.documentElement.clientWidth || 390;
  const H = window.innerHeight || document.documentElement.clientHeight || 844;
  GL.width = W; GL.height = H;
  GL.baseDpr = getBaseDpr();
  if (!GL.isDraggingShelf && !state.compareActive) {
    GL.currentDpr = GL.baseDpr;
    GL.renderer.setPixelRatio(GL.baseDpr);
  }
  GL.renderer.setSize(W, H, false);
  const aspect = W / Math.max(1, H);
  GL.camera.fov = aspect < 0.55 ? 38 : 34;
  GL.camera.aspect = aspect;
  GL.camera.updateProjectionMatrix();
  measureCachedRects();
  requestRender(400);
}

function worldForRect(rect, targetZ = 0, out = null) {
  const W = GL.width || window.innerWidth || 390;
  const H = GL.height || window.innerHeight || 844;
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const ndcX = (cx / W) * 2 - 1, ndcY = -((cy / H) * 2 - 1);
  const dist = GL.camera.position.z - targetZ;
  const vFov = GL.camera.fov * Math.PI / 180;
  const worldH = 2 * Math.tan(vFov / 2) * dist;
  const worldW = worldH * (W / H);
  const res = out || {};
  res.x = ndcX * (worldW / 2);
  res.y = ndcY * (worldH / 2) + GL.camera.position.y;
  res.w = (rect.width / W) * worldW;
  res.h = (rect.height / H) * worldH;
  res.worldW = worldW;
  res.worldH = worldH;
  return res;
}

function evictSleeveCacheIfNeeded() {
  if (GL.sleeveTexCache.size < 18) return;
  const inUse = new Set(GL.sleeves.map(s => s.boundKey).filter(Boolean));
  for (const [k, old] of GL.sleeveTexCache.entries()) {
    if (GL.sleeveTexCache.size < 16) break;
    if (inUse.has(k)) continue;
    if (old) {
      if (old.front) old.front.dispose();
      if (old.back)  old.back.dispose();
      if (old.spine) old.spine.dispose();
      if (old.open)  old.open.dispose();
    }
    GL.sleeveTexCache.delete(k);
  }
}

function ensureSleeveTextures(slot, track, index, highRes = false) {
  const rset = getEffectiveRealSet(track);
  const frontUrl = rset.frontUrl || track.artwork || '';
  const backUrl  = rset.backUrl  || '';
  const spineUrl = rset.spineUrl || '';
  const tlLen = Array.isArray(track.tracklist) ? track.tracklist.length : 0;
  const key = `${track.uid}|${frontUrl}|${track.mbCatno || ''}|${spineUrl}|${backUrl}|${tlLen}|${highRes ? 'hi' : 'lo'}`;
  if (slot.boundKey === key) return;
  slot.boundKey = key;

  const cached = GL.sleeveTexCache.get(key);
  if (cached) {
    GL.sleeveTexCache.delete(key);
    GL.sleeveTexCache.set(key, cached);
    applySleeveTexToSlot(slot, cached);
    return;
  }

  const pal = getTrackPalette(track);
  const spec = resolveVinylSpec(track);
  const immediateCover = frontUrl ? (loadedImageCache.get(frontUrl.replace(/^http:\/\//i, 'https://')) || null) : null;
  const immediateBack  = backUrl  ? (loadedImageCache.get(backUrl.replace(/^http:\/\//i, 'https://'))  || null) : null;
  const immediateSpine = spineUrl ? (loadedImageCache.get(spineUrl.replace(/^http:\/\//i, 'https://')) || null) : null;

  const pack = {
    front: buildSleeveFrontTexture(track, pal, immediateCover, highRes),
    back:  buildSleeveBackTexture(track, pal, spec, immediateCover, immediateBack, highRes),
    spine: buildSleeveSpineTexture(track, pal, spec, immediateSpine),
    open:  buildSleeveOpenEdgeTexture(pal),
    pal
  };
  evictSleeveCacheIfNeeded();
  GL.sleeveTexCache.set(key, pack);
  applySleeveTexToSlot(slot, pack);

  const isFail = u => !u || failedImageUrls.has(u.replace(/^http:\/\//i, 'https://'));
  const needCover = !immediateCover && !isFail(frontUrl);
  const needBack  = !immediateBack  && !isFail(backUrl);
  const needSpine = !immediateSpine && !isFail(spineUrl);
  if (needCover || needBack || needSpine) {
    Promise.all([
      needCover ? loadCorsImage(frontUrl) : Promise.resolve(immediateCover),
      needBack  ? loadCorsImage(backUrl)  : Promise.resolve(immediateBack),
      needSpine ? loadCorsImage(spineUrl) : Promise.resolve(immediateSpine),
    ]).then(([cImg, bImg, sImg]) => {
      const loadedNew = (needCover && cImg) || (needBack && bImg) || (needSpine && sImg);
      if (!loadedNew) {
        if (needCover && isYtFallbackArt(track.artwork)) upgradeMeta(track, true);
        return;
      }
      const extracted = cImg ? extractPaletteFromImage(cImg, hashStr(track.uid)) : pal;
      if (cImg && track.artwork) paletteCache.set(track.artwork, extracted);
      const freshSpec = resolveVinylSpec(track);
      const upgraded = {
        front: buildSleeveFrontTexture(track, extracted, cImg, highRes),
        back:  buildSleeveBackTexture(track, extracted, freshSpec, cImg, bImg, highRes),
        spine: buildSleeveSpineTexture(track, extracted, freshSpec, sImg),
        open:  buildSleeveOpenEdgeTexture(extracted),
        pal: extracted
      };
      const prev = GL.sleeveTexCache.get(key);
      if (prev && prev !== upgraded) {
        if (prev.front) prev.front.dispose();
        if (prev.back)  prev.back.dispose();
        if (prev.spine) prev.spine.dispose();
        if (prev.open)  prev.open.dispose();
      }
      GL.sleeveTexCache.set(key, upgraded);
      if (slot.boundKey === key) applySleeveTexToSlot(slot, upgraded);

      requestRender(350);
      const active = activeTrackForVisual();
      if (active && active.uid === track.uid) {
        scheduleVinylTextureUpdate(active, true, 80);
        scheduleInsertTextureUpdate(active, true, 80);
        if (_glCbs.updateShelfMeta) _glCbs.updateShelfMeta();
        if (state.view === 'detail' && _glCbs.paintDetailPressingUI) _glCbs.paintDetailPressingUI();
      }
    });
  }
}

function applySleeveTexToSlot(slot, pack) {
  slot.frontMat.map = pack.front; slot.frontMat.needsUpdate = true;
  slot.backMat.map  = pack.back;  slot.backMat.needsUpdate = true;
  slot.spineMat.map = pack.spine; slot.spineMat.needsUpdate = true;
  slot.openMat.map  = pack.open;  slot.openMat.needsUpdate = true;
  slot.edgeMat.color.set(pack.pal.spine || '#18181c');
  slot.reflFrontMat.uniforms.uMap.value = pack.front;
  slot.reflSpineMat.uniforms.uMap.value = pack.spine;
}

function disposeInsertPack(pack) {
  if (!pack) return;
  if (pack.front) {
    if (pack.front.userData && pack.front.userData.halves) {
      pack.front.userData.halves.left.dispose();
      pack.front.userData.halves.right.dispose();
    }
    pack.front.dispose();
  }
  if (pack.back) {
    if (pack.back.userData && pack.back.userData.halves) {
      pack.back.userData.halves.left.dispose();
      pack.back.userData.halves.right.dispose();
    }
    pack.back.dispose();
  }
}

/* Decoupled Wax Art Cache: keeps marble/glitter/splatter wax separate from 1024px label upgrades! */
function getCachedWaxArt(track, spec, coverImg, fullDiscImg, discUrl = '') {
  const coverSig = spec.style === 'picturedisc' ? (coverImg ? (track.artwork || 'c1') : 'c0') : '';
  const scanSig  = (spec.useRealScan && fullDiscImg) ? (discUrl || 's1') : '';
  const wKey = `${track.uid}|${spec.modeId}|${spec.style}|${spec.primary}|${spec.secondary}|${spec.accent}|${coverSig}|${scanSig}`;
  if (GL.waxArtCache.has(wKey)) {
    const tex = GL.waxArtCache.get(wKey);
    GL.waxArtCache.delete(wKey);
    GL.waxArtCache.set(wKey, tex);
    return tex;
  }
  const tex = buildVinylArtTexture(track, spec, coverImg, fullDiscImg);
  if (GL.waxArtCache.size >= 14) {
    const activeArtA = GL.vinylShaderMat ? GL.vinylShaderMat.uniforms.uArtMap.value : null;
    const activeArtB = GL.compareVinylShaderMat ? GL.compareVinylShaderMat.uniforms.uArtMap.value : null;
    for (const [k, oldTex] of GL.waxArtCache.entries()) {
      if (GL.waxArtCache.size < 12) break;
      if (oldTex === activeArtA || oldTex === activeArtB) continue;
      oldTex.dispose();
      GL.waxArtCache.delete(k);
    }
  }
  GL.waxArtCache.set(wKey, tex);
  return tex;
}

/* Coalesce cascading async metadata/image texture rebuilds (80ms debounce)
   and DEFER uploads while actively orbiting/dragging so 3D rotation never hitches! */
function scheduleVinylTextureUpdate(track, forceRebuild = false, delayMs = 80) {
  if (!track) return;
  if (GL.isOrbiting || GL.isDraggingShelf) {
    GL.pendingVinylRebuild = {
      uid: track.uid,
      forceRebuild: forceRebuild || Boolean(GL.pendingVinylRebuild && GL.pendingVinylRebuild.forceRebuild),
    };
    return;
  }
  clearTimeout(GL.vinylRebuildTimer);
  GL.vinylRebuildTimer = setTimeout(() => {
    if (GL.isOrbiting || GL.isDraggingShelf) {
      GL.pendingVinylRebuild = { uid: track.uid, forceRebuild };
      return;
    }
    const cur = activeTrackForVisual();
    if (cur && cur.uid === track.uid) applyVinylTextures(cur, forceRebuild);
  }, delayMs);
}
function scheduleInsertTextureUpdate(track, forceRebuild = false, delayMs = 80) {
  if (!track) return;
  if (GL.isOrbiting || GL.isDraggingShelf) {
    GL.pendingInsertRebuild = {
      uid: track.uid,
      forceRebuild: forceRebuild || Boolean(GL.pendingInsertRebuild && GL.pendingInsertRebuild.forceRebuild),
    };
    return;
  }
  clearTimeout(GL.insertRebuildTimer);
  GL.insertRebuildTimer = setTimeout(() => {
    if (GL.isOrbiting || GL.isDraggingShelf) {
      GL.pendingInsertRebuild = { uid: track.uid, forceRebuild };
      return;
    }
    const cur = activeTrackForVisual();
    if (cur && cur.uid === track.uid) applyInsertTextures(cur, forceRebuild);
  }, delayMs);
}
function requestDetailHiResUpgrade(delayMs = 180) {
  clearTimeout(GL.detailHiResTimer);
  GL.pendingHiResUpgrade = false;
  GL.detailHiResTimer = setTimeout(() => {
    if (state.view !== 'detail') return;
    if (GL.isOrbiting || GL.isDraggingShelf) {
      GL.pendingHiResUpgrade = true;
      return;
    }
    GL.detailHiResReady = true;
    const cur = activeTrackForVisual();
    if (cur) applyVinylTextures(cur, false);
    requestRender(400);
  }, delayMs);
}
function flushDeferredTextureUploads(delayMs = 120) {
  clearTimeout(GL.deferredFlushTimer);
  GL.deferredFlushTimer = setTimeout(() => {
    if (GL.isOrbiting || GL.isDraggingShelf) return;
    const cur = activeTrackForVisual();
    let didWork = false;
    if (GL.pendingHiResUpgrade && state.view === 'detail') {
      GL.pendingHiResUpgrade = false;
      GL.detailHiResReady = true;
      if (cur) applyVinylTextures(cur, false);
      didWork = true;
    }
    if (GL.pendingVinylRebuild) {
      const p = GL.pendingVinylRebuild;
      GL.pendingVinylRebuild = null;
      if (cur && cur.uid === p.uid) { applyVinylTextures(cur, p.forceRebuild); didWork = true; }
    }
    if (GL.pendingInsertRebuild) {
      const p = GL.pendingInsertRebuild;
      GL.pendingInsertRebuild = null;
      if (cur && cur.uid === p.uid) { applyInsertTextures(cur, p.forceRebuild); didWork = true; }
    }
    if (didWork) requestRender(450);
  }, delayMs);
}

function applyVinylTextures(track, forceRebuild = false) {
  if (!GL.ready || !track) return;
  const spec = resolveVinylSpec(track);
  const rset = getEffectiveRealSet(track);
  const tlLen = Array.isArray(track.tracklist) ? track.tracklist.length : 0;
  const highRes = state.view === 'detail' && GL.detailHiResReady;
  const medSig = Array.isArray(rset.mediumUrls) ? rset.mediumUrls.map(m => m.url).join(',') : '';
  const key = `${track.uid}|${track.artwork}|${rset.discUrl}|${rset.labelAUrl}|${rset.labelBUrl}|${medSig}|${spec.modeId}|${spec.style}|${spec.primary}|${tlLen}|${highRes ? 'hi' : 'lo'}`;
  if (!forceRebuild && GL.activeVinylKey === key) return;
  GL.activeVinylKey = key;

  const applyPack = (pack, isFullDiscScan) => {
    GL.vinylShaderMat.uniforms.uArtMap.value = pack.art;
    GL.vinylShaderMat.uniforms.uTrackSeed.value = (hashStr(track.uid || track.title) % 997) * 0.17;
    GL.vinylShaderMat.uniforms.uTranslucency.value = spec.translucency;
    GL.vinylShaderMat.uniforms.uPictureDisc.value = spec.style === 'picturedisc' ? 1.0 : 0.0;
    GL.vinylShaderMat.uniforms.uWaterFilled.value = spec.style === 'water' ? 1.0 : 0.0;
    GL.vinylShaderMat.uniforms.uGlitter.value = spec.style === 'glitter' ? 1.0 : 0.0;
    GL.vinylShaderMat.uniforms.uRealScan.value = isFullDiscScan ? 1.0 : 0.0;
    GL.vinylShaderMat.uniforms.uBaseColor.value.set(spec.style === 'black' ? '#121216' : spec.primary);
    GL.vinylEdgeMat.color.set(spec.style === 'water' ? '#b8cdd4' : (spec.style === 'black' ? '#0d0d10' : shadeHex(spec.primary, -34)));
    const tm = spec.thickMul || 1.0;
    const halfT = (VINYL_THICK * tm) / 2;
    GL.vinylBody.scale.set(1, tm, 1);
    if (GL.topFace)    GL.topFace.position.z    =  halfT + 0.001;
    if (GL.bottomFace) GL.bottomFace.position.z = -halfT - 0.001;
    if (GL.labelMesh)  GL.labelMesh.position.z  =  halfT + 0.0035;
    if (GL.labelMeshB) GL.labelMeshB.position.z = -halfT - 0.0035;
    if (GL.holeRing)   GL.holeRing.position.z   =  halfT + 0.0045;
    if (GL.holeRingB)  GL.holeRingB.position.z  = -halfT - 0.0045;
    if (GL.hole)       GL.hole.position.z       =  halfT + 0.005;
    if (GL.holeB)      GL.holeB.position.z      = -halfT - 0.005;
    const hideLabelForFullDisc = isFullDiscScan && !pack.hasRealLabel;
    GL.labelMesh.visible  = !hideLabelForFullDisc;
    GL.labelMeshB.visible = !hideLabelForFullDisc;
    GL.labelMat.map = pack.label;
    GL.labelMat.needsUpdate = true;
    GL.labelMatB.map = pack.labelB;
    GL.labelMatB.needsUpdate = true;
    requestRender(350);
  };

  if (!forceRebuild && GL.vinylTexCache.has(key)) {
    const c = GL.vinylTexCache.get(key);
    GL.vinylTexCache.delete(key);
    GL.vinylTexCache.set(key, c);
    applyPack(c, c.isFullDiscScan);
    if (state.compareActive && state.view === 'detail') applyCompareTextures(track);
    return;
  }

  const getCached = u => u ? (loadedImageCache.get(u.replace(/^http:\/\//i, 'https://')) || null) : null;
  const coverImg  = getCached(track.artwork);
  let labelAImg   = getCached(rset.labelAUrl);
  let labelBImg   = getCached(rset.labelBUrl);
  let fullDiscImg = null;
  const rawDiscImg = getCached(rset.discUrl);

  // Inspect ALL Medium scans via classifyMediumScan() so full-disc photos go to discUrl and 100mm close-ups go to labelA/labelB!
  const medList = Array.isArray(rset.mediumUrls) ? rset.mediumUrls : [];
  const medUrlsToLoad = [];
  for (const m of medList.slice(0, 4)) {
    const img = getCached(m.url);
    if (!img) { medUrlsToLoad.push(m.url); continue; }
    const kind = classifyMediumScan(img);
    if (kind === 'disc') {
      if (!fullDiscImg && spec.useRealScan) fullDiscImg = img;
    } else {
      if (!labelAImg) labelAImg = img;
      else if (!labelBImg && img !== labelAImg) labelBImg = img;
    }
  }
  if (!fullDiscImg && rawDiscImg && spec.useRealScan) {
    if (classifyMediumScan(rawDiscImg) === 'disc') fullDiscImg = rawDiscImg;
    else if (!labelAImg) labelAImg = rawDiscImg;
  }
  const isFullDiscScan = Boolean(spec.useRealScan && fullDiscImg);
  const hasRealLabel = Boolean(labelAImg || labelBImg);

  const pack = {
    art: getCachedWaxArt(track, spec, coverImg, fullDiscImg, rset.discUrl),
    label: buildCenterLabelTexture(track, spec, coverImg, 'A', labelAImg, highRes),
    labelB: buildCenterLabelTexture(track, spec, coverImg, 'B', labelBImg || labelAImg, highRes),
    isFullDiscScan,
    hasRealLabel,
  };
  const prevSame = GL.vinylTexCache.get(key);
  if (prevSame) {
    if (prevSame.label) prevSame.label.dispose();
    if (prevSame.labelB) prevSame.labelB.dispose();
    GL.vinylTexCache.delete(key);
  }
  if (GL.vinylTexCache.size >= 10) {
    const oldest = GL.vinylTexCache.keys().next().value;
    const old = GL.vinylTexCache.get(oldest);
    if (old) { if (old.label) old.label.dispose(); if (old.labelB) old.labelB.dispose(); }
    GL.vinylTexCache.delete(oldest);
  }
  GL.vinylTexCache.set(key, pack);
  applyPack(pack, isFullDiscScan);
  if (state.compareActive && state.view === 'detail') applyCompareTextures(track);

  const isFail = u => !u || failedImageUrls.has(u.replace(/^http:\/\//i, 'https://'));
  const needCover  = !coverImg && !isFail(track.artwork);
  const needLabelA = !isFail(rset.labelAUrl) && !getCached(rset.labelAUrl);
  const needLabelB = !isFail(rset.labelBUrl) && !getCached(rset.labelBUrl);
  const needDisc   = spec.useRealScan && !isFail(rset.discUrl) && !rawDiscImg;
  const extraMeds  = medUrlsToLoad.filter(u => !isFail(u) && u !== rset.labelAUrl && u !== rset.labelBUrl && u !== rset.discUrl);
  if (needCover || needLabelA || needLabelB || needDisc || extraMeds.length) {
    Promise.all([
      needCover  ? loadCorsImage(track.artwork)  : Promise.resolve(null),
      needLabelA ? loadCorsImage(rset.labelAUrl) : Promise.resolve(null),
      needLabelB ? loadCorsImage(rset.labelBUrl) : Promise.resolve(null),
      needDisc   ? loadCorsImage(rset.discUrl)   : Promise.resolve(null),
      ...extraMeds.map(u => loadCorsImage(u)),
    ]).then(results => {
      if (!results.some(Boolean)) return;
      const cImg = results[0];
      if (cImg && track.artwork) paletteCache.set(track.artwork, extractPaletteFromImage(cImg, hashStr(track.uid)));
      requestRender(350);
      const cur = activeTrackForVisual();
      if (cur && cur.uid === track.uid) {
        scheduleVinylTextureUpdate(cur, true, 80);
        scheduleInsertTextureUpdate(cur, true, 80);
        if (_glCbs.updateShelfMeta) _glCbs.updateShelfMeta();
      }
    });
  }
}

/* Builds/applies textures for Pressing B in Side-by-Side 3D Compare mode */
function getCompareBOverride(track) {
  const candidates = [];
  const curSpec = resolveVinylSpec(track);
  if (track && Array.isArray(track.versions)) {
    for (const v of track.versions) {
      if (v.mbid && v.mbid !== curSpec.versionMbid) candidates.push(v);
    }
  }
  // Always guarantee contrasting alternate pressings even if MB returned only 1 edition
  const fallbackModes = curSpec.style === 'black'
    ? [{ customModeId: 'translucent' }, { customModeId: 'marble' }, { customModeId: 'splatter' }, { customModeId: 'water' }]
    : [{ customModeId: 'black' }, { customModeId: 'translucent' }, { customModeId: 'marble' }, { customModeId: 'water' }];
  candidates.push(...fallbackModes);
  const idx = ((state.compareBIdx || 0) % candidates.length + candidates.length) % candidates.length;
  return candidates[idx];
}

function applyCompareTextures(track, forceRebuild = false) {
  if (!GL.ready || !track || !GL.compareVinylShaderMat) return;
  const overrideB = getCompareBOverride(track);
  const specB = resolveVinylSpec(track, overrideB);
  const rsetB = getEffectiveRealSet(track, overrideB);
  const key = `${track.uid}|${specB.modeId}|${specB.style}|${specB.primary}|${rsetB.labelAUrl}|${rsetB.discUrl}`;
  if (!forceRebuild && GL.activeCompareKey === key) return;
  GL.activeCompareKey = key;

  const getCached = u => u ? (loadedImageCache.get(u.replace(/^http:\/\//i, 'https://')) || null) : null;
  const coverImg = getCached(track.artwork);
  const labelAImg = getCached(rsetB.labelAUrl);
  const labelBImg = getCached(rsetB.labelBUrl);
  const rawDiscImg = getCached(rsetB.discUrl);
  const fullDiscImg = (rawDiscImg && specB.useRealScan && classifyMediumScan(rawDiscImg) === 'disc') ? rawDiscImg : null;

  if (GL.compareTexPack) {
    if (GL.compareTexPack.label) GL.compareTexPack.label.dispose();
    if (GL.compareTexPack.labelB) GL.compareTexPack.labelB.dispose();
  }
  const pack = {
    art: getCachedWaxArt(track, specB, coverImg, fullDiscImg, rsetB.discUrl),
    label: buildCenterLabelTexture(track, specB, coverImg, 'A', labelAImg, true),
    labelB: buildCenterLabelTexture(track, specB, coverImg, 'B', labelBImg || labelAImg, true),
  };
  GL.compareTexPack = pack;

  GL.compareVinylShaderMat.uniforms.uArtMap.value = pack.art;
  GL.compareVinylShaderMat.uniforms.uTrackSeed.value = (hashStr((track.uid || '') + '#cmp') % 997) * 0.17;
  GL.compareVinylShaderMat.uniforms.uTranslucency.value = specB.translucency;
  GL.compareVinylShaderMat.uniforms.uPictureDisc.value = specB.style === 'picturedisc' ? 1.0 : 0.0;
  GL.compareVinylShaderMat.uniforms.uWaterFilled.value = specB.style === 'water' ? 1.0 : 0.0;
  GL.compareVinylShaderMat.uniforms.uGlitter.value = specB.style === 'glitter' ? 1.0 : 0.0;
  GL.compareVinylShaderMat.uniforms.uRealScan.value = fullDiscImg ? 1.0 : 0.0;
  GL.compareVinylShaderMat.uniforms.uBaseColor.value.set(specB.style === 'black' ? '#121216' : specB.primary);
  GL.compareVinylEdgeMat.color.set(specB.style === 'water' ? '#b8cdd4' : (specB.style === 'black' ? '#0d0d10' : shadeHex(specB.primary, -34)));

  const tm = specB.thickMul || 1.0;
  const halfT = (VINYL_THICK * tm) / 2;
  GL.compareVinylBody.scale.set(1, tm, 1);
  GL.compareTopFace.position.z = halfT + 0.001;
  GL.compareBottomFace.position.z = -halfT - 0.001;
  GL.compareLabelMesh.position.z = halfT + 0.0035;
  GL.compareLabelMeshB.position.z = -halfT - 0.0035;
  GL.compareHoleRing.position.z = halfT + 0.0045;
  GL.compareHoleRingB.position.z = -halfT - 0.0045;
  GL.compareHole.position.z = halfT + 0.005;
  GL.compareHoleB.position.z = -halfT - 0.005;

  GL.compareLabelMat.map = pack.label; GL.compareLabelMat.needsUpdate = true;
  GL.compareLabelMatB.map = pack.labelB; GL.compareLabelMatB.needsUpdate = true;
  requestRender(350);
  if (_glCbs.updateCompareHudUI) _glCbs.updateCompareHudUI();
}

function applyInsertTextures(track, forceRebuild = false) {
  if (!GL.ready || !track || !GL.insertFrontMat) return;
  const spec = resolveVinylSpec(track);
  const rset = getEffectiveRealSet(track);
  const inserts = Array.isArray(rset.inserts) ? rset.inserts : [];
  const idx = inserts.length ? clamp(state.insertIndex || 0, 0, inserts.length - 1) : 0;
  const curIns = inserts[idx] || { label: 'Inner Sleeve', frontUrl: rset.insertFrontUrl || '', backUrl: rset.insertBackUrl || '' };
  const tlLen = Array.isArray(track.tracklist) ? track.tracklist.length : 0;
  const notesLen = (track.albumNotes || '').length;
  const key = `${track.uid}|${idx}|${track.artwork}|${curIns.frontUrl}|${curIns.backUrl}|${track.artistImageUrl || ''}|${tlLen}|${notesLen}|${spec.label}`;
  if (!forceRebuild && GL.activeInsertKey === key) return;
  GL.activeInsertKey = key;

  const applyPack = pack => {
    GL.insertFrontMat.map = pack.front; GL.insertFrontMat.needsUpdate = true;
    GL.insertBackMat.map  = pack.back;  GL.insertBackMat.needsUpdate = true;
    GL.insertAspectFront  = (pack.front && pack.front.userData && pack.front.userData.aspect) || 1.0;
    GL.insertAspectBack   = (pack.back  && pack.back.userData  && pack.back.userData.aspect)  || 1.0;
    const isGf = Boolean((pack.front && pack.front.userData && pack.front.userData.isGatefold) || (pack.back && pack.back.userData && pack.back.userData.isGatefold));
    GL.insertIsGatefold = isGf;
    if (isGf && GL.gfLeftFrontMat && pack.front.userData.halves) {
      const fh = pack.front.userData.halves;
      const bh = (pack.back && pack.back.userData && pack.back.userData.halves) || fh;
      GL.gfLeftFrontMat.map  = fh.left;  GL.gfLeftFrontMat.needsUpdate = true;
      GL.gfRightFrontMat.map = fh.right; GL.gfRightFrontMat.needsUpdate = true;
      GL.gfLeftBackMat.map   = bh.left;  GL.gfLeftBackMat.needsUpdate = true;
      GL.gfRightBackMat.map  = bh.right; GL.gfRightBackMat.needsUpdate = true;
    }
    if (GL.insertMesh) GL.insertMesh.visible = !isGf;
    if (GL.gatefoldGroup) GL.gatefoldGroup.visible = isGf;
    requestRender(350);
  };

  if (!forceRebuild && GL.insertTexCache.has(key)) {
    const cached = GL.insertTexCache.get(key);
    GL.insertTexCache.delete(key);
    GL.insertTexCache.set(key, cached);
    applyPack(cached);
    return;
  }

  const pal = getTrackPalette(track);
  const getCached = u => u ? (loadedImageCache.get(u.replace(/^http:\/\//i, 'https://')) || null) : null;
  const coverImg  = getCached(track.artwork);
  const insFImg   = getCached(curIns.frontUrl);
  const insBImg   = getCached(curIns.backUrl);
  const artistImg = getCached(track.artistImageUrl);

  const pack = {
    front: buildInnerInsertTexture(track, pal, spec, coverImg, insFImg, artistImg, 'front', null),
    back:  buildInnerInsertTexture(track, pal, spec, coverImg, insBImg, artistImg, 'back', insFImg),
  };
  // Part A #3 Fix: properly dispose superseded entry with same key BEFORE overwriting!
  const prevSame = GL.insertTexCache.get(key);
  if (prevSame) {
    disposeInsertPack(prevSame);
    GL.insertTexCache.delete(key);
  }
  if (GL.insertTexCache.size >= 8) {
    const oldest = GL.insertTexCache.keys().next().value;
    disposeInsertPack(GL.insertTexCache.get(oldest));
    GL.insertTexCache.delete(oldest);
  }
  GL.insertTexCache.set(key, pack);
  applyPack(pack);

  const isFail = u => !u || failedImageUrls.has(u.replace(/^http:\/\//i, 'https://'));
  const needCover  = !coverImg  && !isFail(track.artwork);
  const needInsF   = !insFImg   && !isFail(curIns.frontUrl);
  const needInsB   = !insBImg   && !isFail(curIns.backUrl);
  const needArtist = !artistImg && !isFail(track.artistImageUrl);
  if (needCover || needInsF || needInsB || needArtist) {
    Promise.all([
      needCover  ? loadCorsImage(track.artwork)        : Promise.resolve(null),
      needInsF   ? loadCorsImage(curIns.frontUrl)      : Promise.resolve(null),
      needInsB   ? loadCorsImage(curIns.backUrl)       : Promise.resolve(null),
      needArtist ? loadCorsImage(track.artistImageUrl) : Promise.resolve(null),
    ]).then(results => {
      if (!results.some(Boolean)) return;
      const cur = activeTrackForVisual();
      if (cur && cur.uid === track.uid) scheduleInsertTextureUpdate(cur, true, 80);
    });
  }
}

function activeTrackForVisual() {
  if (state.view === 'player') return getCurrentTrack();
  const shelf = getActiveShelfTracks();
  return shelf[state.shelfIndex] || shelf[0] || null;
}

/* ==========================================================================
   7. UNIFIED 60–120FPS ANIMATION LOOP (Zero Reflows, Zero Per-Frame Allocations)
   ========================================================================== */
const _tmpCol = new THREE.Color();
const _tmpVec = new THREE.Vector3();
const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _liveDetailRect = { left: 0, top: 0, right: 0, bottom: 0, width: 320, height: 260 };
const _fsRect = { left: 16, top: 72, width: 320, height: 400 };
const _stageWorld = { x: 0, y: 0, w: 1, h: 1, worldW: 1, worldH: 1 };
const _slotWorld  = { x: 0, y: 0, w: 1, h: 1, worldW: 1, worldH: 1 };
const _fsWorld    = { x: 0, y: 0, w: 1, h: 1, worldW: 1, worldH: 1 };
const _deckWorld  = { x: 0, y: 0, w: 1, h: 1, worldW: 1, worldH: 1 };


function resetShelfSlotBindings() {
  GL.sleeves.forEach(s => { s.boundKey = null; });
}

function invalidateTrackSleeveCache(uid) {
  for (const [k, pack] of GL.sleeveTexCache.entries()) {
    if (k.startsWith(uid + '|')) {
      if (pack.front) pack.front.dispose();
      if (pack.back) pack.back.dispose();
      if (pack.spine) pack.spine.dispose();
      if (pack.open) pack.open.dispose();
      GL.sleeveTexCache.delete(k);
    }
  }
  let affectedVisible = false;
  GL.sleeves.forEach(s => {
    if (s.boundKey && s.boundKey.startsWith(uid + '|')) {
      s.boundKey = null;
      if (s.group.visible) affectedVisible = true;
    }
  });
  if (affectedVisible) requestRender(300);
}


function isWaterVinylVisible() {
  const a = Boolean(
    GL.vinylShaderMat && GL.vinylShaderMat.uniforms.uWaterFilled.value > 0.5 &&
    GL.vinylGroup && GL.vinylGroup.visible && GL.vinylPose.opacity > 0.05
  );
  const b = Boolean(
    GL.compareVinylShaderMat && GL.compareVinylShaderMat.uniforms.uWaterFilled.value > 0.5 &&
    GL.compareVinylGroup && GL.compareVinylGroup.visible && GL.compareBlend > 0.05
  );
  return a || b;
}

export function requestRender(durationMs = 600) {
  if (!GL.ready) return;
  const now = performance.now();
  GL.awakeUntil = Math.max(GL.awakeUntil, now + durationMs);
  if (GL.rafId === null) {
    GL.lastT = now;
    GL.lastReason = 'awake';
    document.documentElement.dataset.glActive = '1';
    document.documentElement.dataset.glReason = 'awake';
    GL.rafId = requestAnimationFrame(tickGL);
  }
}
export const wakeGL = requestRender;

function tickGL(now) {
  GL.rafId = null;
  if (!GL.ready) {
    document.documentElement.dataset.glActive = '0';
    return;
  }

  // Idle / background throttling: sleep cleanly when tab is hidden or full modal scrim covers viewport
  const addScrim = $('addScrim');
  const colScrim = $('collectionsScrim');
  if (document.hidden || (addScrim && addScrim.classList.contains('open')) || (colScrim && colScrim.classList.contains('open'))) {
    GL.lastT = now;
    document.documentElement.dataset.glActive = '0';
    return;
  }

  const activeGesture = GL.isDraggingShelf || GL.isOrbiting || GL.isScrubbing;
  const waterNow = isWaterVinylVisible();
  const onlyIdleWater = waterNow && !activeGesture && now >= GL.awakeUntil && state.view !== 'player';
  // 60fps cap (prevents 120Hz ProMotion drain) & 30fps cap for gentle idle water shimmer
  const minFrameMs = onlyIdleWater ? 32.0 : 15.5;
  if (GL.lastRenderT > 0 && (now - GL.lastRenderT) < minFrameMs) {
    GL.rafId = requestAnimationFrame(tickGL);
    return;
  }
  GL.lastRenderT = now;

  const dt = Math.min(0.05, Math.max(0.001, (now - GL.lastT) / 1000));
  GL.lastT = now;

  // Smoothly lerp Studio Lighting Preset (directional lights + RoomEnvironment IBL + VINYL_FRAG uniforms)
  const lp = LIGHTING_PRESETS[GL.lightPresetIdx] || LIGHTING_PRESETS[0];
  if (GL.lights && GL.curLight) {
    const kL = 1 - Math.pow(0.0035, dt);
    GL.lights.amb.color.lerp(_tmpCol.setHex(lp.ambCol), kL);
    GL.lights.amb.intensity = lerpSnap(GL.lights.amb.intensity, lp.ambInt, kL);
    GL.lights.key.color.lerp(_tmpCol.setHex(lp.keyCol), kL);
    GL.lights.key.intensity = lerpSnap(GL.lights.key.intensity, lp.keyInt, kL);
    GL.lights.key.position.lerp(_tmpVec.set(lp.keyPos[0], lp.keyPos[1], lp.keyPos[2]), kL);
    GL.lights.rim.color.lerp(_tmpCol.setHex(lp.rimCol), kL);
    GL.lights.rim.intensity = lerpSnap(GL.lights.rim.intensity, lp.rimInt, kL);
    GL.lights.rim.position.lerp(_tmpVec.set(lp.rimPos[0], lp.rimPos[1], lp.rimPos[2]), kL);
    GL.lights.fill.color.lerp(_tmpCol.setHex(lp.fillCol), kL);
    GL.lights.fill.intensity = lerpSnap(GL.lights.fill.intensity, lp.fillInt, kL);
    GL.lights.fill.position.lerp(_tmpVec.set(lp.fillPos[0], lp.fillPos[1], lp.fillPos[2]), kL);

    GL.curLight.envIntensity = lerpSnap(GL.curLight.envIntensity, lp.envIntensity, kL);
    GL.curLight.backlight    = lerpSnap(GL.curLight.backlight, lp.backlight, kL);
    GL.scene.environmentIntensity = GL.curLight.envIntensity;

    GL.curLight.vDir1.lerp(_tmpVec.set(lp.vDir1[0], lp.vDir1[1], lp.vDir1[2]), kL);
    GL.curLight.vDir2.lerp(_tmpVec.set(lp.vDir2[0], lp.vDir2[1], lp.vDir2[2]), kL);
    GL.curLight.vDir3.lerp(_tmpVec.set(lp.vDir3[0], lp.vDir3[1], lp.vDir3[2]), kL);
    GL.curLight.vCol1.lerp(_tmpCol.setRGB(lp.vCol1[0], lp.vCol1[1], lp.vCol1[2]), kL);
    GL.curLight.vCol2.lerp(_tmpCol.setRGB(lp.vCol2[0], lp.vCol2[1], lp.vCol2[2]), kL);
    GL.curLight.vCol3.lerp(_tmpCol.setRGB(lp.vCol3[0], lp.vCol3[1], lp.vCol3[2]), kL);
  }

  const shelfTracks = getActiveShelfTracks();
  const maxIdx = Math.max(0, shelfTracks.length - 1);
  if (!GL.isDraggingShelf) {
    if (Math.abs(GL.shelfVel) > 0.02) {
      GL.shelfPos += GL.shelfVel * dt;
      GL.shelfVel *= Math.pow(0.012, dt);
      if (GL.shelfPos < 0) { GL.shelfPos = lerp(GL.shelfPos, 0, 1 - Math.pow(0.0005, dt)); GL.shelfVel *= 0.5; }
      if (GL.shelfPos > maxIdx) { GL.shelfPos = lerp(GL.shelfPos, maxIdx, 1 - Math.pow(0.0005, dt)); GL.shelfVel *= 0.5; }
      GL.shelfTarget = clamp(Math.round(GL.shelfPos), 0, maxIdx);
    } else {
      GL.shelfVel = 0;
      GL.shelfPos = lerp(GL.shelfPos, GL.shelfTarget, 1 - Math.pow(0.00015, dt));
      if (Math.abs(GL.shelfPos - GL.shelfTarget) < 0.0008) GL.shelfPos = GL.shelfTarget;
    }
    const nearest = clamp(Math.round(GL.shelfPos), 0, maxIdx);
    if (nearest !== state.shelfIndex && shelfTracks.length > 0 && state.view === 'shelf') {
      state.shelfIndex = nearest;
      if (_glCbs.onFocusedShelfChanged) _glCbs.onFocusedShelfChanged();
    }
  }

  const tiltK = 1 - Math.pow(0.002, dt);
  GL.tiltX = lerpSnap(GL.tiltX, GL.tiltTargetX, tiltK);
  GL.tiltY = lerpSnap(GL.tiltY, GL.tiltTargetY, tiltK);
  const orbitK = 1 - Math.pow(0.0004, dt);
  GL.orbitY = lerpSnap(GL.orbitY, GL.orbitTargetY, orbitK);
  GL.orbitX = lerpSnap(GL.orbitX, GL.orbitTargetX, orbitK);
  const targetInsert = (state.view === 'detail' && GL.inspectMode === 'inside' && !state.compareActive) ? 1.0 : 0.0;
  const targetVinylF = (state.view === 'detail' && GL.inspectMode === 'vinyl') ? 1.0 : 0.0;
  const targetCmp    = (state.view === 'detail' && state.compareActive) ? 1.0 : 0.0;
  const targetGf     = (state.view === 'detail' && GL.inspectMode === 'inside' && GL.insertIsGatefold && !state.compareActive) ? 1.0 : 0.0;
  const targetFs     = (state.view === 'detail' && state.inspectFullScreen) ? 1.0 : 0.0;
  const targetFsZ    = state.inspectFullScreen ? GL.fsZoomTarget : 1.0;
  GL.insertSlide  = lerpSnap(GL.insertSlide,  targetInsert, orbitK);
  GL.vinylFocus   = lerpSnap(GL.vinylFocus,   targetVinylF, orbitK);
  GL.compareBlend = lerpSnap(GL.compareBlend, targetCmp, orbitK);
  GL.gatefoldOpen = lerpSnap(GL.gatefoldOpen, targetGf, 1 - Math.pow(0.0025, dt));
  GL.fsBlend      = lerpSnap(GL.fsBlend,      targetFs, orbitK);
  GL.fsZoom       = lerpSnap(GL.fsZoom,       targetFsZ, orbitK);
  if (GL.reinsertAnim > 0) GL.reinsertAnim = Math.max(0, GL.reinsertAnim - dt * 2.4);
  const reinsertDip = Math.sin(GL.reinsertAnim * Math.PI);

  const view = state.view;
  const hasLib = shelfTracks.length > 0 || (view === 'player' && Boolean(getCurrentTrack()));
  const kPose = 1 - Math.pow(0.00028, dt);
  const vp = GL.vinylPose;

  if (!hasLib) {
    GL.sleeves.forEach(s => s.group.visible = false);
    GL.vinylGroup.visible = false; GL.deckGroup.visible = false;
    if (GL.insertGroup) GL.insertGroup.visible = false;
    if (GL.compareVinylGroup) GL.compareVinylGroup.visible = false;
    GL.renderer.render(GL.scene, GL.camera);
    if (state.anatomyOpen && _glCbs.updateAnatomyHotspots) _glCbs.updateAnatomyHotspots();
    document.documentElement.dataset.glActive = '0';
    return;
  }

  // Use cached ResizeObserver shelf rect (ZERO per-frame DOM reflow!)
  const safeRect = GL.rects.shelf || { left: 0, top: 64, width: GL.width, height: Math.max(120, GL.height - 230) };
  const stageWorld = worldForRect(safeRect, 0.8, _stageWorld);
  const aspect = GL.width / Math.max(1, GL.height);
  const isNarrow = aspect < 0.78;
  const shelfScale = clamp(Math.min(stageWorld.h * 0.60, stageWorld.w * (isNarrow ? 0.88 : 0.44)) / SLEEVE_SIZE, 0.40, 1.12);
  const shelfCenterY = stageWorld.y + stageWorld.h * 0.06;

  const sec = now * 0.001;
  const syncVinylLightUniforms = mat => {
    if (!mat) return;
    mat.uniforms.uTime.value = sec;
    mat.uniforms.uWaterTilt.value = GL.tiltY + Math.sin(GL.orbitY) * 0.35;
    if (mat.uniforms.uWaterFilled.value > 0.5) updateWaterUniforms(mat, sec);
    if (GL.curLight) {
      mat.uniforms.uLightDir1.value.set(
        GL.curLight.vDir1.x + GL.tiltY * 0.42,
        GL.curLight.vDir1.y - GL.tiltX * 0.36,
        GL.curLight.vDir1.z
      );
      mat.uniforms.uLightDir2.value.set(
        GL.curLight.vDir2.x - GL.tiltY * 0.32,
        GL.curLight.vDir2.y + GL.tiltX * 0.28,
        GL.curLight.vDir2.z
      );
      mat.uniforms.uLightDir3.value.copy(GL.curLight.vDir3);
      mat.uniforms.uLightCol1.value.copy(GL.curLight.vCol1);
      mat.uniforms.uLightCol2.value.copy(GL.curLight.vCol2);
      mat.uniforms.uLightCol3.value.copy(GL.curLight.vCol3);
      mat.uniforms.uBacklight.value = GL.curLight.backlight;
    }
  };
  syncVinylLightUniforms(GL.vinylShaderMat);
  if (GL.compareBlend > 0.01) syncVinylLightUniforms(GL.compareVinylShaderMat);

  const centerSlotIdx = Math.floor(MAX_COVER_SLOTS / 2); // 5
  let detailSettled = true;

  /* ---------- VIEW 1: SHELF (True-to-Size Slim Archival Rack like image_3.png) ---------- */
  if (view === 'shelf') {
    GL.pullOutProgress = lerpSnap(GL.pullOutProgress, 0, kPose * 1.4);
    GL.deckOpacity = lerpSnap(GL.deckOpacity, 0, kPose);
    if (GL.insertGroup) GL.insertGroup.visible = false;
    if (GL.compareVinylGroup) GL.compareVinylGroup.visible = false;

    const centerIdx = clamp(Math.round(GL.shelfPos), 0, maxIdx);

    const leftStep  = (isNarrow ? 0.44 : 0.60) * shelfScale;
    const rightStep = (isNarrow ? 0.46 : 0.62) * shelfScale;
    const leftGap   = (isNarrow ? 1.10 : 1.38) * shelfScale;
    const rightGap  = (isNarrow ? 1.32 : 1.72) * shelfScale;

    for (let slotI = 0; slotI < MAX_COVER_SLOTS; slotI++) {
      const offset = slotI - centerSlotIdx;
      const libIdx = centerIdx + offset;
      const slot = GL.sleeves[slotI];

      if (libIdx < 0 || libIdx >= shelfTracks.length) { slot.group.visible = false; continue; }
      slot.group.visible = true;
      ensureSleeveTextures(slot, shelfTracks[libIdx], libIdx, false);

      const diff = libIdx - GL.shelfPos;
      const absD = Math.abs(diff);
      const focus = smoothstep(1.0, 0.0, absD);

      let x;
      if (diff < 0) {
        const a = -diff;
        x = a <= 1.0 ? -lerp(0, leftGap, smoothstep(0, 1, a)) : -(leftGap + (a - 1.0) * leftStep);
      } else {
        const a = diff;
        x = a <= 1.0 ? lerp(0, rightGap, smoothstep(0, 1, a)) : (rightGap + (a - 1.0) * rightStep);
      }
      x -= (isNarrow ? 0.14 : 0.20) * shelfScale;

      const z = focus * (isNarrow ? 0.85 : 1.08) * shelfScale - absD * (isNarrow ? 0.16 : 0.22) * shelfScale;
      const y = shelfCenterY + focus * 0.10 * shelfScale;

      const sideRotY = diff < 0 ? clamp(1.36 + absD * 0.02, 1.34, 1.44) : clamp(1.22 + absD * 0.03, 1.20, 1.36);
      const rotY = lerp(sideRotY, 0.90, focus);

      const sc = shelfScale * (0.94 + focus * 0.08) * Math.pow(0.98, absD);
      const brightness = lerp(0.76, 1.06, focus) * Math.pow(0.93, Math.max(0, absD - 1.5));
      const op = clamp(1.0 - Math.max(0, absD - 3.8) * 0.72, 0, 1);

      slot.group.position.set(x, y, z);
      slot.group.rotation.set(GL.tiltX * 0.05 * focus, rotY + GL.tiltY * 0.11 * focus, 0);
      slot.group.scale.setScalar(sc);

      slot.frontMat.color.setScalar(brightness);
      slot.backMat.color.setScalar(brightness * 0.95);
      slot.spineMat.color.setScalar(brightness * 1.12);
      slot.polyMesh.visible = true;
      slot.polyMat.uniforms.uOpacity.value = op;
      setSleeveOpacity(slot, op);

      const reflOp = 0.38 * op * lerp(0.68, 1.0, focus);
      slot.reflFront.visible = true;
      slot.reflSpine.visible = true;
      slot.reflFrontMat.uniforms.uOpacity.value = reflOp;
      slot.reflFrontMat.uniforms.uTint.value = brightness;
      slot.reflSpineMat.uniforms.uOpacity.value = reflOp * 1.15;
      slot.reflSpineMat.uniforms.uTint.value = brightness;
    }

    // Vinyl stays tucked cleanly inside while browsing — ZERO overlap!
    vp.opacity = lerpSnap(vp.opacity, 0.0, kPose * 2.2);
    GL.vinylGroup.visible = vp.opacity > 0.02;
  }

  /* ---------- VIEW 2: DETAIL + FULL-SCREEN 360° MACRO INSPECTION + SIDE-BY-SIDE COMPARE ---------- */
  else if (view === 'detail') {
    GL.deckOpacity = lerpSnap(GL.deckOpacity, 0, kPose);

    // Compute live scrolled Detail rect purely from cached base rect - GL.detailScrollTop (ZERO DOM reflow!)
    const baseDt = GL.rects.detail || { left: 16, top: 76, right: GL.width - 16, bottom: 340, width: Math.max(200, GL.width - 32), height: 264 };
    const scrollSub = GL.isDualPane ? 0 : GL.detailScrollTop;
    _liveDetailRect.left   = baseDt.left;
    _liveDetailRect.right  = baseDt.right;
    _liveDetailRect.width  = baseDt.width;
    _liveDetailRect.height = baseDt.height;
    _liveDetailRect.top    = baseDt.top - scrollSub;
    _liveDetailRect.bottom = baseDt.bottom - scrollSub;

    _fsRect.left = 16; _fsRect.top = 72;
    _fsRect.width  = Math.max(200, GL.width - 32);
    _fsRect.height = Math.max(220, GL.height - 178);

    const targetZ = lerp(1.60, 2.20, GL.fsBlend);
    const slotW = worldForRect(_liveDetailRect, targetZ, _slotWorld);
    const fsW   = worldForRect(_fsRect, targetZ, _fsWorld);
    const viewX = lerp(slotW.x, fsW.x, GL.fsBlend);
    const viewY = lerp(slotW.y, fsW.y, GL.fsBlend);
    const availW = lerp(slotW.w, fsW.w, GL.fsBlend);
    const availH = lerp(slotW.h, fsW.h, GL.fsBlend);
    const zoomMul = lerp(1.0, GL.fsZoom, GL.fsBlend);

    // Preserve true aspect ratio (0.62..2.10) for portrait booklets, square sleeves, and wide 2:1 gatefolds!
    const facingInsBack = Math.cos(GL.orbitY) < 0;
    const insAspect = clamp(facingInsBack ? GL.insertAspectBack : GL.insertAspectFront, 0.62, 2.10);

    // Stack Compare discs vertically on narrow portrait screens (aspect < 0.72) instead of squishing horizontally!
    const verticalCompare = aspect < 0.72;
    const pkgScale = clamp(Math.min(availH * 0.90, (availW * 0.92) / 1.62) / SLEEVE_SIZE, 0.28, 1.75) * zoomMul;
    const soloInsScale = clamp(Math.min(availH * 0.92, (availW * 0.94) / Math.max(0.62, insAspect)) / SLEEVE_SIZE, 0.30, 1.85) * zoomMul;
    const soloVinScale = clamp(Math.min(availH * 0.92, availW * 0.90) / (VINYL_RAD * 2), 0.32, 1.90) * zoomMul;
    const cmpVinScale  = verticalCompare
      ? clamp(Math.min(availW * 0.84, (availH * 0.92) / 2.18) / (VINYL_RAD * 2), 0.22, 1.10) * zoomMul
      : clamp(Math.min(availH * 0.86, (availW * 0.92) / 2.24) / (VINYL_RAD * 2), 0.24, 1.28) * zoomMul;

    const centerSlot = GL.sleeves[centerSlotIdx];
    const track = shelfTracks[state.shelfIndex] || shelfTracks[0] || getCurrentTrack();
    // Upgrade inspected front & back jackets to 1024×1024 only when NOT actively orbiting (zero drag hitch!)
    if (track) ensureSleeveTextures(centerSlot, track, state.shelfIndex, GL.detailHiResReady && !GL.isOrbiting);

    for (let i = 0; i < MAX_COVER_SLOTS; i++) {
      if (i === centerSlotIdx) continue;
      const s = GL.sleeves[i];
      if (!s.group.visible) continue;
      const nextOp = lerp(s.frontMat.opacity, 0, kPose * 1.8);
      setSleeveOpacity(s, nextOp);
      s.polyMesh.visible = false; s.reflFront.visible = false; s.reflSpine.visible = false;
      s.group.position.z = lerp(s.group.position.z, -5.5, kPose);
      if (nextOp < 0.025) s.group.visible = false;
    }

    const rawScrollFade = GL.isDualPane ? 1.0 : smoothstep(-_liveDetailRect.height * 0.7, _liveDetailRect.height * 0.15, _liveDetailRect.bottom);
    const scrollFade = lerp(rawScrollFade, 1.0, GL.fsBlend);
    const soloBlend = clamp(Math.max(GL.insertSlide, GL.vinylFocus, GL.compareBlend), 0, 1);

    const piv = GL.pkgPivot;
    const pivK = Math.min(1, kPose * 1.85);
    piv.x = lerpSnap(piv.x, viewX, pivK);
    piv.y = lerpSnap(piv.y, viewY, Math.min(1, kPose * 2.2));
    piv.z = lerpSnap(piv.z, targetZ, pivK);
    piv.scale = lerpSnap(piv.scale, pkgScale, kPose * 1.4);

    const dp = GL.detailSleevePose;
    dp.scale = piv.scale;
    const targetBaseRy = -0.04 * (1.0 - soloBlend);
    const targetRx = 0.025 + GL.orbitX + GL.tiltX * 0.22;
    dp.baseRy = lerpSnap(dp.baseRy, targetBaseRy, kPose);
    dp.rx = lerpSnap(dp.rx, targetRx, kPose * 1.5);
    dp.ry = dp.baseRy + GL.orbitY + GL.tiltY * 0.24;

    _tmpEuler.set(dp.rx, dp.ry, 0, 'XYZ');
    const jacketLocalX = (-0.28 - soloBlend * 0.55) * SLEEVE_SIZE * dp.scale;
    _tmpVecA.set(jacketLocalX, 0, -soloBlend * 0.8).applyEuler(_tmpEuler);
    dp.x = piv.x + _tmpVecA.x;
    dp.y = piv.y + _tmpVecA.y;
    dp.z = piv.z + _tmpVecA.z;

    const jacketOp = scrollFade * clamp(1.0 - soloBlend * 1.65, 0, 1);
    centerSlot.group.visible = jacketOp > 0.015;
    centerSlot.polyMesh.visible = false;
    centerSlot.reflFront.visible = false;
    centerSlot.reflSpine.visible = false;
    centerSlot.group.position.set(dp.x, dp.y, dp.z);
    centerSlot.group.rotation.copy(_tmpEuler);
    centerSlot.group.scale.setScalar(dp.scale);
    centerSlot.frontMat.color.setScalar(1.0);
    centerSlot.backMat.color.setScalar(1.0);
    centerSlot.spineMat.color.setScalar(1.0);
    setSleeveOpacity(centerSlot, jacketOp);

    const faceReady = smoothstep(0.55, 0.08, Math.abs(dp.baseRy));
    GL.pullOutProgress = lerpSnap(GL.pullOutProgress, faceReady, kPose * 0.9);

    // 1) SOLO 360° PRINTED INNER SLEEVE / RECTANGULAR BOOKLET / HINGED 2-PANEL GATEFOLD ("Inside · 360°")
    if (GL.insertGroup) {
      const insOp = scrollFade * smoothstep(0.04, 0.28, GL.insertSlide) * clamp(1.0 - GL.compareBlend * 1.8, 0, 1);
      GL.insertGroup.visible = insOp > 0.015;
      if (GL.insertGroup.visible) {
        const insX = lerp(piv.x + SLEEVE_SIZE * 0.20 * dp.scale, piv.x, GL.insertSlide);
        const insZ = lerp(piv.z - 0.3, piv.z + 0.20, GL.insertSlide);
        const insSc = lerp(dp.scale * 0.90, soloInsScale, GL.insertSlide);
        GL.insertGroup.position.set(insX, piv.y, insZ);
        GL.insertGroup.rotation.copy(_tmpEuler);
        GL.insertGroup.scale.set(insSc * insAspect, insSc, insSc);
        GL.insertFrontMat.opacity = insOp;
        GL.insertBackMat.opacity  = insOp;
        GL.insertEdgeMat.opacity  = insOp;
        if (GL.insertIsGatefold && GL.gfLeftPivot && GL.gfRightPivot) {
          // Smoothly unfold hinged 2-panel gatefold from slightly folded (±0.55 rad) to open (±0.08 rad)!
          const foldAng = lerp(0.55, 0.08, smoothstep(0, 1, GL.gatefoldOpen));
          GL.gfLeftPivot.rotation.y  =  foldAng;
          GL.gfRightPivot.rotation.y = -foldAng;
          GL.gfLeftFrontMat.opacity  = insOp;
          GL.gfLeftBackMat.opacity   = insOp;
          GL.gfRightFrontMat.opacity = insOp;
          GL.gfRightBackMat.opacity  = insOp;
        }
      }
    }

    // 2) DOUBLE-SIDED 3D VINYL (Pressing A) + OPTIONAL SIDE-BY-SIDE / VERTICAL COMPARE (Pressing B)
    const pullAmount = (0.56 - reinsertDip * 0.42) * GL.pullOutProgress;
    _tmpVecB.set(SLEEVE_SIZE * pullAmount * dp.scale, 0, 0).applyEuler(_tmpEuler);
    const pkgVinX = dp.x + _tmpVecB.x;
    const pkgVinY = dp.y + _tmpVecB.y;
    const pkgVinZ = dp.z + _tmpVecB.z;

    const soloVinX = lerp(pkgVinX, piv.x, GL.vinylFocus);
    const soloVinY = lerp(pkgVinY, piv.y, GL.vinylFocus);
    const soloVinZ = lerp(pkgVinZ, piv.z + 0.22, GL.vinylFocus);
    const soloSc   = lerp(dp.scale, soloVinScale, GL.vinylFocus);

    const cmpSpreadX = verticalCompare ? 0 : Math.min(availW * 0.265, VINYL_RAD * 1.16 * cmpVinScale);
    const cmpSpreadY = verticalCompare ? Math.min(availH * 0.255, VINYL_RAD * 1.10 * cmpVinScale) : 0;
    vp.x = lerp(soloVinX, piv.x - cmpSpreadX, GL.compareBlend);
    vp.y = lerp(soloVinY, piv.y + cmpSpreadY, GL.compareBlend);
    vp.z = lerp(soloVinZ, piv.z + 0.16, GL.compareBlend);
    vp.rx = dp.rx;
    vp.ry = dp.ry;
    vp.scale = lerp(soloSc, cmpVinScale, GL.compareBlend);

    const vinHideForInside = clamp(1.0 - GL.insertSlide * 1.85, 0, 1);
    vp.opacity = scrollFade * Math.max(GL.compareBlend, smoothstep(0.02, 0.16, GL.pullOutProgress) * vinHideForInside);
    GL.vinylGroup.visible = vp.opacity > 0.015;
    vp.shadow = 0.92 * clamp(Math.cos(dp.ry), 0, 1) * (1.0 - soloBlend);
    vp.sleeveEdgeX = dp.x + (SLEEVE_SIZE * 0.48) * dp.scale * Math.cos(dp.ry);

    // Keep center labels upright cleanly (NO endless idle spin in Detail so GPU can sleep at 0%!)
    const twoPi = Math.PI * 2;
    const wrapped = ((vp.spin % twoPi) + twoPi) % twoPi;
    const nearestZero = wrapped > Math.PI ? (vp.spin + (twoPi - wrapped)) : (vp.spin - wrapped);
    vp.spin = lerpSnap(vp.spin, nearestZero, 1 - Math.pow(0.002, dt), 0.0008);

    if (
      Math.abs(piv.x - viewX) > 0.001 || Math.abs(piv.y - viewY) > 0.001 ||
      Math.abs(piv.z - targetZ) > 0.001 || Math.abs(piv.scale - pkgScale) > 0.001 ||
      Math.abs(dp.baseRy - targetBaseRy) > 0.001 || Math.abs(dp.rx - targetRx) > 0.001 ||
      Math.abs(GL.pullOutProgress - faceReady) > 0.001 || Math.abs(vp.spin - nearestZero) > 0.001
    ) detailSettled = false;
    for (let i = 0; detailSettled && i < MAX_COVER_SLOTS; i++) {
      if (i !== centerSlotIdx && GL.sleeves[i].group.visible) detailSettled = false;
    }

    // Pressing B (Right Side on wide screens, Bottom on narrow portrait screens!)
    if (GL.compareVinylGroup) {
      const cmpOp = scrollFade * smoothstep(0.02, 0.24, GL.compareBlend);
      GL.compareVinylGroup.visible = cmpOp > 0.015;
      if (GL.compareVinylGroup.visible) {
        GL.compareVinylGroup.position.set(piv.x + cmpSpreadX, piv.y - cmpSpreadY, piv.z + 0.16);
        GL.compareVinylGroup.rotation.set(dp.rx, dp.ry, vp.spin);
        GL.compareVinylGroup.scale.setScalar(cmpVinScale);
        GL.compareVinylShaderMat.uniforms.uSpinAngle.value = vp.spin;
        GL.compareVinylShaderMat.uniforms.uOpacity.value = cmpOp;
        GL.compareVinylEdgeMat.opacity = cmpOp;
        GL.compareLabelMat.opacity = cmpOp;
        GL.compareLabelMatB.opacity = cmpOp;
      }
    }
  }

  /* ---------- VIEW 3: NOW PLAYING (33⅓ RPM Turntable Deck + Mechanical Z-Cueing) ---------- */
  else if (view === 'player') {
    GL.deckOpacity = lerpSnap(GL.deckOpacity, 1.0, kPose);
    if (GL.insertGroup) GL.insertGroup.visible = false;
    if (GL.compareVinylGroup) GL.compareVinylGroup.visible = false;

    for (let i = 0; i < MAX_COVER_SLOTS; i++) {
      const s = GL.sleeves[i];
      if (!s.group.visible) continue;
      s.group.position.x = lerp(s.group.position.x, -8.5, kPose);
      const nextOp = lerp(s.frontMat.opacity, 0, kPose * 1.6);
      setSleeveOpacity(s, nextOp);
      s.polyMesh.visible = false; s.reflFront.visible = false; s.reflSpine.visible = false;
      if (nextOp < 0.025) s.group.visible = false;
    }

    const deckRect = GL.rects.player || { left: 40, top: 80, width: Math.min(GL.width * 0.82, GL.height * 0.44, 390), height: Math.min(GL.width * 0.82, GL.height * 0.44, 390) };
    const deckW = worldForRect(deckRect, 1.5, _deckWorld);
    const discScale = clamp((Math.min(deckW.w, deckW.h) * 0.88) / (VINYL_RAD * 2), 0.34, 1.20);

    GL.vinylGroup.visible = true;
    vp.x = lerpSnap(vp.x, deckW.x, kPose);
    vp.y = lerpSnap(vp.y, deckW.y, kPose);
    vp.z = lerpSnap(vp.z, 1.5, kPose);
    vp.scale = lerpSnap(vp.scale, discScale, kPose);
    vp.rx = lerpSnap(vp.rx, -0.18 + GL.tiltX * 0.22, kPose);
    vp.ry = lerpSnap(vp.ry, GL.tiltY * 0.22, kPose);
    vp.opacity = lerpSnap(vp.opacity, 1.0, kPose);
    vp.shadow = lerpSnap(vp.shadow, 0.0, kPose);

    const targetOmega = state.isPlaying ? -2.05 : 0.0;
    const motorK = 1 - Math.pow(state.isPlaying ? 0.06 : 0.003, dt);
    vp.spinVel = lerpSnap(vp.spinVel, targetOmega, motorK, 0.002);
    vp.spin += vp.spinVel * dt;

    GL.deckGroup.visible = GL.deckOpacity > 0.02;
    GL.deckGroup.position.set(vp.x, vp.y, vp.z);
    GL.deckGroup.rotation.set(vp.rx, vp.ry, 0);
    GL.deckGroup.scale.setScalar(vp.scale);
    GL.deckMaterials.forEach(m => { m.opacity = GL.deckOpacity; });

    const ts = GL.tonearmState;
    const curTrack = getCurrentTrack();
    const curUid = curTrack ? curTrack.uid : '';
    if (ts.prevUid && curUid !== ts.prevUid) {
      ts.scrubCueTimer = 0.44;
      ts.landed = false;
    }
    ts.prevUid = curUid;
    if (ts.scrubCueTimer > 0) ts.scrubCueTimer = Math.max(0, ts.scrubCueTimer - dt);

    const prog = state.duration > 0 ? clamp(state.currentTime / state.duration, 0, 1) : 0;
    const grooveAngle = lerp(-0.28, -0.58, prog);
    const wantDown = state.isPlaying && ts.scrubCueTimer <= 0;
    const armTargetAngle = state.isPlaying ? grooveAngle : 0.04;

    if (!wantDown) {
      ts.lift = lerpSnap(ts.lift, 1.0, 1 - Math.pow(0.0005, dt));
      if (ts.lift > 0.50) {
        ts.angle = lerpSnap(ts.angle, armTargetAngle, 1 - Math.pow(0.002, dt));
      }
      if (ts.lift > 0.40) ts.landed = false;
    } else {
      const angErr = Math.abs(ts.angle - armTargetAngle);
      if (angErr > 0.055) {
        ts.lift = lerp(ts.lift, 1.0, 1 - Math.pow(0.001, dt));
        ts.angle = lerp(ts.angle, armTargetAngle, 1 - Math.pow(0.0022, dt));
        ts.landed = false;
      } else {
        ts.angle = lerp(ts.angle, armTargetAngle, 1 - Math.pow(0.015, dt));
        ts.lift = lerp(ts.lift, 0.0, 1 - Math.pow(0.0045, dt));
        if (ts.lift < 0.08 && !ts.landed) {
          ts.landed = true;
          Foley.needleDrop();
        }
      }
    }

    GL.tonearmPivot.rotation.z = ts.angle;
    if (GL.tonearmArmGroup) {
      GL.tonearmArmGroup.position.z = ts.lift * 0.14;
      GL.tonearmArmGroup.rotation.x = -ts.lift * 0.11;
    }
    if (GL.tonearmShadowPivot && GL.tonearmShadowMat) {
      GL.tonearmShadowPivot.rotation.z = ts.angle;
      GL.tonearmShadowPivot.scale.setScalar(1.0 + ts.lift * 0.14);
      GL.tonearmShadowMat.opacity = GL.deckOpacity * lerp(0.56, 0.18, ts.lift);
    }
  }

  GL.vinylGroup.position.set(vp.x, vp.y, vp.z);
  GL.vinylGroup.scale.setScalar(vp.scale);
  GL.vinylGroup.rotation.set(vp.rx, vp.ry, vp.spin);
  GL.vinylShaderMat.uniforms.uSpinAngle.value = vp.spin;
  GL.vinylShaderMat.uniforms.uOpacity.value = vp.opacity;
  GL.vinylShaderMat.uniforms.uSleeveShadow.value = vp.shadow;
  GL.vinylShaderMat.uniforms.uSleeveEdgeX.value = vp.sleeveEdgeX;
  GL.vinylEdgeMat.opacity = vp.opacity;
  GL.labelMat.opacity = vp.opacity;
  if (GL.labelMatB) GL.labelMatB.opacity = vp.opacity;

  if (GL.deckOpacity < 0.02 && view !== 'player') GL.deckGroup.visible = false;
  GL.renderer.render(GL.scene, GL.camera);
  if (state.anatomyOpen && _glCbs.updateAnatomyHotspots) _glCbs.updateAnatomyHotspots();

  // Ice-Cool On-Demand Scheduler: keep looping ONLY while animating, playing, interacting, or water-filled!
  const EPS = 0.001;
  let reason = '';
  if (now < GL.awakeUntil) reason = 'awake';
  else if (activeGesture) reason = 'gesture';
  else if (GL.reinsertAnim > EPS) reason = 'reinsert';
  else if (GL.lights && GL.curLight && (
    Math.abs(GL.curLight.envIntensity - lp.envIntensity) > EPS ||
    Math.abs(GL.curLight.backlight - lp.backlight) > EPS ||
    Math.abs(GL.lights.key.intensity - lp.keyInt) > EPS
  )) reason = 'light';
  else if (
    Math.abs(GL.shelfPos - GL.shelfTarget) > EPS || Math.abs(GL.shelfVel) > 0.02 ||
    Math.abs(GL.tiltX - GL.tiltTargetX) > EPS || Math.abs(GL.tiltY - GL.tiltTargetY) > EPS ||
    Math.abs(GL.orbitX - GL.orbitTargetX) > EPS || Math.abs(GL.orbitY - GL.orbitTargetY) > EPS ||
    Math.abs(GL.insertSlide - targetInsert) > EPS || Math.abs(GL.vinylFocus - targetVinylF) > EPS ||
    Math.abs(GL.compareBlend - targetCmp) > EPS || Math.abs(GL.gatefoldOpen - targetGf) > EPS ||
    Math.abs(GL.fsBlend - targetFs) > EPS || Math.abs(GL.fsZoom - targetFsZ) > EPS
  ) reason = 'spring';
  else if (view === 'shelf' && (vp.opacity > 0.02 || GL.deckOpacity > 0.01)) reason = 'shelf-fade';
  else if (view === 'detail' && (!detailSettled || GL.deckOpacity > 0.01)) reason = 'detail-pose';
  else if (view === 'player') {
    const ts = GL.tonearmState;
    const prog = state.duration > 0 ? clamp(state.currentTime / state.duration, 0, 1) : 0;
    const armTarget = state.isPlaying ? lerp(-0.28, -0.58, prog) : 0.04;
    const wantDown = state.isPlaying && ts.scrubCueTimer <= 0;
    if (
      state.isPlaying || Math.abs(vp.spinVel) > 0.002 ||
      ts.scrubCueTimer > 0 || Math.abs(ts.angle - armTarget) > EPS ||
      Math.abs(ts.lift - (wantDown ? 0.0 : 1.0)) > EPS ||
      Math.abs(GL.deckOpacity - 1.0) > EPS
    ) reason = 'player';
  }
  if (!reason && isWaterVinylVisible()) reason = 'water';

  if (reason !== GL.lastReason) {
    GL.lastReason = reason;
    document.documentElement.dataset.glReason = reason || 'idle';
  }
  if (reason) {
    GL.rafId = requestAnimationFrame(tickGL);
  } else {
    document.documentElement.dataset.glActive = '0';
  }
}


export {
  SLEEVE_SIZE, SLEEVE_DEPTH, VINYL_RAD, VINYL_THICK, MAX_COVER_SLOTS,
  IS_TOUCH_DEVICE, GL, getBaseDpr, setDynamicDprActive, measureCachedRects,
  bakeRoomEnvironment, initGL, buildSleevesPool, setSleeveOpacity,
  buildVinylRecord, buildCompareRig, buildInnerInsert, buildTurntableDeck,
  resizeGL, worldForRect, resetShelfSlotBindings, invalidateTrackSleeveCache,
  applyVinylTextures, getCompareBOverride, applyCompareTextures,
  applyInsertTextures, scheduleVinylTextureUpdate, scheduleInsertTextureUpdate,
  requestDetailHiResUpgrade, flushDeferredTextureUploads,
  activeTrackForVisual, tickGL,
};
