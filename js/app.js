/* ==========================================================================
   LUUP · js/app.js — Entry Point, View Controllers, Gestures & Window API
   ========================================================================== */
import * as THREE from 'three';
import {
  PLAY_SVG, PLAY_SM_SVG, PAUSE_SVG, PAUSE_SM_SVG,
  HEART_SVG, HEART_FILL_SVG, SHUFFLE_SVG, REPEAT_SVG, REPEAT_ONE_SVG,
  ADD_SVG, FOLEY_ON_SVG, FOLEY_OFF_SVG,
  $, clamp, lerp, smoothstep, formatTime, displayAlbumName, cleanForMeta,
  escHtml, escAttr, ytThumb, isYtFallbackArt,
} from './utils.js';
import {
  KEYS, state, STARTER_CRATE, DIG_SCENES, DIG_CRATES, registerStateHooks,
  makeTrack, saveSettings, saveLiked, saveCollections, savePressings, saveSelectedVersions,
  saveCapturedSets, saveLibrary, saveSession, loadPersisted,
  getActiveShelfTracks, getCollectionCount, getActiveCollectionName,
  createCollection, renameCollection, deleteCollection, isTrackInCollection,
  toggleTrackInCollection, getCollectionsForTrack, isTrackInMasterLibrary,
  getCurrentTrack, selectedTrack, findTrackByUid, isLiked, upsertLibrary,
} from './state.js';
import {
  CUSTOM_MODES, findRealPressing, resolveVinylSpec,
  getTrackPalette, swatchStyleFor, getEffectiveRealSet,
} from './pressings.js';
import {
  registerApiCallbacks, fetchItunesMeta, searchItunesCatalog, fetchAlbumTracklist,
  resolveAlbumRecord, digLiveScene,
  fetchReleaseCaa, enqueueRealVinylLookup, refreshTrackArchive, wikiSummary,
  fetchArtistPortrait, detectFocalPoint, searchStudio, parseYtId, fetchNoembed, upgradeMeta,
} from './api.js';
import { LIGHTING_PRESETS } from './shaders.js';
import { Foley } from './foley.js';
import {
  SLEEVE_SIZE, SLEEVE_DEPTH, VINYL_RAD, VINYL_THICK, MAX_COVER_SLOTS, GL,
  requestRender, wakeGL, registerGlCallbacks, setDynamicDprActive, measureCachedRects,
  initGL, resizeGL, resetShelfSlotBindings, invalidateTrackSleeveCache,
  applyVinylTextures, getCompareBOverride, applyCompareTextures,
  applyInsertTextures, scheduleVinylTextureUpdate, scheduleInsertTextureUpdate,
  requestDetailHiResUpgrade, flushDeferredTextureUploads,
  activeTrackForVisual,
} from './gl.js';
import {
  registerAudioCallbacks, updateMediaMeta, setupMediaHandlers,
  loadYouTubeApi, playQueue, togglePlayPause, nextTrack, prevTrack,
  seekToRatio, adjustVolume, setupAudioEvents,
} from './audio.js';

// Expose audio controls on window for HTML inline onclick / oninput bindings
window.togglePlayPause = togglePlayPause;
window.nextTrack = nextTrack;
window.prevTrack = prevTrack;
window.adjustVolume = adjustVolume;
window.requestRender = requestRender;
window.wakeGL = wakeGL;
window.__LUUP__ = { GL, state, requestRender, wakeGL };

function updateLightingUI() {
  const lp = LIGHTING_PRESETS[GL.lightPresetIdx] || LIGHTING_PRESETS[0];
  const l1 = $('dtLightLabel'), l2 = $('fsLightLabel');
  if (l1) l1.textContent = lp.label;
  if (l2) l2.textContent = lp.label;
  const isAlt = lp.id !== 'gallery';
  const b1 = $('dtLightBtn'), b2 = $('fsLightBtn');
  if (b1) b1.classList.toggle('active', isAlt);
  if (b2) b2.classList.toggle('active', isAlt);
}
window.cycleLightingPreset = function () {
  GL.lightPresetIdx = (GL.lightPresetIdx + 1) % LIGHTING_PRESETS.length;
  const lp = LIGHTING_PRESETS[GL.lightPresetIdx];
  state.settings.lightingPreset = lp.id;
  saveSettings();
  updateLightingUI();
  requestRender(750);
  toast(`Lighting: ${lp.label}`);
};

function updateFoleyBtn() {
  const b = $('foleyBtn'); if (!b) return;
  const on = Boolean(state.settings.foleyEnabled);
  b.innerHTML = `<span class="ico">${on ? FOLEY_ON_SVG : FOLEY_OFF_SVG}</span>`;
  b.classList.toggle('muted', !on);
  b.title = on ? 'Tactile sound effects on (tap to mute)' : 'Tactile sound effects muted (tap to enable)';
}
window.toggleFoley = function () {
  state.settings.foleyEnabled = !state.settings.foleyEnabled;
  saveSettings(); updateFoleyBtn(); Foley.unlock(); Foley.syncCrackle();
  toast(state.settings.foleyEnabled ? 'Tactile sound effects on' : 'Tactile sound effects muted');
};

function updateCrackleBtn() {
  const b = $('crackleBtn'); if (!b) return;
  const on = Boolean(state.settings.crackleEnabled);
  b.classList.toggle('crackle-on', on);
  b.title = on ? 'Warm vinyl crackle on (tap to turn off)' : 'Warm vinyl surface crackle off (tap to enable)';
}
window.toggleWarmCrackle = function () {
  state.settings.crackleEnabled = !state.settings.crackleEnabled;
  saveSettings(); updateCrackleBtn(); Foley.unlock(); Foley.syncCrackle();
  toast(state.settings.crackleEnabled ? 'Warm vinyl crackle on' : 'Warm vinyl crackle off');
};

/* Expanded Anatomy of a Vinyl & Jacket:
   - Vinyl mode: 5 disc anchors (Outer Lip, Track Gaps, Dead Wax, 100mm Center Label, Dynamic Pressing Compound)
   - Front/Back mode: 4 jacket anchors (Spine Catalog No., Clear Archival Poly Sleeve, 350gsm Gatefold Jacket, EAN / Pressing Credits) */
const ANATOMY_ANCHORS = [
  { r: 0.97, ang:  2.42, eyebrow: '01 · OUTER PERIMETER' },
  { r: 0.72, ang:  0.62, eyebrow: '02 · GROOVE BANDING' },
  { r: 0.37, ang: -0.82, eyebrow: '03 · RUNOUT MATRIX' },
  { r: 0.22, ang:  1.65, eyebrow: '04 · 100MM PAPER LABEL' },
  { r: 0.84, ang: -2.35, eyebrow: '05 · PRESSING COMPOUND' },
];
const JACKET_ANCHORS = [
  { lx: -0.49, ly:  0.14, side: 'both',  eyebrow: '01 · SPINE CATALOG NO.' },
  { lx:  0.41, ly:  0.41, side: 'front', eyebrow: '02 · ARCHIVAL POLY SLEEVE' },
  { lx: -0.14, ly: -0.06, side: 'both',  eyebrow: '03 · HEAVYWEIGHT JACKET' },
  { lx:  0.34, ly: -0.37, side: 'back',  eyebrow: '04 · EAN & PRESSING CREDITS' },
];
const _anatVec = new THREE.Vector3();
const _anatNorm = new THREE.Vector3();
const _anatCamDir = new THREE.Vector3();
const _anatWorldPos = new THREE.Vector3();

function getAnatomyContent(idx, track, isJacket = false) {
  const spec = track ? resolveVinylSpec(track) : null;
  if (isJacket) {
    if (idx === 0) return {
      title: `Spine Catalog No.${spec && spec.catno ? ' (' + spec.catno + ')' : ''}`,
      desc: 'The narrow 6.2mm cardboard spine carries the artist, title, record label imprint, and catalog code so collectors can identify exact pressings while browsing a shelf.'
    };
    if (idx === 1) return {
      title: 'Clear Archival Poly Outer Sleeve',
      desc: '3-mil crystal-clear archival polyethylene protects original cover artwork from ring wear, seam splits, and UV fading while adding a subtle grazing sheen along the shelf.'
    };
    if (idx === 2) return {
      title: '350gsm Heavyweight Tip-On / Gatefold Jacket',
      desc: 'Full 315×315mm matte paperboard housing with natural cellulose fiber grain — engineered with exact 7.5mm clearance around a 300mm LP plus its printed inner sleeve.'
    };
    return {
      title: 'EAN Barcode & Pressing Credits',
      desc: `Rear jacket colophon detailing Side A/B track timings, copyright year, mastering house, and release barcode${spec && spec.recordLabel ? ' issued by ' + spec.recordLabel : ''}.`
    };
  }

  if (idx === 0) return {
    title: 'Lead-In Groove & Outer Lip',
    desc: 'A slightly raised outer bead (groove guard) shields the delicate audio grooves when records are stacked, while the wide lead-in spiral guides the diamond stylus smoothly toward Track 1.'
  };
  if (idx === 1) return {
    title: 'Track Gaps (Silent Bands)',
    desc: 'Wider, mirror-smooth unmodulated spiral cuts inserted by the mastering lathe between songs — visibly catching more light so you can visually cue any track on the album.'
  };
  if (idx === 2) return {
    title: 'Dead Wax / Runout Groove',
    desc: 'The smooth inner ring ending in a closed locked groove that keeps the stylus off the paper label. Mastering engineers hand-etch matrix catalog numbers and secret messages right here.'
  };
  if (idx === 3) return {
    title: '100mm Center Label & Stamper Ring',
    desc: 'Heat-bonded onto raw PVC inside a 100-ton hydraulic press. The concentric 32mm and 68mm circular indentations are left by the metal stamper rings that clamp the record during pressing.'
  };
  const style = spec ? spec.style : 'black';
  const label = spec ? spec.label : '180g Heavyweight Black PVC';
  if (style === 'water') return {
    title: `Sealed Liquid-Filled Disc (${label})`,
    desc: 'Two ultra-thin clear vinyl halves are individually pressed, filled with dyed mineral fluid, and hand-sealed at the rim into a watertight chamber that shifts with gravity as the platter turns.'
  };
  if (style === 'glitter') return {
    title: `Suspended Metallic Glitter (${label})`,
    desc: 'Fine iridescent metallic flakes are mixed directly into translucent virgin PVC pellets before pressing, catching specular studio and backlight glints across every groove.'
  };
  if (style === 'splatter' || style === 'marble') return {
    title: `Hand-Poured Color Compound (${label})`,
    desc: 'Pigmented PVC pellets are hand-scattered onto a heated base puck before pressing, creating an organic one-of-a-kind color swirl or radial splatter pattern unique to this exact disc.'
  };
  if (spec && spec.translucency > 0.35) return {
    title: `Translucent Eco-Mix PVC (${label})`,
    desc: 'Pressed from clear or tinted virgin/bio-vinyl resin without opaque carbon-black pigment, allowing studio backlight to shine straight through the micro-grooves.'
  };
  return {
    title: `180g Heavyweight PVC (${label})`,
    desc: 'Pressed from audiophile-grade black polyvinyl chloride compounded with carbon black for anti-static stability, flat platter coupling, and minimal surface floor noise.'
  };
}

function canShowAnatomy() {
  return state.view === 'detail' && !state.compareActive && (GL.inspectMode === 'vinyl' || GL.inspectMode === 'front' || GL.inspectMode === 'back');
}

function updateAnatomyButtons() {
  const showBtn = canShowAnatomy();
  ['dtAnatomyBtn', 'fsAnatomyBtn'].forEach(id => {
    const b = $(id); if (!b) return;
    b.classList.toggle('hidden', !showBtn);
    b.classList.toggle('active', showBtn && state.anatomyOpen);
  });
}

window.closeAnatomyCard = function (ev) {
  if (ev && ev.stopPropagation) ev.stopPropagation();
  state.anatomyPin = -1;
  const card = $('anatCard');
  if (card) card.classList.remove('open');
  for (let i = 0; i < 5; i++) {
    const p = $('anatPin' + i);
    if (p) p.classList.remove('selected');
  }
};

window.toggleAnatomy = function (forceOpen) {
  const canOpen = canShowAnatomy();
  const next = typeof forceOpen === 'boolean' ? (forceOpen && canOpen) : (!state.anatomyOpen && canOpen);
  state.anatomyOpen = next;
  if (!next) closeAnatomyCard();
  updateAnatomyButtons();
  updateAnatomyHotspots();
  requestRender(450);
};

window.selectAnatomyPin = function (idx, ev) {
  if (ev && ev.stopPropagation) ev.stopPropagation();
  if (!state.anatomyOpen || !canShowAnatomy()) return;
  if (state.anatomyPin === idx) { closeAnatomyCard(); return; }
  const isJacket = GL.inspectMode === 'front' || GL.inspectMode === 'back';
  const list = isJacket ? JACKET_ANCHORS : ANATOMY_ANCHORS;
  if (idx < 0 || idx >= list.length) return;
  state.anatomyPin = idx;
  const t = selectedTrack();
  const info = getAnatomyContent(idx, t, isJacket);
  const anc = list[idx];
  const ey = $('anatEyebrow'), ti = $('anatTitle'), de = $('anatDesc'), card = $('anatCard');
  if (ey) ey.textContent = anc.eyebrow;
  if (ti) ti.textContent = info.title;
  if (de) de.textContent = info.desc;
  for (let i = 0; i < 5; i++) {
    const p = $('anatPin' + i);
    if (p) p.classList.toggle('selected', i === idx);
  }
  if (card) card.classList.add('open');
  updateAnatomyHotspots();
};

function updateAnatomyHotspots() {
  const layer = $('anatomyLayer');
  if (!layer) return;
  const isVinylMode  = GL.inspectMode === 'vinyl' && GL.vinylFocus > 0.55 && GL.vinylGroup && GL.vinylGroup.visible;
  const centerSlot   = GL.sleeves[Math.floor(MAX_COVER_SLOTS / 2)];
  const isJacketMode = (GL.inspectMode === 'front' || GL.inspectMode === 'back') && GL.vinylFocus < 0.2 && GL.insertSlide < 0.2 && centerSlot && centerSlot.group.visible;
  const active = Boolean(GL.ready && state.view === 'detail' && !state.compareActive && state.anatomyOpen && (isVinylMode || isJacketMode));

  if (!active) {
    if (layer.classList.contains('active')) {
      layer.classList.remove('active');
      layer.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 5; i++) {
        const p = $('anatPin' + i);
        if (p) p.classList.remove('shown');
      }
      const card = $('anatCard');
      if (card) card.classList.remove('open');
    }
    return;
  }

  const W = GL.width || window.innerWidth || 390;
  const H = GL.height || window.innerHeight || 844;
  layer.classList.add('active');
  layer.setAttribute('aria-hidden', 'false');
  let selX = W * 0.5, selY = H * 0.5, selVisible = false;

  if (isVinylMode) {
    GL.vinylGroup.updateMatrixWorld(true);
    _anatNorm.set(0, 0, 1).transformDirection(GL.vinylGroup.matrixWorld);
    GL.vinylGroup.getWorldPosition(_anatWorldPos);
    _anatCamDir.copy(GL.camera.position).sub(_anatWorldPos).normalize();
    const dotFace = _anatNorm.dot(_anatCamDir);
    const faceSign = dotFace >= 0 ? 1 : -1;
    const edgeFade = smoothstep(0.22, 0.42, Math.abs(dotFace));
    const zSurface = faceSign * (VINYL_THICK * 0.5 + 0.014);

    for (let i = 0; i < 5; i++) {
      const pin = $('anatPin' + i); if (!pin) continue;
      const a = ANATOMY_ANCHORS[i];
      const rad = VINYL_RAD * a.r;
      _anatVec.set(Math.cos(a.ang) * rad * faceSign, Math.sin(a.ang) * rad, zSurface);
      _anatVec.applyMatrix4(GL.vinylGroup.matrixWorld);
      _anatVec.project(GL.camera);
      const sx = (_anatVec.x * 0.5 + 0.5) * W;
      const sy = (-_anatVec.y * 0.5 + 0.5) * H;
      const inBounds = _anatVec.z >= -1 && _anatVec.z <= 1 && edgeFade > 0.08 && sx >= 16 && sx <= W - 16 && sy >= 54 && sy <= H - 84;
      if (inBounds) {
        pin.classList.add('shown');
        pin.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
        pin.style.opacity = edgeFade.toFixed(2);
        if (i === state.anatomyPin) { selX = sx; selY = sy; selVisible = true; }
      } else {
        pin.classList.remove('shown'); pin.style.opacity = '0';
      }
    }
  } else {
    // Front & Back Jacket Anatomy Hotspots projected onto active 3D cardboard jacket!
    const grp = centerSlot.group;
    grp.updateMatrixWorld(true);
    _anatNorm.set(0, 0, 1).transformDirection(grp.matrixWorld);
    grp.getWorldPosition(_anatWorldPos);
    _anatCamDir.copy(GL.camera.position).sub(_anatWorldPos).normalize();
    const dotFace = _anatNorm.dot(_anatCamDir);
    const facingFront = dotFace >= 0;
    const edgeFade = smoothstep(0.18, 0.38, Math.abs(dotFace));
    const zSurface = (facingFront ? 1 : -1) * (SLEEVE_DEPTH * 0.5 + 0.02);

    for (let i = 0; i < 5; i++) {
      const pin = $('anatPin' + i); if (!pin) continue;
      if (i >= JACKET_ANCHORS.length) { pin.classList.remove('shown'); pin.style.opacity = '0'; continue; }
      const a = JACKET_ANCHORS[i];
      // Show Back-only EAN pin on back face, Front-only poly sheen on front face (or gently on both when tilted)
      const sideOk = a.side === 'both' || (a.side === 'front' && facingFront) || (a.side === 'back' && !facingFront);
      const lx = facingFront ? a.lx : -a.lx;
      _anatVec.set(lx * SLEEVE_SIZE, a.ly * SLEEVE_SIZE, zSurface);
      _anatVec.applyMatrix4(grp.matrixWorld);
      _anatVec.project(GL.camera);
      const sx = (_anatVec.x * 0.5 + 0.5) * W;
      const sy = (-_anatVec.y * 0.5 + 0.5) * H;
      const inBounds = sideOk && _anatVec.z >= -1 && _anatVec.z <= 1 && edgeFade > 0.08 && sx >= 16 && sx <= W - 16 && sy >= 54 && sy <= H - 84;
      if (inBounds) {
        pin.classList.add('shown');
        pin.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
        pin.style.opacity = edgeFade.toFixed(2);
        if (i === state.anatomyPin) { selX = sx; selY = sy; selVisible = true; }
      } else {
        pin.classList.remove('shown'); pin.style.opacity = '0';
      }
    }
  }

  const card = $('anatCard');
  if (card && state.anatomyPin >= 0) {
    if (selVisible) {
      card.classList.add('open');
      const cw = Math.min(296, W - 28);
      const ch = card.offsetHeight || 132;
      const cx = clamp(selX - cw * 0.5, 14, W - cw - 14);
      const preferAbove = selY > H * 0.54;
      const cy = preferAbove
        ? clamp(selY - ch - 22, 62, H - ch - 18)
        : clamp(selY + 24, 62, H - ch - 96);
      card.style.left = `${cx.toFixed(1)}px`;
      card.style.top  = `${cy.toFixed(1)}px`;
    } else {
      card.classList.remove('open');
    }
  }
}

/* Multi-Insert Stepper UI for Inside · 360° (with subtle Checking archive… feedback) */
function updateInsertStepperUI() {
  const t = selectedTrack();
  const rset = t ? getEffectiveRealSet(t) : null;
  const inserts = (rset && Array.isArray(rset.inserts)) ? rset.inserts : [];
  const inInside = state.view === 'detail' && GL.inspectMode === 'inside' && !state.compareActive;
  const checking = Boolean(inInside && t && !t.mbChecked && inserts.length <= 1);
  const show = inInside && (inserts.length > 1 || checking);
  const idx = inserts.length ? clamp(state.insertIndex || 0, 0, inserts.length - 1) : 0;
  const lbl = checking ? 'Checking archive…' : (show ? `${idx + 1} / ${inserts.length} · ${inserts[idx].label || 'Insert'}` : '');
  ['dtInsertStepper', 'fsInsertStepper'].forEach(id => {
    const el = $(id);
    if (el) { el.classList.toggle('hidden', !show); el.classList.toggle('is-loading', checking); }
  });
  ['dtInsertLabel', 'fsInsertLabel'].forEach(id => { const el = $(id); if (el && lbl) el.textContent = lbl; });
}
window.stepInsert = function (delta) {
  const t = selectedTrack(); if (!t) return;
  const rset = getEffectiveRealSet(t);
  const len = (rset.inserts && rset.inserts.length) || 0;
  if (len < 2) return;
  state.insertIndex = ((state.insertIndex + delta) % len + len) % len;
  GL.orbitTargetY = 0; GL.orbitTargetX = 0;
  GL.gatefoldOpen = 0; // Re-trigger crisp hinged gatefold unfold animation!
  Foley.sleeveSlide();
  requestRender(850);
  applyInsertTextures(t, true);
  updateInsertStepperUI();
};

/* Side-by-Side 3D Pressing Compare Controller */
function updateCompareHudUI() {
  const on = state.view === 'detail' && state.compareActive;
  ['dtCompareBtn', 'fsCompareBtn', 'dtVerCompareBtn'].forEach(id => { const b = $(id); if (b) b.classList.toggle('active', on); });
  ['dtCompareHud', 'fsCompareHud'].forEach(id => { const el = $(id); if (el) el.classList.toggle('hidden', !on); });
  if (!on) return;
  const t = selectedTrack(); if (!t) return;
  const specA = resolveVinylSpec(t);
  const specB = resolveVinylSpec(t, getCompareBOverride(t));
  [['cmpSwatchA', 'cmpLabelA', 'cmpSwatchB', 'cmpLabelB'], ['fsCmpSwatchA', 'fsCmpLabelA', 'fsCmpSwatchB', 'fsCmpLabelB']].forEach(([sa, la, sb, lb]) => {
    if ($(sa)) $(sa).style.background = swatchStyleFor(specA);
    if ($(la)) $(la).textContent = specA.short || specA.label;
    if ($(sb)) $(sb).style.background = swatchStyleFor(specB);
    if ($(lb)) $(lb).textContent = specB.short || specB.label;
  });
}
window.toggleCompareMode = function (force) {
  if (state.view !== 'detail') return;
  const next = typeof force === 'boolean' ? force : !state.compareActive;
  if (next && GL.inspectMode === 'inside') {
    GL.inspectMode = 'vinyl';
    ['Front', 'Back', 'Inside', 'Vinyl'].forEach(k => {
      const active = k === 'Vinyl';
      const b1 = $('dtMode' + k), b2 = $('fsMode' + k);
      if (b1) b1.classList.toggle('active', active);
      if (b2) b2.classList.toggle('active', active);
    });
  }
  state.compareActive = next;
  setDynamicDprActive(next);
  requestRender(800);
  if (next) {
    if (state.anatomyOpen) toggleAnatomy(false);
    GL.orbitTargetY = 0; GL.orbitTargetX = 0;
    const t = selectedTrack();
    if (t) applyCompareTextures(t, true);
    toast('Side-by-Side 3D Compare · Drag to orbit both discs');
  }
  updateCompareHudUI();
  updateAnatomyButtons();
  updateInsertStepperUI();
  paintFsMeta();
};
window.cycleCompareB = function () {
  const t = selectedTrack(); if (!t) return;
  state.compareBIdx = (state.compareBIdx || 0) + 1;
  const ov = getCompareBOverride(t);
  if (ov && ov.mbid && !ov.caa) {
    fetchReleaseCaa(ov.mbid).then(caa => {
      if (caa) { ov.caa = caa; if (state.compareActive) applyCompareTextures(t, true); }
    });
  }
  applyCompareTextures(t, true);
  requestRender(500);
};

/* Global "Crate Digging" Discovery Mode (International Scenes + Freeform Live Dig + Lazy Neighbor Hydration) */
function updateDigUI() {
  const bar = $('digBar'), btn = $('digBtn'), keepShelf = $('digKeepBtn'), keepDt = $('dtDigKeepBtn');
  if (bar) bar.classList.toggle('hidden', !state.digMode);
  if (btn) btn.classList.toggle('active', state.digMode);
  if (keepShelf) keepShelf.classList.toggle('hidden', !state.digMode);
  if (keepDt) keepDt.classList.toggle('hidden', !state.digMode);
  DIG_SCENES.forEach(sc => {
    const p = $('digMood_' + sc.id);
    if (p) p.classList.toggle('active', !state.digCustomQuery && state.digMood === sc.id);
  });
}

/* Thermal-Safe Lazy Hydration: only hydrate currently focused record & its 2 immediate neighbors! */
function hydrateDigNeighbors(centerIdx) {
  if (!state.digMode) return;
  const snapLib = state.library;
  if (!snapLib || !snapLib.length) return;
  const indices = [centerIdx, centerIdx - 1, centerIdx + 1].filter(i => i >= 0 && i < snapLib.length);
  indices.forEach(idx => {
    const tr = snapLib[idx];
    if (!tr || tr._digHydrated) return;
    tr._digHydrated = true;
    const isFocused = idx === state.shelfIndex;
    const doMeta = async () => {
      if (tr._digQuery && (!tr.artwork || !tr.collectionId || !tr.previewUrl)) {
        const info = await fetchItunesMeta(tr.title, tr.artist, tr._digQuery, tr.album, tr.country || state.digCountry || 'US');
        if (info && state.library === snapLib) {
          Object.assign(tr, {
            artwork: info.artwork || tr.artwork,
            album: info.album || tr.album,
            collectionId: info.collectionId || tr.collectionId || 0,
            releaseYear: info.releaseYear || tr.releaseYear,
            releaseDate: info.releaseDate || tr.releaseDate,
            genre: info.genre || tr.genre,
            trackCount: info.trackCount || tr.trackCount,
            previewUrl: info.previewUrl || tr.previewUrl,
            durationHint: info.durationHint || tr.durationHint,
          });
          invalidateTrackSleeveCache(tr.uid);
          if (idx === state.shelfIndex) {
            updateShelfMeta();
            scheduleVinylTextureUpdate(tr, true, 80);
            if (state.view === 'detail') paintDetailMeta();
          }
        }
      } else if (tr.isAlbumResult && tr.collectionId && (!tr.tracklist || !tr.tracklist.length)) {
        await resolveAlbumRecord(tr, tr.country || state.digCountry || 'US');
      }
      if (state.library === snapLib) enqueueRealVinylLookup(tr, isFocused, isFocused && state.view === 'detail');
    };
    doMeta();
  });
}

window.toggleDigMode = function (forceOpen) {
  const next = typeof forceOpen === 'boolean' ? forceOpen : !state.digMode;
  if (next === state.digMode) return;
  if (next) {
    if (state.sharedCrateActive) exitSharedCrate();
    state.savedLibraryBackup = state.library.slice();
    state.savedShelfIdxBackup = state.shelfIndex;
    state.savedCollectionBackup = state.activeCollectionId;
    state.digMode = true;
    state.digCustomQuery = '';
    const inp = $('digCustomInput'); if (inp) inp.value = '';
    updateDigUI();
    selectDigMood(state.digMood || 'classics');
    toast('Global Crate Digging · Flick international spines or type any scene');
  } else {
    state.digMode = false;
    state.digCustomQuery = '';
    if (Array.isArray(state.savedLibraryBackup) && state.savedLibraryBackup.length) {
      state.library = state.savedLibraryBackup;
      state.activeCollectionId = state.savedCollectionBackup || 'all';
      const shelf = getActiveShelfTracks();
      state.shelfIndex = clamp(state.savedShelfIdxBackup || 0, 0, Math.max(0, shelf.length - 1));
    }
    state.savedLibraryBackup = null;
    resetShelfSlotBindings();
    GL.shelfPos = state.shelfIndex; GL.shelfTarget = state.shelfIndex; GL.shelfVel = 0; requestRender(800);
    updateDigUI();
    renderShelfUI(); onFocusedShelfChanged();
    toast('Returned to your crate');
  }
};

window.selectDigMood = function (mood) {
  state.digMood = mood;
  state.digCustomQuery = '';
  const sc = DIG_SCENES.find(s => s.id === mood) || DIG_SCENES[0];
  state.digCountry = sc.country || 'US';
  updateDigUI();
  let list;
  if (mood === 'surprise') {
    const all = Object.values(DIG_CRATES).flat();
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    list = all.slice(0, 9);
  } else {
    list = (DIG_CRATES[mood] || DIG_CRATES.classics).slice();
  }
  state.library = list.map(item => {
    const tr = makeTrack({ title: item.title, artist: item.artist, album: item.album, country: item.country || sc.country || 'US', isOfficial: true });
    tr._digQuery = item.query;
    return tr;
  });
  state.shelfIndex = Math.min(2, Math.max(0, state.library.length - 1));
  resetShelfSlotBindings();
  GL.shelfPos = state.shelfIndex; GL.shelfTarget = state.shelfIndex; GL.shelfVel = 0; requestRender(800);
  renderShelfUI(); onFocusedShelfChanged();
  hydrateDigNeighbors(state.shelfIndex);
};

window.digCustomScene = async function () {
  const inp = $('digCustomInput');
  const goBtn = $('digCustomGoBtn');
  const q = (inp && inp.value || '').trim();
  if (!q) { toast('Type a genre, country, or decade to dig'); return; }
  if (!state.digMode) toggleDigMode(true);
  state.digCustomQuery = q;
  updateDigUI();
  if (goBtn) { goBtn.disabled = true; goBtn.textContent = '…'; }
  toast(`Digging live crate for “${q}”…`);
  try {
    const albums = await digLiveScene(q);
    if (!state.digMode || state.digCustomQuery !== q) return;
    if (!albums.length) {
      toast(`No vinyl crate found for “${q}” — try another artist, country, or genre`);
      return;
    }
    state.library = albums;
    state.shelfIndex = Math.min(1, Math.max(0, albums.length - 1));
    resetShelfSlotBindings();
    GL.shelfPos = state.shelfIndex; GL.shelfTarget = state.shelfIndex; GL.shelfVel = 0; requestRender(850);
    renderShelfUI(); onFocusedShelfChanged();
    hydrateDigNeighbors(state.shelfIndex);
    toast(`Loaded ${albums.length} records for “${q}”`);
  } finally {
    if (goBtn) { goBtn.disabled = false; goBtn.textContent = 'Dig'; }
  }
};

window.keepDigRecord = function () {
  const t = selectedTrack(); if (!t || !state.digMode) return;
  if (!Array.isArray(state.savedLibraryBackup)) state.savedLibraryBackup = [];
  const exists = state.savedLibraryBackup.some(x => x.uid === t.uid);
  if (!exists) {
    const cleanCopy = makeTrack(t);
    state.savedLibraryBackup.unshift(cleanCopy);
    const savedCol = state.savedCollectionBackup;
    if (savedCol && savedCol !== 'all') toggleTrackInCollection(cleanCopy.uid, savedCol, true);
    try { localStorage.setItem(KEYS.library, JSON.stringify(state.savedLibraryBackup.slice(0, 250))); } catch (e) {}
    toast(`Kept “${displayAlbumName(t.album) || t.title}” in your crate`);
  } else {
    toast('Already in your crate');
  }
};

/* ---------- Normalized Multi-Collection Crates Drawer & Detail Assignment ---------- */
function updateCrateSwitcherUI() {
  const lbl = $('crateNameLabel');
  if (lbl) lbl.textContent = getActiveCollectionName();
  updateSearchTargetColDropdown();
}

function updateSearchTargetColDropdown() {
  const sel = $('searchTargetCol');
  if (!sel) return;
  if (!state.collections.length) {
    sel.classList.add('hidden');
    state.searchTargetCol = 'all';
    return;
  }
  sel.classList.remove('hidden');
  const opts = [
    `<option value="all">Add to: All Records</option>`,
    `<option value="favorites">Add to: Favorites</option>`,
    ...state.collections.map(c => `<option value="${escAttr(c.id)}">Add to: ${escHtml(c.name)}</option>`),
  ];
  sel.innerHTML = opts.join('');
  const valid = state.searchTargetCol === 'all' || state.searchTargetCol === 'favorites'
    || state.collections.some(c => c.id === state.searchTargetCol);
  if (!valid) state.searchTargetCol = 'all';
  sel.value = state.searchTargetCol;
}

window.toggleCollectionsDrawer = function (forceOpen) {
  const scrim = $('collectionsScrim'); if (!scrim) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : !scrim.classList.contains('open');
  if (open) {
    renderCollectionsDrawer();
    scrim.classList.add('open');
  } else {
    scrim.classList.remove('open');
    requestRender(450);
  }
};

function renderCollectionsDrawer() {
  const host = $('collectionsList'); if (!host) return;
  const activeId = (state.digMode || state.sharedCrateActive) ? '' : state.activeCollectionId;
  const rows = [
    { id: 'all', name: 'All Records', count: getCollectionCount('all'), system: true },
    { id: 'favorites', name: 'Favorites', count: getCollectionCount('favorites'), system: true },
    ...state.collections.map(c => ({ id: c.id, name: c.name, count: getCollectionCount(c.id), system: false })),
  ];
  host.innerHTML = rows.map(r => {
    const isAct = activeId === r.id;
    const acts = r.system ? '' : `
      <div class="col-row-acts" onclick="event.stopPropagation()">
        <button class="col-act-btn" onclick="renameCollectionPrompt('${escAttr(r.id)}')" title="Rename collection" aria-label="Rename">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
        </button>
        <button class="col-act-btn danger" onclick="deleteCollectionAction('${escAttr(r.id)}')" title="Delete collection" aria-label="Delete">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
        </button>
      </div>`;
    return `<div class="col-row ${isAct ? 'active' : ''}" onclick="switchCollection('${escAttr(r.id)}')">
      <div class="col-row-main">
        <span class="col-row-name">${escHtml(r.name)}</span>
        <span class="col-row-count">${r.count}</span>
      </div>
      ${acts}
    </div>`;
  }).join('');
}

window.switchCollection = function (id) {
  if (state.digMode) toggleDigMode(false);
  if (state.sharedCrateActive) exitSharedCrate();
  state.activeCollectionId = id || 'all';
  state.shelfIndex = 0;
  GL.shelfPos = 0; GL.shelfTarget = 0; GL.shelfVel = 0;
  resetShelfSlotBindings();
  saveCollections(); saveSession();
  toggleCollectionsDrawer(false);
  renderShelfUI(); onFocusedShelfChanged();
  requestRender(650);
  toast(`Switched to ${getActiveCollectionName()}`);
};

window.createCollectionFromDrawer = function () {
  const inp = $('newCollectionInput'); if (!inp) return;
  const col = createCollection(inp.value);
  if (!col) return;
  inp.value = '';
  renderCollectionsDrawer();
  updateCrateSwitcherUI();
  toast(`Created collection “${col.name}”`);
};

window.renameCollectionPrompt = function (id) {
  const existing = state.collections.find(c => c.id === id); if (!existing) return;
  const next = window.prompt('Rename collection:', existing.name);
  if (!next || !next.trim()) return;
  if (renameCollection(id, next)) {
    renderCollectionsDrawer();
    updateCrateSwitcherUI();
    if (state.view === 'detail') renderDetailCollectionsMenu();
    toast(`Renamed to “${next.trim()}”`);
  }
};

window.deleteCollectionAction = function (id) {
  const existing = state.collections.find(c => c.id === id); if (!existing) return;
  const wasActive = state.activeCollectionId === id;
  if (deleteCollection(id)) {
    renderCollectionsDrawer();
    updateCrateSwitcherUI();
    if (wasActive) {
      state.shelfIndex = 0; GL.shelfPos = 0; GL.shelfTarget = 0; GL.shelfVel = 0;
      resetShelfSlotBindings(); renderShelfUI(); onFocusedShelfChanged(); requestRender(650);
    }
    if (state.view === 'detail') renderDetailCollectionsMenu();
    toast(`Deleted “${existing.name}”`);
  }
};

function updateDetailColBtnBadge() {
  const t = selectedTrack();
  const lbl = $('dtColBtnLabel'), btn = $('dtColBtn');
  if (!lbl || !btn) return;
  if (!t) { lbl.textContent = 'Collections'; btn.classList.remove('active'); return; }
  const cols = getCollectionsForTrack(t.uid);
  lbl.textContent = cols.length ? `Collections (${cols.length})` : 'Collections';
  btn.classList.toggle('active', cols.length > 0);
}

window.toggleDetailCollectionsMenu = function (forceOpen) {
  const menu = $('dtColMenu'); if (!menu) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : menu.classList.contains('hidden');
  if (open) {
    renderDetailCollectionsMenu();
    menu.classList.remove('hidden');
  } else {
    menu.classList.add('hidden');
  }
};

function renderDetailCollectionsMenu() {
  const menu = $('dtColMenu'), t = selectedTrack();
  if (!menu || !t) return;
  const favOn = isLiked(t.uid);
  const chips = [
    `<button class="dt-col-chip ${favOn ? 'on' : ''}" onclick="toggleCurrentTrackCollection('favorites')">${favOn ? '✓ ' : '+ '}Favorites</button>`,
    ...state.collections.map(c => {
      const on = isTrackInCollection(t.uid, c.id);
      return `<button class="dt-col-chip ${on ? 'on' : ''}" onclick="toggleCurrentTrackCollection('${escAttr(c.id)}')">${on ? '✓ ' : '+ '}${escHtml(c.name)}</button>`;
    }),
  ].join('');
  menu.innerHTML = `
    <div style="font-size:10.5px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:var(--ink-3);">Assign to Collections</div>
    <div class="dt-col-chips">${chips}</div>
    <form class="dt-col-quick-form" onsubmit="event.preventDefault(); createAndAssignCollection();">
      <input id="dtNewColInput" class="dt-col-quick-input" type="text" maxlength="36" placeholder="+ Create & add to new collection…" />
      <button type="submit" class="ver-act-btn active" style="height:34px; padding:0 12px;">Add</button>
    </form>`;
  updateDetailColBtnBadge();
}

window.toggleCurrentTrackCollection = function (colId) {
  const t = selectedTrack(); if (!t) return;
  const added = toggleTrackInCollection(t.uid, colId);
  renderDetailCollectionsMenu();
  if (colId === 'favorites') paintDetailMeta();
  const colName = colId === 'favorites' ? 'Favorites' : ((state.collections.find(c => c.id === colId) || {}).name || 'Collection');
  toast(added ? `Added to “${colName}”` : `Removed from “${colName}”`);
};

window.createAndAssignCollection = function () {
  const inp = $('dtNewColInput'), t = selectedTrack();
  if (!inp || !t) return;
  const col = createCollection(inp.value);
  if (!col) return;
  toggleTrackInCollection(t.uid, col.id, true);
  renderDetailCollectionsMenu();
  updateCrateSwitcherUI();
  toast(`Created & added to “${col.name}”`);
};

/* Refresh Archive button in Detail view: clears mbCache + tracklist and re-fetches cleanly */
window.refreshCurrentArchive = function () {
  const t = selectedTrack(); if (!t) return;
  invalidateTrackSleeveCache(t.uid);
  GL.activeVinylKey = '';
  GL.activeInsertKey = '';
  refreshTrackArchive(t);
  paintDetailMeta();
  paintDetailPressingUI();
  updateInsertStepperUI();
  requestRender(650);
  toast('Refreshing archive pressings & scans…');
};

/* Shareable 3D Crate URL (#crate=<base64url JSON>) */
function encodeCrateHash(tracks) {
  const payload = tracks.slice(0, 24).map(t => ({ t: t.title, a: t.artist, al: t.album || '', y: t.ytId || '' }));
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeCrateHash(hashStrRaw) {
  try {
    const m = String(hashStrRaw || '').match(/crate=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const arr = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(arr) || !arr.length) return null;
    return arr.slice(0, 24).filter(x => x && x.t && x.a).map(x => makeTrack({ title: x.t, artist: x.a, album: x.al || '', ytId: x.y || '', isOfficial: true }));
  } catch (e) { return null; }
}
window.shareCrateUrl = async function () {
  const tracks = getActiveShelfTracks();
  if (!tracks.length) { toast('This crate is empty'); return; }
  const encoded = encodeCrateHash(tracks);
  const url = `${window.location.origin}${window.location.pathname}#crate=${encoded}`;
  try { window.history.replaceState(null, '', '#crate=' + encoded); } catch (e) {}
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
      toast('3D Crate link copied to clipboard!');
      return;
    }
  } catch (e) {}
  toast('Crate URL updated in address bar — ready to share!');
};
window.saveSharedCrateToMine = function () {
  if (!state.sharedCrateActive) return;
  state.sharedCrateActive = false;
  state.savedLibraryBackup = null;
  const b = $('sharedBannerWrap'); if (b) b.classList.add('hidden');
  try { window.history.replaceState(null, '', window.location.pathname); } catch (e) {}
  saveLibrary();
  updateCrateSwitcherUI();
  toast('Saved shared crate as your collection!');
};
window.exitSharedCrate = function () {
  if (!state.sharedCrateActive) return;
  state.sharedCrateActive = false;
  const b = $('sharedBannerWrap'); if (b) b.classList.add('hidden');
  try { window.history.replaceState(null, '', window.location.pathname); } catch (e) {}
  if (Array.isArray(state.savedLibraryBackup) && state.savedLibraryBackup.length) {
    state.library = state.savedLibraryBackup;
    state.savedLibraryBackup = null;
    state.shelfIndex = 0; GL.shelfPos = 0; GL.shelfTarget = 0;
    resetShelfSlotBindings();
    renderShelfUI(); onFocusedShelfChanged();
  } else { hydrate(); }
};

function showView(name) {
  const prev = state.view;
  state.view = name;
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  GL.tiltTargetX = 0; GL.tiltTargetY = 0;
  clearTimeout(GL.detailHiResTimer);
  clearTimeout(GL.deferredFlushTimer);
  GL.pendingHiResUpgrade = false;
  if (name !== 'detail') {
    GL.detailHiResReady = false;
    GL.detailScrollTop = 0;
    const cm = $('dtColMenu'); if (cm) cm.classList.add('hidden');
    if (state.inspectFullScreen) toggleInspectFullScreen(false, true);
    if (state.anatomyOpen) toggleAnatomy(false);
    if (state.compareActive) toggleCompareMode(false);
    if (GL.compareVinylGroup) GL.compareVinylGroup.visible = false;
  }
  [['shelf', 'shelfView', 'bdShelf'], ['detail', 'detailView', 'bdDetail'], ['player', 'playerView', 'bdPlayer']].forEach(([n, vid, bdid]) => {
    $(vid).classList.toggle('hide', n !== name);
    $(bdid).classList.toggle('active', n === name);
  });

  const centerSlotIdx = Math.floor(MAX_COVER_SLOTS / 2);
  if (name === 'detail') {
    toggleInspectFullScreen(false, true);
    state.insertIndex = 0;
    state.compareActive = false;
    state.compareBIdx = 0;
    if (GL.compareVinylGroup) GL.compareVinylGroup.visible = false;
    GL.detailScrollTop = 0;
    GL.detailHiResReady = false; // Defer 1024px label & jacket upgrade by 180ms (or until drag ends)!
    setInspectMode('front', true);
    if (prev === 'shelf' && GL.ready && GL.sleeves[centerSlotIdx]) {
      const s = GL.sleeves[centerSlotIdx].group;
      GL.pkgPivot.x = s.position.x; GL.pkgPivot.y = s.position.y; GL.pkgPivot.z = s.position.z; GL.pkgPivot.scale = s.scale.x;
      GL.detailSleevePose.x = s.position.x; GL.detailSleevePose.y = s.position.y; GL.detailSleevePose.z = s.position.z;
      GL.detailSleevePose.rx = s.rotation.x; GL.detailSleevePose.ry = s.rotation.y; GL.detailSleevePose.baseRy = s.rotation.y;
      GL.detailSleevePose.scale = s.scale.x;
      GL.pullOutProgress = 0.0;
    }
    requestDetailHiResUpgrade(180);
  }

  const active = activeTrackForVisual();
  if (active) {
    applyVinylTextures(active, false);
    applyInsertTextures(active);
    enqueueRealVinylLookup(active, true, name === 'detail');
  }
  measureCachedRects();
  requestAnimationFrame(measureCachedRects);
  requestRender(900);
  updateAnatomyButtons();
  if (name !== 'detail') updateAnatomyHotspots();
  updateInsertStepperUI();
  updateCompareHudUI();
  updateDigUI();
  updateCrateSwitcherUI();
  updateMiniDock(); syncOverlay(); Foley.syncCrackle();
}

function updateAmbientGlow() {
  // Removed artificial circular eclipse halo on shelf per design direction for natural gallery lighting.
}

function paintFsMeta() {
  const t = selectedTrack(); if (!t) return;
  const spec = resolveVinylSpec(t);
  const ft = $('fsTitle'), fs = $('fsSub'), fz = $('fsZoomVal');
  if (ft) ft.textContent = `${t.artist || ''} — ${displayAlbumName(t.album || t.title)}`;
  if (fs) {
    const modeName = state.compareActive ? 'SIDE-BY-SIDE 3D COMPARE' : (GL.inspectMode === 'inside' ? 'INNER SLEEVE · 360°' : GL.inspectMode === 'vinyl' ? 'VINYL DISC · 360°' : GL.inspectMode === 'back' ? 'BACK JACKET · 360°' : 'FRONT PACKAGE · 360°');
    fs.textContent = `${spec.label.toUpperCase()}  ·  ${modeName}`;
  }
  if (fz) fz.textContent = `${GL.fsZoomTarget.toFixed(1)}×`;
}

window.toggleInspectFullScreen = function (open, instant = false) {
  const next = typeof open === 'boolean' ? open : !state.inspectFullScreen;
  state.inspectFullScreen = (state.view === 'detail') && next;
  document.body.classList.toggle('inspect-fs', state.inspectFullScreen);
  const hud = $('fsInspectHud');
  if (hud) hud.setAttribute('aria-hidden', state.inspectFullScreen ? 'false' : 'true');
  GL.fsZoomTarget = 1.0;
  if (instant) { GL.fsBlend = state.inspectFullScreen ? 1.0 : 0.0; GL.fsZoom = 1.0; }
  paintFsMeta();
  updateAnatomyButtons();
  updateInsertStepperUI();
  requestRender(850);
  updateCompareHudUI();
  requestRender(750);
};

window.adjustInspectZoom = function (delta) {
  GL.fsZoomTarget = clamp(Math.round((GL.fsZoomTarget + delta) * 20) / 20, 0.75, 2.25);
  const fz = $('fsZoomVal');
  if (fz) fz.textContent = `${GL.fsZoomTarget.toFixed(1)}×`;
  requestRender(650);
};

function normalizeAnglePi(a) {
  const twoPi = Math.PI * 2;
  let r = ((a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return r;
}

window.setInspectMode = function (mode, instant = false) {
  const prevMode = GL.inspectMode;
  const valid = (mode === 'back' || mode === 'inside' || mode === 'vinyl') ? mode : 'front';
  const sameSolo = !instant && prevMode === valid && (valid === 'inside' || valid === 'vinyl');
  clearTimeout(GL.detailHiResTimer);
  if (state.compareActive && valid === 'inside') toggleCompareMode(false);
  GL.inspectMode = valid;
  ['Front', 'Back', 'Inside', 'Vinyl'].forEach(k => {
    const active = k.toLowerCase() === valid;
    const b1 = $('dtMode' + k), b2 = $('fsMode' + k);
    if (b1) b1.classList.toggle('active', active);
    if (b2) b2.classList.toggle('active', active);
  });
  if (!instant && valid === 'inside' && prevMode !== 'inside') {
    Foley.sleeveSlide();
    GL.gatefoldOpen = 0; // Start slightly folded (±0.55 rad) and smoothly unfold open!
  }
  if (valid === 'inside' && state.anatomyOpen) toggleAnatomy(false);
  if (prevMode !== valid && state.anatomyPin >= 0) closeAnatomyCard();

  // Normalize current orbitY into [-π, π] before choosing next target so rapid mode switches NEVER spin multiple revolutions!
  GL.orbitY = normalizeAnglePi(GL.orbitY);
  if (sameSolo) {
    const curNorm = normalizeAnglePi(GL.orbitTargetY);
    GL.orbitTargetY = Math.abs(curNorm) > Math.PI * 0.5 ? 0 : Math.PI;
    GL.orbitTargetX = 0;
  } else if (valid === 'front') {
    GL.orbitTargetY = 0;
    GL.orbitTargetX = 0;
  } else if (valid === 'back') {
    GL.orbitTargetY = Math.PI;
    GL.orbitTargetX = 0;
  } else if (valid === 'inside' || valid === 'vinyl') {
    GL.orbitTargetY = 0;
    GL.orbitTargetX = 0;
  }
  if (instant) {
    GL.orbitY = GL.orbitTargetY;
    GL.orbitX = GL.orbitTargetX;
    GL.insertSlide = valid === 'inside' ? 1.0 : 0.0;
    GL.vinylFocus  = valid === 'vinyl'  ? 1.0 : 0.0;
  }
  if (!GL.detailHiResReady && !instant && state.view === 'detail' && valid !== 'inside') {
    requestDetailHiResUpgrade(140);
  }
  const hint = $('dtOrbitHint');
  if (hint) {
    if (valid === 'inside') hint.textContent = 'DRAG INNER SLEEVE / GATEFOLD TO ROTATE 360° · TAP INSIDE AGAIN TO FLIP';
    else if (valid === 'vinyl') hint.textContent = 'DRAG VINYL TO INSPECT 360° · TAP ANATOMY OR COMPARE';
    else hint.textContent = 'DRAG RECORD TO ROTATE 360° · TAP ANATOMY OR EXPAND';
  }
  paintFsMeta();
  updateAnatomyButtons();
  updateInsertStepperUI();
  requestRender(850);
  const t = selectedTrack();
  if (t && valid === 'inside') { applyInsertTextures(t); fetchAlbumTracklist(t); }
  if (t && (valid === 'back' || valid === 'vinyl')) { applyVinylTextures(t); fetchAlbumTracklist(t); }
};

window.backToShelf = function () { showView('shelf'); renderShelfUI(); };
window.openDetail = function () {
  const t = selectedTrack(); if (!t) return;
  Foley.sleeveSlide();
  const sc = $('dtScroll'); if (sc) sc.scrollTop = 0;
  $('dtHead').classList.remove('scrolled');
  paintDetail(); showView('detail');
};
window.openDetailFromPlayer = function () {
  const cur = getCurrentTrack();
  const shelf = getActiveShelfTracks();
  if (cur) { const idx = shelf.findIndex(t => t.uid === cur.uid); if (idx >= 0) { state.shelfIndex = idx; GL.shelfTarget = idx; GL.shelfPos = idx; } }
  openDetail();
};
window.gotoPlayer = function () { if (state.view !== 'player') state.prevViewBeforePlayer = state.view; paintPlayer(); showView('player'); };
window.backFromPlayer = function () { if (state.prevViewBeforePlayer === 'detail') openDetail(); else backToShelf(); };
window.playFromDetail = function () {
  const t = selectedTrack(); if (!t) return;
  const shelf = getActiveShelfTracks();
  const i = shelf.findIndex(x => x.uid === t.uid);
  playQueue(shelf.slice(), Math.max(0, i));
};

/* ==========================================================================
   12. VIEW 1: SHELF UI & INTERACTIONS
   ========================================================================== */
function renderShelfUI() {
  const empty = $('shelfEmpty'), dock = $('shelfDock');
  const shelf = getActiveShelfTracks();
  updateCrateSwitcherUI();
  if (shelf.length === 0) {
    empty.classList.remove('hidden'); dock.style.opacity = '0'; $('shelfCounter').textContent = '00 / 00';
    const isFiltered = !state.digMode && !state.sharedCrateActive && state.activeCollectionId !== 'all';
    const colTitle = isFiltered ? `“${escHtml(getActiveCollectionName())}” is empty` : 'Your crate is empty';
    const colDesc = isFiltered
      ? 'Tag records into this collection from Detail view, or search catalog to add directly here.'
      : 'Search any album worldwide or paste a YouTube link to add it to your shelf.';
    const altBtn = isFiltered ? `<button class="btn-ghost" onclick="switchCollection('all')">View All Records</button>` : '';
    empty.innerHTML = `<div style="font-weight:700; font-size:24px; color:var(--ink);">${colTitle}</div><div style="font-size:14px; color:var(--ink-2); max-width:300px; line-height:1.6;">${colDesc}</div><div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center;"><button class="btn-primary" onclick="openAddSheet()">Search Catalog</button>${altBtn}</div>`;
    return;
  }
  empty.classList.add('hidden'); dock.style.opacity = '1';
  state.shelfIndex = clamp(state.shelfIndex, 0, shelf.length - 1);
  updateShelfMeta(); updateShuffleBtn();
}

function updateShelfMeta() {
  const shelf = getActiveShelfTracks();
  const cur = shelf[state.shelfIndex]; if (!cur) return;
  const total = shelf.length;
  updateCrateSwitcherUI();
  $('shelfCounter').textContent = `${String(state.shelfIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  const cleanAlbum = displayAlbumName(cur.album);
  $('shelfTitle').textContent = cleanAlbum || cur.title;
  $('shelfArtist').textContent = cleanAlbum && cleanAlbum.toLowerCase() !== cur.title.toLowerCase() ? `${cur.artist} · ${cur.title}` : cur.artist;

  const spec = resolveVinylSpec(cur);
  const catSuffix = spec.catno ? ` · ${spec.catno}` : '';
  $('shelfPressingText').textContent = `${spec.label}${catSuffix}`.toUpperCase();
  $('shelfSwatch').style.background = swatchStyleFor(spec);

  const dotsEl = $('shelfDots');
  const maxDots = Math.min(total, 11);
  let start = total > maxDots ? clamp(state.shelfIndex - Math.floor(maxDots / 2), 0, total - maxDots) : 0;
  dotsEl.innerHTML = Array.from({ length: maxDots }, (_, k) => {
    const idx = start + k;
    return `<button class="shelf-dot ${idx === state.shelfIndex ? 'active' : ''}" onclick="jumpShelf(${idx})" aria-label="Record ${idx + 1}"></button>`;
  }).join('');
}

function onFocusedShelfChanged() {
  const shelf = getActiveShelfTracks();
  const cur = shelf[state.shelfIndex]; if (!cur) return;
  if (state.hydrated && state.view === 'shelf') Foley.shelfTick();
  updateShelfMeta(); applyVinylTextures(cur); updateAmbientGlow(cur);
  if (state.digMode) hydrateDigNeighbors(state.shelfIndex);
  else enqueueRealVinylLookup(cur, true);
  saveSession();
}

window.stepShelf = function (delta) {
  const shelf = getActiveShelfTracks();
  if (!shelf.length) return;
  const nxt = clamp(GL.shelfTarget + delta, 0, shelf.length - 1);
  GL.shelfTarget = nxt; GL.shelfVel = 0; requestRender(750);
  if (nxt !== state.shelfIndex) { state.shelfIndex = nxt; onFocusedShelfChanged(); }
};
window.jumpShelf = function (idx) {
  const shelf = getActiveShelfTracks();
  if (!shelf.length) return;
  const nxt = clamp(idx, 0, shelf.length - 1);
  GL.shelfTarget = nxt; GL.shelfVel = 0; requestRender(750);
  if (nxt !== state.shelfIndex) { state.shelfIndex = nxt; onFocusedShelfChanged(); }
};

function bindShelfInteractions() {
  const stage = $('shelfStage');
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const centerSlotIdx = Math.floor(MAX_COVER_SLOTS / 2);
  let downX = 0, downY = 0, lastX = 0, lastT = 0, moved = false, dragging = false;

  const pickShelfHit = (clientX, clientY) => {
    if (!GL.ready) return null;
    const shelf = getActiveShelfTracks();
    ndc.x = (clientX / GL.width) * 2 - 1; ndc.y = -(clientY / GL.height) * 2 + 1;
    raycaster.setFromCamera(ndc, GL.camera);
    const meshes = GL.sleeves.filter(s => s.group.visible).map(s => s.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return null;
    const slotIdx = GL.sleeves.findIndex(s => s.mesh === hits[0].object);
    if (slotIdx < 0) return null;
    const centerIdx = clamp(Math.round(GL.shelfPos), 0, Math.max(0, shelf.length - 1));
    const libIdx = centerIdx + (slotIdx - centerSlotIdx);
    return libIdx === state.shelfIndex ? { type: 'center', idx: libIdx } : { type: 'side', idx: libIdx };
  };

  stage.addEventListener('pointerdown', e => {
    const shelf = getActiveShelfTracks();
    if (state.view !== 'shelf' || !shelf.length) return;
    dragging = true; moved = false; GL.isDraggingShelf = true; GL.shelfVel = 0;
    setDynamicDprActive(true); requestRender(600);
    downX = lastX = e.clientX; downY = e.clientY; lastT = performance.now();
    stage.classList.add('dragging');
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
  });

  stage.addEventListener('pointermove', e => {
    if (state.view !== 'shelf') return;
    if (!dragging) {
      const r = GL.rects.shelf || stage.getBoundingClientRect();
      GL.tiltTargetY = clamp((((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1) * 0.65, -0.7, 0.7);
      GL.tiltTargetX = clamp((((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1) * 0.55, -0.6, 0.6);
      requestRender(450);
      return;
    }
    const dx = e.clientX - lastX;
    if (Math.abs(e.clientX - downX) > 7 || Math.abs(e.clientY - downY) > 7) moved = true;
    const now = performance.now(), dt = Math.max(0.004, (now - lastT) / 1000);
    lastX = e.clientX; lastT = now;

    const shelf = getActiveShelfTracks();
    const pxPerAlbum = Math.max(58, Math.min(120, window.innerWidth * 0.15));
    const stepDelta = -dx / pxPerAlbum;
    const maxIdx = Math.max(0, shelf.length - 1);
    const resist = (GL.shelfPos < 0 || GL.shelfPos > maxIdx) ? 0.3 : 1.0;
    GL.shelfPos += stepDelta * resist;
    GL.shelfVel = lerp(GL.shelfVel, (stepDelta / dt) * 0.6, 0.45);
    GL.shelfTarget = clamp(Math.round(GL.shelfPos), 0, maxIdx); requestRender(650);
    if (GL.shelfTarget !== state.shelfIndex) { state.shelfIndex = GL.shelfTarget; onFocusedShelfChanged(); }
  });

  const endDrag = e => {
    if (!dragging) return;
    dragging = false; GL.isDraggingShelf = false; stage.classList.remove('dragging');
    setDynamicDprActive(false); flushDeferredTextureUploads(120); requestRender(850);
    const shelf = getActiveShelfTracks();
    const maxIdx = Math.max(0, shelf.length - 1);
    if (!moved && e && Number.isFinite(e.clientX)) {
      GL.shelfVel = 0;
      const hit = pickShelfHit(e.clientX, e.clientY);
      if (hit && hit.type === 'side') jumpShelf(hit.idx);
      else openDetail();
    } else {
      GL.shelfTarget = clamp(Math.round(GL.shelfPos + GL.shelfVel * 0.2), 0, maxIdx);
      if (Math.abs(GL.shelfVel) < 0.7) GL.shelfVel = 0;
    }
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', () => { if (!dragging) { GL.tiltTargetX = 0; GL.tiltTargetY = 0; requestRender(500); } });

  let wheelAccum = 0, wheelReset = null;
  stage.addEventListener('wheel', e => {
    const shelf = getActiveShelfTracks();
    if (state.view !== 'shelf' || !shelf.length) return;
    e.preventDefault();
    wheelAccum += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    clearTimeout(wheelReset); wheelReset = setTimeout(() => { wheelAccum = 0; }, 160);
    if (Math.abs(wheelAccum) >= 44) { stepShelf(wheelAccum > 0 ? 1 : -1); wheelAccum = 0; }
  }, { passive: false });
}

/* ==========================================================================
   13. VIEW 2: DETAIL PAGE
   ========================================================================== */
function paintDetail() {
  const t = selectedTrack(); if (!t) return;
  const bdPhoto = $('bdDetailPhoto');
  bdPhoto.classList.add('is-fallback');
  bdPhoto.style.backgroundImage = t.artwork ? `url("${t.artwork}")` : 'none';
  bdPhoto.style.backgroundPosition = '50% 22%';
  bdPhoto.style.transform = 'translate3d(0, 0, 0) scale(1.16)';

  const am = $('dtArtistMedia');
  if (am) {
    am.style.backgroundImage = t.artwork ? `url("${t.artwork}")` : 'none';
    am.style.backgroundPosition = '50% 22%';
  }
  const ae = $('dtArtistEyebrow'), an = $('dtArtistCardName');
  if (ae) ae.textContent = t.genre ? `ARTIST · ${t.genre.toUpperCase()}` : 'ARTIST';
  if (an) an.textContent = t.artist || 'Artist';

  const cm = $('dtColMenu'); if (cm) cm.classList.add('hidden');
  $('dtHeadTitle').textContent = displayAlbumName(t.album) || t.title;
  paintDetailMeta(); paintDetailPressingUI(); applyVinylTextures(t, false); applyInsertTextures(t);

  $('dtAlbumDesc').innerHTML = `<div class="dt-skeleton" style="width:94%"></div><div class="dt-skeleton" style="width:98%"></div><div class="dt-skeleton" style="width:72%"></div>`;
  $('dtArtistDesc').innerHTML = `<div class="dt-skeleton" style="width:88%"></div><div class="dt-skeleton" style="width:92%"></div>`;
  $('dtCredit').innerHTML = '';

  upgradeMeta(t, false);
  enqueueRealVinylLookup(t, true, true);
  fetchAlbumTracklist(t);
  loadDescriptions(t);
}

function paintDetailMeta() {
  const t = selectedTrack(); if (!t) return;
  $('dtArtistName').textContent = t.artist;
  $('dtTrackName').textContent = t.title;
  const subBits = [];
  if (t.album) subBits.push(displayAlbumName(t.album));
  if (t.releaseYear) subBits.push(t.releaseYear);
  if (t.genre) subBits.push(t.genre);
  $('dtAlbumSub').textContent = subBits.join(' · ');

  const liked = isLiked(t.uid);
  $('dtLike').classList.toggle('liked', liked); $('dtLike').innerHTML = liked ? HEART_FILL_SVG : HEART_SVG;
  $('dtLikeTop').classList.toggle('liked', liked); $('dtLikeTop').innerHTML = liked ? HEART_FILL_SVG : HEART_SVG;
  updateDetailColBtnBadge();

  const spec = resolveVinylSpec(t);
  const fmt = spec.style === 'water' ? '12" Liquid-Filled LP'
            : (spec.style === 'glitter' ? '12" Translucent Glitter LP' : '33⅓ RPM · 12" LP (180g)');
  const facts = [['Pressing', spec.label], ['Format', fmt]];
  if (spec.recordLabel) facts.push(['Label', spec.recordLabel]);
  if (spec.catno) facts.push(['Catalog No.', spec.catno]);
  if (t.releaseDate || t.releaseYear) facts.push(['Released', t.releaseDate || t.releaseYear]);
  if (t.genre) facts.push(['Genre', t.genre]);

  $('dtFacts').innerHTML = facts.map(([k, v]) => `<div class="dt-fact"><div class="k">${escHtml(k)}</div><div class="v">${escHtml(v)}</div></div>`).join('');
}

function paintDetailPressingUI() {
  const t = selectedTrack(); if (!t) return;
  const activeSpec = resolveVinylSpec(t);
  const pal = getTrackPalette(t);

  const catSuffix = activeSpec.catno ? ` · ${activeSpec.catno}` : '';
  $('dtPressingLabel').textContent = `${activeSpec.label}${catSuffix}`.toUpperCase();
  $('dtSwatch').style.background = swatchStyleFor(activeSpec);

  // Real-World Pressing Versions Picker (#dtVersionsStrip)
  const verStrip = $('dtVersionsStrip');
  const verHeading = $('dtVersionsHeading');
  const photoReset = $('dtPhotoResetBtn');
  const isPhoto = Boolean(t.capturedSet && t.capturedSet.isPhotoSample);
  if (photoReset) photoReset.classList.toggle('hidden', !isPhoto);

  if (verStrip) {
    const chosenId = (state.selectedVersions && state.selectedVersions[t.uid]) || 'flagship';
    const versions = Array.isArray(t.versions) ? t.versions : [];
    const real = findRealPressing(t);
    const cards = [];

    // Photo-sampled copy card (shown first when active)
    if (isPhoto) {
      cards.push(`<button class="version-card active" onclick="triggerVinylPhotoPicker()">
        <div class="ver-top"><span class="pressing-dot" style="background:${swatchStyleFor(activeSpec)};"></span><span class="ver-name">${escHtml(activeSpec.label)}</span></div>
        <div class="ver-meta">Sampled from your photo · Tap to rescan</div>
      </button>`);
    }

    // Card 0: Flagship / Default real pressing (without version override)
    const prevSel = state.selectedVersions[t.uid];
    const prevCap = t.capturedSet;
    delete state.selectedVersions[t.uid];
    t.capturedSet = null;
    const flagshipSpec = resolveVinylSpec(t);
    if (prevSel) state.selectedVersions[t.uid] = prevSel;
    t.capturedSet = prevCap;

    const flagshipMeta = [flagshipSpec.recordLabel, flagshipSpec.catno].filter(Boolean).join(' · ') || (real ? 'Flagship Edition' : 'Primary Archive Pressing');
    const isFlagshipActive = !isPhoto && (!chosenId || chosenId === 'flagship');
    cards.push(`<button class="version-card ${isFlagshipActive ? 'active' : ''}" onclick="selectPressingVersion('flagship')">
      <div class="ver-top"><span class="pressing-dot" style="background:${swatchStyleFor(flagshipSpec)};"></span><span class="ver-name">${escHtml(flagshipSpec.label)}</span></div>
      <div class="ver-meta">${escHtml(flagshipMeta)}</div>
    </button>`);

    // Real MusicBrainz Vinyl Releases (up to 8 distinct pressings)
    versions.forEach(v => {
      const vSpec = resolveVinylSpec(t, v);
      const isActive = !isPhoto && chosenId === v.mbid;
      const headName = v.variant ? v.variant.label : (v.disambiguation || `${v.year || ''} ${v.country || ''} Vinyl`.trim() || '12" Vinyl Pressing');
      const subBits = [];
      if (v.year) subBits.push(v.year);
      if (v.country) subBits.push(v.country);
      if (v.label) subBits.push(v.label);
      if (v.catno) subBits.push(v.catno);
      cards.push(`<button class="version-card ${isActive ? 'active' : ''}" onclick="selectPressingVersion('${escAttr(v.mbid)}')">
        <div class="ver-top"><span class="pressing-dot" style="background:${swatchStyleFor(vSpec)};"></span><span class="ver-name">${escHtml(headName)}</span></div>
        <div class="ver-meta">${escHtml(subBits.join(' · ') || '12" LP Pressing')}</div>
      </button>`);
    });

    if (!versions.length && !t.mbChecked) {
      cards.push(`<div class="version-card" style="opacity:0.62; pointer-events:none;">
        <div class="ver-top"><span class="pressing-dot" style="background:#3a3a42;"></span><span class="ver-name">Scanning pressings…</span></div>
        <div class="ver-meta">Querying MusicBrainz &amp; CAA</div>
      </div>`);
    }

    verStrip.innerHTML = cards.join('');
    if (verHeading) {
      const baseTitle = versions.length ? `Pressing Versions (${versions.length + 1})` : 'Pressing Versions';
      verHeading.innerHTML = !t.mbChecked
        ? `${escHtml(baseTitle)}<span class="archive-pill">Checking archive…</span>`
        : escHtml(baseTitle);
    }
  }

  // Authentic physical ownership: HIDE synthetic customizer whenever a real-life pressing or archival disc scan exists!
  const customSec = $('dtCustomSec');
  if (customSec) customSec.classList.toggle('hidden', !activeSpec.canCustomize);
  if (!activeSpec.canCustomize) return;

  $('dtPressingStrip').innerHTML = CUSTOM_MODES.map(m => {
    const isOrig = m.id === 'original';
    const label = isOrig ? 'Original 180g Black' : m.short;
    const previewSpec = isOrig
      ? { style: 'black', primary: '#0c0c0f', secondary: pal.primary, accent: '#070709' }
      : { style: m.id, primary: m.id === 'water' ? '#c9d8dc' : pal.primary, secondary: pal.secondary, accent: pal.accent };
    return `<button class="pressing-pill ${m.id === activeSpec.modeId ? 'active' : ''}" onclick="setPressingCurrent('${m.id}')">
      <span class="pressing-dot" style="background:${swatchStyleFor(previewSpec)};"></span>
      <span>${escHtml(label)}</span>
    </button>`;
  }).join('');
}

window.selectPressingVersion = async function (mbid) {
  const t = selectedTrack(); if (!t) return;
  if (t.capturedSet && t.capturedSet.isPhotoSample) {
    t.capturedSet = null;
    delete state.capturedSets[t.uid];
    saveCapturedSets();
  }
  if (!mbid || mbid === 'flagship') delete state.selectedVersions[t.uid];
  else state.selectedVersions[t.uid] = mbid;
  saveSelectedVersions();

  state.insertIndex = 0;
  GL.reinsertAnim = 1.0; requestRender(850);
  Foley.sleeveSlide();
  invalidateTrackSleeveCache(t.uid);
  applyVinylTextures(t, true);
  applyInsertTextures(t, true);
  paintDetailPressingUI(); paintDetailMeta(); updateShelfMeta(); updateInsertStepperUI(); updateCompareHudUI(); paintFsMeta();
  toast(`Switched to ${resolveVinylSpec(t).label}`);

  // Lazily fetch real Cover Art Archive scans for the selected MusicBrainz pressing if not cached yet
  if (mbid && mbid !== 'flagship' && Array.isArray(t.versions)) {
    const ver = t.versions.find(v => v.mbid === mbid);
    if (ver && !ver.caa) {
      const caa = await fetchReleaseCaa(ver.mbid);
      if (caa) {
        ver.caa = caa;
        if (!ver.variant && caa.variantFromMedia) ver.variant = caa.variantFromMedia;
        if (selectedTrack()?.uid === t.uid && state.selectedVersions[t.uid] === mbid) {
          invalidateTrackSleeveCache(t.uid);
          applyVinylTextures(t, true);
          applyInsertTextures(t, true);
          paintDetailPressingUI(); paintDetailMeta(); updateShelfMeta(); updateInsertStepperUI(); updateCompareHudUI(); paintFsMeta();
        }
      }
    }
  }
};

/* Photo-to-Vinyl Sampler ("Customize from Photo") — samples wax color & radial variance locally */
window.triggerVinylPhotoPicker = function () {
  const inp = $('vinylPhotoInput');
  if (inp) { inp.value = ''; inp.click(); }
};
window.clearVinylPhotoSample = function () {
  const t = selectedTrack(); if (!t) return;
  t.capturedSet = null;
  delete state.capturedSets[t.uid];
  saveCapturedSets();
  GL.reinsertAnim = 1.0; requestRender(850);
  applyVinylTextures(t, true);
  paintDetailPressingUI(); paintDetailMeta(); updateShelfMeta(); updateCompareHudUI(); paintFsMeta();
  toast('Restored catalog pressing');
};
window.handleVinylPhotoUpload = function (ev) {
  const file = ev && ev.target && ev.target.files && ev.target.files[0];
  const t = selectedTrack();
  if (!file || !t) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      try {
        const S = 96, c = document.createElement('canvas'); c.width = c.height = S;
        const g = c.getContext('2d', { willReadFrequently: true });
        const side = Math.min(img.naturalWidth || S, img.naturalHeight || S);
        const sx = Math.floor(((img.naturalWidth || S) - side) / 2);
        const sy = Math.floor(((img.naturalHeight || S) - side) / 2);
        g.drawImage(img, sx, sy, side, side, 0, 0, S, S);
        const d = g.getImageData(0, 0, S, S).data;

        // Sample vinyl wax annulus (avoiding center label and outer background corners)
        const samples = [];
        const cx = S / 2, cy = S / 2, R = S / 2;
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const dist = Math.hypot(x - cx, y - cy) / R;
            if (dist < 0.38 || dist > 0.86) continue;
            const i = (y * S + x) * 4;
            const r = d[i], gr = d[i + 1], b = d[i + 2];
            const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
            const l = (max + min) / 510;
            const sat = max === min ? 0 : (max - min) / (l > 0.5 ? (510 - max - min) : (max + min));
            samples.push({ r, gr, b, l, sat, lum: 0.299 * r + 0.587 * gr + 0.114 * b });
          }
        }
        if (!samples.length) { toast('Could not sample wax from photo'); return; }

        // Compute primary median-ish average and secondary high-contrast accent cluster
        let sr = 0, sg = 0, sb = 0, sSat = 0, sLum = 0;
        samples.forEach(p => { sr += p.r; sg += p.gr; sb += p.b; sSat += p.sat; sLum += p.lum; });
        const n = samples.length;
        const mr = sr / n, mg = sg / n, mb = sb / n;
        const avgSat = sSat / n, avgLum = sLum / n;

        let varSum = 0, ar = 0, ag = 0, ab = 0, ac = 0;
        samples.forEach(p => {
          const diff = Math.hypot(p.r - mr, p.gr - mg, p.b - mb);
          varSum += diff;
          if (diff > 48) { ar += p.r; ag += p.gr; ab += p.b; ac++; }
        });
        const avgVar = varSum / n;
        const toHex = (r, gr, b) => '#' + [r, gr, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

        const primary = toHex(mr, mg, mb);
        const secondary = ac > 12 ? toHex(ar / ac, ag / ac, ab / ac) : toHex(mr * 1.22 + 16, mg * 1.22 + 16, mb * 1.22 + 16);
        const accent = toHex(mr * 0.65, mg * 0.65, mb * 0.65);

        let style = 'marble', translucency = 0.26, styleName = 'Marbled Vinyl';
        if (avgLum < 42 && avgSat < 0.18 && avgVar < 28) {
          style = 'black'; translucency = 0.0; styleName = '180g Black';
        } else if (avgVar > 44) {
          style = 'splatter'; translucency = 0.34; styleName = 'Splatter Wax';
        } else if (avgVar > 24) {
          style = 'marble'; translucency = 0.28; styleName = 'Swirl / Eco-Mix';
        } else if (avgLum > 168 && avgSat < 0.24) {
          style = 'translucent'; translucency = 0.62; styleName = 'Clear Translucent';
        } else {
          style = 'translucent'; translucency = 0.38; styleName = 'Colored Wax';
        }

        const captured = {
          isPhotoSample: true,
          style, primary, secondary, accent, translucency,
          label: `My Copy · ${styleName}`,
          sampledAt: Date.now(),
        };
        t.capturedSet = captured;
        state.capturedSets[t.uid] = captured;
        saveCapturedSets();
        GL.reinsertAnim = 1.0;
        Foley.sleeveSlide();
        applyVinylTextures(t, true);
        paintDetailPressingUI(); paintDetailMeta(); updateShelfMeta(); updateCompareHudUI(); paintFsMeta();
        toast(`Sampled your physical vinyl (${styleName})`);
      } catch (err) {
        toast('Could not process vinyl photo');
      }
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
};

window.setPressingCurrent = function (modeId) {
  const t = selectedTrack(); if (!t) return;
  if (!resolveVinylSpec(t).canCustomize) return;
  if (modeId === 'original') delete state.pressings[t.uid];
  else state.pressings[t.uid] = modeId;
  savePressings();
  GL.reinsertAnim = 1.0; requestRender(850);
  applyVinylTextures(t, true);
  applyInsertTextures(t, true);
  paintDetailPressingUI(); paintDetailMeta(); updateShelfMeta();
  toast(`Swapped to ${resolveVinylSpec(t).label}`);
};
window.cyclePressingCurrent = function () {
  const t = selectedTrack(); if (!t) return;
  if (!resolveVinylSpec(t).canCustomize) return;
  const cur = resolveVinylSpec(t).modeId;
  const idx = CUSTOM_MODES.findIndex(m => m.id === cur);
  setPressingCurrent(CUSTOM_MODES[(idx + 1) % CUSTOM_MODES.length].id);
};

function loadImageWithFocal(url) {
  return new Promise(resolve => {
    if (!url) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const done = val => { if (!settled) { settled = true; resolve(val); } };
    img.onload = async () => {
      const focal = await detectFocalPoint(img);
      done({ url, focal });
    };
    img.onerror = () => {
      // Retry without CORS so CSS background-image can still display even if canvas readback is blocked
      const img2 = new Image();
      img2.onload = () => done({ url, focal: { fx: 50, fy: 22 } });
      img2.onerror = () => done(null);
      img2.src = url;
    };
    img.src = url;
  });
}

async function loadDescriptions(t) {
  const token = ++state.wikiToken;
  const { cleanArtist } = cleanForMeta(t.title, t.artist);
  const albumName = t.album && t.album.toLowerCase() !== 'single' ? displayAlbumName(t.album) : '';
  const [album, artist, portrait] = await Promise.all([
    albumName ? wikiSummary(`${cleanArtist} ${albumName} album`) : Promise.resolve({ extract: '', url: '', image: '', title: '' }),
    cleanArtist ? wikiSummary(`${cleanArtist} musician band`, cleanArtist) : Promise.resolve({ extract: '', url: '', image: '', title: '' }),
    cleanArtist ? fetchArtistPortrait(cleanArtist) : Promise.resolve({ wideUrl: '', cardUrl: '', genre: '', bio: '', source: '' }),
  ]);
  if (token !== state.wikiToken || state.view !== 'detail') return;

  const wideUrl = portrait.wideUrl || artist.image || '';
  const cardUrl = portrait.cardUrl || wideUrl || t.artwork || '';

  if (wideUrl) {
    t.artistImageUrl = wideUrl;
    loadImageWithFocal(wideUrl).then(res => {
      if (!res || token !== state.wikiToken || state.view !== 'detail') return;
      const bdPhoto = $('bdDetailPhoto');
      if (bdPhoto) {
        bdPhoto.classList.remove('is-fallback');
        bdPhoto.style.backgroundImage = `url("${res.url}")`;
        bdPhoto.style.backgroundPosition = `${res.focal.fx}% ${res.focal.fy}%`;
        bdPhoto.style.transform = 'translate3d(0, 0, 0) scale(1.03)';
      }
      if (cardUrl === wideUrl) {
        const am = $('dtArtistMedia');
        if (am) {
          am.style.backgroundImage = `url("${res.url}")`;
          am.style.backgroundPosition = `${res.focal.fx}% ${res.focal.fy}%`;
        }
      }
    });
  }
  if (cardUrl && cardUrl !== wideUrl) {
    loadImageWithFocal(cardUrl).then(res => {
      if (!res || token !== state.wikiToken || state.view !== 'detail') return;
      const am = $('dtArtistMedia');
      if (am) {
        am.style.backgroundImage = `url("${res.url}")`;
        am.style.backgroundPosition = `${res.focal.fx}% ${res.focal.fy}%`;
      }
    });
  }

  const ae = $('dtArtistEyebrow'), an = $('dtArtistCardName');
  const artistGenre = portrait.genre || t.genre || '';
  if (ae) ae.textContent = artistGenre ? `ARTIST · ${artistGenre.toUpperCase()}` : 'ARTIST';
  if (an) an.textContent = t.artist || artist.title || 'Artist';

  if (album.extract) t.albumNotes = album.extract;
  if (wideUrl || album.extract) scheduleInsertTextureUpdate(t, true, 80);

  const credits = [];
  if (album.extract) { $('dtAlbumDesc').textContent = album.extract; if (album.url) credits.push(`<a href="${escAttr(album.url)}" target="_blank" rel="noopener">${escHtml(album.title || 'Album')}</a>`); }
  else $('dtAlbumDesc').innerHTML = `<span class="dt-prose muted">Liner notes unavailable${albumName ? ` for “${escHtml(albumName)}”` : ''}.</span>`;

  const bioText = artist.extract || portrait.bio || '';
  if (bioText) {
    $('dtArtistDesc').textContent = bioText.length > 620 ? bioText.slice(0, 616).trim() + '…' : bioText;
    if (artist.url) credits.push(`<a href="${escAttr(artist.url)}" target="_blank" rel="noopener">${escHtml(artist.title || 'Artist')}</a>`);
  } else {
    $('dtArtistDesc').innerHTML = `<span class="dt-prose muted">Artist biography unavailable.</span>`;
  }

  const portraitSrc = portrait.source ? `${portrait.source} & ` : '';
  $('dtCredit').innerHTML = credits.length
    ? `Artist portrait via ${portraitSrc}Wikipedia (${credits.join(' · ')}), CC BY-SA. Vinyl pressings via MusicBrainz & Cover Art Archive.`
    : `Metadata via ${portraitSrc}Wikipedia (CC BY-SA), MusicBrainz & Apple Music.`;
}

function bindDetailInteractions() {
  const scroll = $('dtScroll'), head = $('dtHead'), bdPhoto = $('bdDetailPhoto');
  const sheet = scroll ? scroll.querySelector('.dt-sheet') : null;
  scroll.addEventListener('scroll', () => {
    const y = scroll.scrollTop;
    GL.detailScrollTop = y;
    requestRender(450);
    head.classList.toggle('scrolled', y > 160);
    const scale = bdPhoto.classList.contains('is-fallback') ? 1.16 : 1.03;
    bdPhoto.style.transform = `translate3d(0, ${-Math.min(y * 0.28, 120)}px, 0) scale(${scale})`;
  }, { passive: true });
  if (sheet) {
    sheet.addEventListener('scroll', () => {
      if (!GL.isDualPane) return;
      head.classList.toggle('scrolled', sheet.scrollTop > 120);
    }, { passive: true });
  }

  const syncFrontBackHighlight = () => {
    if (GL.inspectMode === 'front' || GL.inspectMode === 'back') {
      const facingBack = Math.cos(GL.orbitTargetY) < 0;
      ['dtMode', 'fsMode'].forEach(pref => {
        const bf = $(pref + 'Front'), bb = $(pref + 'Back');
        if (bf) bf.classList.toggle('active', !facingBack);
        if (bb) bb.classList.toggle('active', facingBack);
      });
    }
  };

  const bindOrbitSurface = (el, isFullScreenSurface) => {
    if (!el) return;
    const pts = new Map();
    let inspecting = false, pendingTouch = false, axisLock = null;
    let sx = 0, sy = 0, startOrbitY = 0, startOrbitX = 0;
    let pinchDist0 = 0, pinchZoom0 = 1.0;

    el.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && isFullScreenSurface) {
        const [a, b] = Array.from(pts.values());
        pinchDist0 = Math.hypot(a.x - b.x, a.y - b.y);
        pinchZoom0 = GL.fsZoomTarget;
        inspecting = false; pendingTouch = false; axisLock = null;
        GL.isOrbiting = true; setDynamicDprActive(true); requestRender(600);
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
      sx = e.clientX; sy = e.clientY;
      startOrbitY = GL.orbitTargetY; startOrbitX = GL.orbitTargetX;
      GL.tiltTargetX = 0; GL.tiltTargetY = 0;

      // Axis-Locked Touch Orbit vs. Scroll in inline Detail preview (#dtPreviewSlot):
      // Wait 8px before deciding horizontal 360° orbit vs vertical page scroll!
      if (!isFullScreenSurface && e.pointerType === 'touch') {
        pendingTouch = true;
        inspecting = false;
        axisLock = null;
        return;
      }
      pendingTouch = false;
      axisLock = isFullScreenSurface ? 'both' : 'both';
      inspecting = true; GL.isOrbiting = true;
      el.classList.add('tilting');
      setDynamicDprActive(true); requestRender(600);
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });

    el.addEventListener('pointermove', e => {
      if (state.view !== 'detail') return;
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && isFullScreenSurface && pinchDist0 > 10) {
        const [a, b] = Array.from(pts.values());
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        GL.fsZoomTarget = clamp(pinchZoom0 * (d / pinchDist0), 0.75, 2.25);
        const fz = $('fsZoomVal'); if (fz) fz.textContent = `${GL.fsZoomTarget.toFixed(1)}×`;
        return;
      }
      if (pendingTouch && !isFullScreenSurface) {
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.hypot(dx, dy) < 8) return;
        pendingTouch = false;
        if (Math.abs(dx) > Math.abs(dy)) {
          axisLock = 'x';
          inspecting = true; GL.isOrbiting = true;
          sx = e.clientX; startOrbitY = GL.orbitTargetY;
          el.classList.add('tilting');
          setDynamicDprActive(true); requestRender(600);
          try { el.setPointerCapture(e.pointerId); } catch (err) {}
        } else {
          // Vertical swipe: release cleanly so .dt-scroll scrolls smoothly without tilting the record
          axisLock = 'y';
          inspecting = false;
          pts.delete(e.pointerId);
          return;
        }
      }
      if (inspecting) {
        const sens = isFullScreenSurface ? 0.0095 : 0.0115;
        GL.orbitTargetY = startOrbitY + (e.clientX - sx) * sens;
        if (axisLock !== 'x') {
          GL.orbitTargetX = clamp(startOrbitX + (e.clientY - sy) * 0.0055, -0.62, 0.62);
        }
        syncFrontBackHighlight(); requestRender(550);
      } else if (!isFullScreenSurface && e.pointerType === 'mouse') {
        const base = GL.rects.detail;
        const r = base ? { left: base.left, top: base.top - (GL.isDualPane ? 0 : GL.detailScrollTop), width: base.width, height: base.height } : el.getBoundingClientRect();
        GL.tiltTargetY = clamp((((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1) * 0.35, -0.4, 0.4);
        GL.tiltTargetX = clamp((((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1) * 0.28, -0.35, 0.35);
        requestRender(450);
      }
    });
    const endInspect = e => {
      if (e && e.pointerId != null) pts.delete(e.pointerId);
      if (pts.size < 2) pinchDist0 = 0;
      if (pts.size === 0) {
        const wasInspecting = inspecting;
        inspecting = false; GL.isOrbiting = false; pendingTouch = false; axisLock = null;
        el.classList.remove('tilting');
        GL.tiltTargetX = 0; GL.tiltTargetY = 0;
        if (wasInspecting) { setDynamicDprActive(false); flushDeferredTextureUploads(120); requestRender(650); }
      }
    };
    el.addEventListener('pointerup', endInspect);
    el.addEventListener('pointercancel', endInspect);
    el.addEventListener('pointerleave', () => { if (!inspecting && pts.size === 0) { GL.tiltTargetX = 0; GL.tiltTargetY = 0; requestRender(450); } });

    if (isFullScreenSurface) {
      el.addEventListener('wheel', e => {
        if (!state.inspectFullScreen) return;
        e.preventDefault();
        adjustInspectZoom(-Math.sign(e.deltaY) * 0.14);
      }, { passive: false });
      el.addEventListener('dblclick', () => {
        GL.fsZoomTarget = GL.fsZoomTarget > 1.15 ? 1.0 : 1.65; requestRender(650);
        const fz = $('fsZoomVal'); if (fz) fz.textContent = `${GL.fsZoomTarget.toFixed(1)}×`;
      });
    } else {
      el.addEventListener('dblclick', () => { if (state.view === 'detail') toggleInspectFullScreen(true); });
    }
  };

  bindOrbitSurface($('dtPreviewSlot'), false);
  bindOrbitSurface($('fsDragStage'), true);

  // Dismiss Anatomy tooltip card cleanly when tapping outside the card or pins
  document.addEventListener('pointerdown', e => {
    if (state.anatomyPin >= 0 && e.target && !e.target.closest('#anatCard') && !e.target.closest('.anat-pin')) {
      closeAnatomyCard();
    }
  }, { passive: true });
}

/* ==========================================================================
   14. VIEW 3: NOW PLAYING & MINI DOCK
   ========================================================================== */
function paintPlayer() {
  const t = getCurrentTrack(); if (!t) return;
  $('bdPlayerArt').style.backgroundImage = t.artwork ? `url("${t.artwork}")` : 'none';
  applyVinylTextures(t);
  const spec = resolveVinylSpec(t);
  $('plHeadSpec').textContent = `33⅓ RPM · ${spec.short.toUpperCase()}`;
  $('npTitle').textContent = t.title;
  $('npArtist').textContent = t.album ? `${t.artist} — ${displayAlbumName(t.album)}` : t.artist;
  paintStatus(); updatePlayGlyphs();
  const liked = isLiked(t.uid);
  $('likeBtn').classList.toggle('liked', liked); $('likeGlyph').innerHTML = liked ? HEART_FILL_SVG : HEART_SVG;
  syncOverlay(); updateScrubber(); Foley.syncCrackle();
}
function paintStatus() { const s = $('npStatus'); if (s) s.textContent = state.playbackStatus || ''; }
function updatePlayGlyphs() {
  const g = $('playGlyph'); if (g) g.innerHTML = state.isPlaying ? PAUSE_SVG : PLAY_SVG;
  const mp = $('miniPlayBtn'); if (mp) mp.innerHTML = state.isPlaying ? PAUSE_SM_SVG : PLAY_SM_SVG;
  const md = $('miniDisc'); if (md) md.classList.toggle('spinning', state.isPlaying);
}
function updateMiniDock() {
  const dock = $('miniDock'), cur = getCurrentTrack();
  const isVis = Boolean(state.hasLoadedTrack && cur && state.view !== 'player');
  dock.classList.toggle('visible', isVis);
  document.body.classList.toggle('has-mini-dock', isVis);
  if (cur) { $('miniDiscImg').src = cur.artwork || ''; $('miniTitle').textContent = cur.title; $('miniSub').textContent = cur.artist; updatePlayGlyphs(); }
}
function updateScrubber() {
  const fill = $('scrubFill'), knob = $('scrubKnob'), el = $('npElapsed'), rl = $('npRemain');
  if (!fill || !knob) return;
  const pct = state.duration > 0 ? clamp((state.currentTime / state.duration) * 100, 0, 100) : 0;
  fill.style.width = pct.toFixed(2) + '%'; knob.style.left = pct.toFixed(2) + '%';
  if (el) el.textContent = formatTime(state.currentTime);
  if (rl) rl.textContent = '-' + formatTime(Math.max(0, (state.duration || 0) - state.currentTime));
}
function bindScrubberAndDeck() {
  const hit = $('scrubHit'), track = $('scrubTrack'); let dragging = false;
  const scrub = x => { const r = track.getBoundingClientRect(); if (r.width > 0) seekToRatio((x - r.left) / r.width); };
  hit.onpointerdown = e => { dragging = true; try { hit.setPointerCapture(e.pointerId); } catch (err) {} scrub(e.clientX); };
  hit.onpointermove = e => { if (dragging) scrub(e.clientX); };
  hit.onpointerup = () => { dragging = false; }; hit.onpointercancel = () => { dragging = false; };

  /* Interactive 3D Tonearm Scrubbing ("Drop the Needle"):
     Click or drag directly on the 3D spinning vinyl grooves to drop the stylus onto any radial groove! */
  const deckSlot = $('plDeckSlot');
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), localPt = new THREE.Vector3();
  let scrubbingVinyl = false;

  const raycastVinylRatio = (clientX, clientY) => {
    if (!GL.ready || !GL.topFace || !GL.vinylGroup || state.view !== 'player') return null;
    ndc.x = (clientX / Math.max(1, GL.width)) * 2 - 1;
    ndc.y = -(clientY / Math.max(1, GL.height)) * 2 + 1;
    raycaster.setFromCamera(ndc, GL.camera);
    const hits = raycaster.intersectObject(GL.topFace, false);
    if (!hits.length) return null;
    localPt.copy(hits[0].point);
    GL.vinylGroup.worldToLocal(localPt);
    const r = Math.hypot(localPt.x, localPt.y);
    if (r < 0.34 * VINYL_RAD || r > 0.99 * VINYL_RAD) return null;
    const outer = 0.95 * VINYL_RAD, inner = 0.38 * VINYL_RAD;
    return clamp((outer - r) / (outer - inner), 0, 1);
  };

  deckSlot.addEventListener('pointerdown', e => {
    if (state.view !== 'player') return;
    const ratio = raycastVinylRatio(e.clientX, e.clientY);
    if (ratio === null) return;
    scrubbingVinyl = true; GL.isScrubbing = true; requestRender(700);
    deckSlot.style.cursor = 'grabbing';
    try { deckSlot.setPointerCapture(e.pointerId); } catch (err) {}
    seekToRatio(ratio);
    Foley.needleDrop();
  });
  deckSlot.addEventListener('pointermove', e => {
    if (state.view !== 'player') return;
    if (scrubbingVinyl) {
      const ratio = raycastVinylRatio(e.clientX, e.clientY);
      if (ratio !== null) seekToRatio(ratio);
      return;
    }
    const r = deckSlot.getBoundingClientRect();
    GL.tiltTargetY = clamp((((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1) * 0.65, -0.7, 0.7);
    GL.tiltTargetX = clamp((((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1) * 0.55, -0.6, 0.6);
    requestRender(450);
    deckSlot.style.cursor = raycastVinylRatio(e.clientX, e.clientY) !== null ? 'pointer' : '';
  });
  const endVinylScrub = () => {
    if (!scrubbingVinyl) return;
    scrubbingVinyl = false; GL.isScrubbing = false; requestRender(600);
    deckSlot.style.cursor = '';
  };
  deckSlot.addEventListener('pointerup', endVinylScrub);
  deckSlot.addEventListener('pointercancel', endVinylScrub);
  deckSlot.addEventListener('pointerleave', () => {
    endVinylScrub();
    GL.tiltTargetX = 0; GL.tiltTargetY = 0; requestRender(450);
  });
}

/* Export crisp 1080x1350 "Now Spinning" PNG Poster directly from live WebGL frame */
window.exportNowSpinningPoster = function () {
  const t = getCurrentTrack() || selectedTrack();
  if (!t || !GL.ready || !GL.renderer) { toast('Open a spinning record first'); return; }
  try {
    // Force synchronous render immediately before drawImage so WebGL buffer is live (no preserveDrawingBuffer overhead!)
    GL.renderer.render(GL.scene, GL.camera);
    const glCanvas = GL.renderer.domElement;

    const W = 1080, H = 1350;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const spec = resolveVinylSpec(t);
    const pal = getTrackPalette(t);

    // 1. Dark gallery editorial background with subtle pressing-toned ambient glow
    g.fillStyle = '#09090c';
    g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W * 0.5, H * 0.38, 60, W * 0.5, H * 0.38, W * 0.72);
    glow.addColorStop(0, (spec.primary && spec.style !== 'black' ? spec.primary : pal.primary) + '34');
    glow.addColorStop(0.55, '#12121822');
    glow.addColorStop(1, '#09090c00');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // Hairline editorial frame
    g.strokeStyle = 'rgba(255,255,255,0.09)';
    g.lineWidth = 2;
    g.strokeRect(36, 36, W - 72, H - 72);

    // 2. Top editorial header bar
    g.fillStyle = '#d8a45e';
    g.font = '700 20px "Neue Haas Grotesk Display Pro","Neue Haas Grotesk Text Pro","Helvetica Neue",Helvetica,Arial,sans-serif';
    g.textAlign = 'left';
    g.fillText('LUUP  ·  NOW SPINNING', 74, 102);
    g.fillStyle = 'rgba(244,244,246,0.48)';
    g.textAlign = 'right';
    g.fillText('33⅓ RPM  ·  12" LP', W - 74, 102);

    // 3. Framed 3D turntable & spinning vinyl capture (tightly centered on #plDeckSlot)
    const rrect = (x, y, w, h, rad) => {
      g.beginPath();
      if (typeof g.roundRect === 'function') { g.roundRect(x, y, w, h, rad); }
      else {
        g.moveTo(x + rad, y); g.lineTo(x + w - rad, y); g.quadraticCurveTo(x + w, y, x + w, y + rad);
        g.lineTo(x + w, y + h - rad); g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
        g.lineTo(x + rad, y + h); g.quadraticCurveTo(x, y + h, x, y + h - rad);
        g.lineTo(x, y + rad); g.quadraticCurveTo(x, y, x + rad, y); g.closePath();
      }
    };
    const boxX = 74, boxY = 136, boxW = W - 148, boxH = 820;
    g.save();
    rrect(boxX, boxY, boxW, boxH, 28);
    g.clip();
    g.fillStyle = '#0c0c10';
    g.fillRect(boxX, boxY, boxW, boxH);

    const gw = glCanvas.width || 1, gh = glCanvas.height || 1;
    const dprX = gw / Math.max(1, GL.width), dprY = gh / Math.max(1, GL.height);
    const slot = $('plDeckSlot');
    const sr = slot ? slot.getBoundingClientRect() : null;
    let cxPx = gw * 0.5, cyPx = gh * 0.36, cropSide = Math.min(gw, gh) * 0.68;
    if (sr && sr.width > 40 && sr.height > 40) {
      cxPx = (sr.left + sr.width * 0.5) * dprX;
      cyPx = (sr.top + sr.height * 0.5) * dprY;
      cropSide = Math.max(sr.width * dprX, sr.height * dprY) * 1.18;
    }
    cropSide = Math.min(cropSide, Math.min(gw, gh));
    const sx = clamp(Math.round(cxPx - cropSide * 0.5), 0, Math.max(0, gw - cropSide));
    const sy = clamp(Math.round(cyPx - cropSide * 0.5), 0, Math.max(0, gh - cropSide));
    const scale = Math.max(boxW / cropSide, boxH / cropSide);
    const dw = cropSide * scale, dh = cropSide * scale;
    g.drawImage(glCanvas, sx, sy, cropSide, cropSide, boxX + (boxW - dw) * 0.5, boxY + (boxH - dh) * 0.5, dw, dh);

    const vig = g.createLinearGradient(0, boxY + boxH * 0.68, 0, boxY + boxH);
    vig.addColorStop(0, 'rgba(9,9,12,0)');
    vig.addColorStop(1, 'rgba(9,9,12,0.55)');
    g.fillStyle = vig;
    g.fillRect(boxX, boxY, boxW, boxH);
    g.restore();

    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = 2;
    rrect(boxX, boxY, boxW, boxH, 28);
    g.stroke();

    // 4. Clean Neue Haas Grotesk typography footer
    const titleY = 1044;
    g.textAlign = 'left';
    g.fillStyle = '#f4f4f6';
    g.font = '700 56px "Neue Haas Grotesk Display Pro","Neue Haas Grotesk Text Pro","Helvetica Neue",Helvetica,Arial,sans-serif';
    const titleStr = String(t.title || 'Untitled');
    const trunc = (str, maxW) => {
      if (g.measureText(str).width <= maxW) return str;
      let s = str;
      while (s.length > 3 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
      return s + '…';
    };
    g.fillText(trunc(titleStr, W - 148), 74, titleY);

    g.fillStyle = 'rgba(244,244,246,0.68)';
    g.font = '500 30px "Neue Haas Grotesk Text Pro","Helvetica Neue",Helvetica,Arial,sans-serif';
    const subStr = t.album ? `${t.artist}  —  ${displayAlbumName(t.album)}` : (t.artist || '');
    g.fillText(trunc(subStr, W - 148), 74, titleY + 52);

    // Divider
    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(74, titleY + 94);
    g.lineTo(W - 74, titleY + 94);
    g.stroke();

    // Pressing swatch + Edition & Catalog No.
    const metaY = titleY + 148;
    g.fillStyle = spec.primary && spec.style !== 'black' ? spec.primary : '#16161b';
    g.beginPath();
    g.arc(88, metaY - 8, 12, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 2;
    g.stroke();

    g.fillStyle = '#f4f4f6';
    g.font = '600 22px "Neue Haas Grotesk Text Pro","Helvetica Neue",Helvetica,Arial,sans-serif';
    const editionParts = [spec.label];
    if (spec.catno) editionParts.push(spec.catno);
    if (t.releaseYear) editionParts.push(t.releaseYear);
    g.fillText(trunc(editionParts.join('  ·  ').toUpperCase(), W - 260), 114, metaY);

    g.fillStyle = 'rgba(244,244,246,0.36)';
    g.textAlign = 'right';
    g.font = '600 18px "Neue Haas Grotesk Text Pro","Helvetica Neue",Helvetica,Arial,sans-serif';
    g.fillText('LUUP ARCHIVE', W - 74, metaY);

    // Trigger PNG download cleanly
    const slug = `${t.artist || 'luup'}-${t.title || 'record'}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    const triggerDownload = href => {
      const a = document.createElement('a');
      a.href = href;
      a.download = `luup-now-spinning-${slug || 'vinyl'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    if (c.toBlob) {
      c.toBlob(blob => {
        if (!blob) { triggerDownload(c.toDataURL('image/png')); return; }
        const url = URL.createObjectURL(blob);
        triggerDownload(url);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }, 'image/png');
    } else {
      triggerDownload(c.toDataURL('image/png'));
    }
    toast('Exported 1080×1350 Now Spinning poster');
  } catch (err) {
    console.error('Poster export failed:', err);
    toast('Could not export poster');
  }
};
function syncOverlay() {
  const host = $('ytAudioHost'), slot = $('plDeckSlot'); if (!host) return;
  if (state.activeEngine === 'YT' && state.needsTapToStart && state.view === 'player' && slot) {
    const r = slot.getBoundingClientRect();
    if (Math.min(r.width, r.height) > 60) { host.classList.add('unlock-overlay'); host.style.left = Math.round(r.left + r.width / 2 - 100) + 'px'; host.style.top = Math.round(r.top + r.height / 2 - 100) + 'px'; host.style.right = 'auto'; host.style.bottom = 'auto'; return; }
  }
  host.classList.remove('unlock-overlay'); host.style.left = ''; host.style.top = ''; host.style.right = '2px'; host.style.bottom = '2px';
}

/* ==========================================================================
   15. LIKES, REMOVE, ADD SHEET & SEARCH
   ========================================================================== */
window.toggleLikeCurrent = function () {
  const t = state.view === 'player' ? getCurrentTrack() : selectedTrack(); if (!t) return;
  const i = state.likedUids.indexOf(t.uid);
  if (i >= 0) { state.likedUids.splice(i, 1); toast('Removed from favorites'); } else { state.likedUids.unshift(t.uid); toast('Saved to favorites'); }
  saveLiked(); if (state.view === 'player') paintPlayer(); else if (state.view === 'detail') paintDetailMeta();
};
window.toggleLikeUid = function (uid, e) {
  if (e) e.stopPropagation(); const t = findTrackByUid(uid); if (t) upsertLibrary(t);
  const i = state.likedUids.indexOf(uid); if (i >= 0) { state.likedUids.splice(i, 1); toast('Removed from favorites'); } else { state.likedUids.unshift(uid); toast('Saved to favorites'); }
  saveLiked(); if (state.addMode === 'search') renderSearchResults();
};
window.confirmRemoveCurrent = function () {
  const t = state.view === 'player' ? getCurrentTrack() : selectedTrack(); if (!t) return;
  state.library = state.library.filter(x => x.uid !== t.uid);
  state.likedUids = state.likedUids.filter(u => u !== t.uid);
  state.collections.forEach(c => { c.trackUids = c.trackUids.filter(u => u !== t.uid); });
  state.queue = state.queue.filter(q => q.uid !== t.uid);
  const shelf = getActiveShelfTracks();
  state.shelfIndex = clamp(state.shelfIndex, 0, Math.max(0, shelf.length - 1));
  GL.shelfTarget = state.shelfIndex; GL.shelfPos = state.shelfIndex;
  resetShelfSlotBindings();
  saveLibrary(); saveLiked(); saveCollections(); toast('Removed from crate'); backToShelf();
};
window.toggleShuffle = function () { state.settings.shuffle = !state.settings.shuffle; saveSettings(); updateShuffleBtn(); toast('Shuffle ' + (state.settings.shuffle ? 'on' : 'off')); };
function updateShuffleBtn() { const b = $('shuffleBtn'); if (b) b.classList.toggle('on', state.settings.shuffle); }
window.cycleRepeat = function () { const o = ['all', 'one', 'off']; state.settings.repeat = o[(o.indexOf(state.settings.repeat) + 1) % 3]; saveSettings(); updateRepeatBtn(); toast('Repeat: ' + state.settings.repeat); };
function updateRepeatBtn() { const b = $('repeatBtn'); if (!b) return; b.innerHTML = state.settings.repeat === 'one' ? REPEAT_ONE_SVG : REPEAT_SVG; b.classList.toggle('on', state.settings.repeat !== 'off'); }

/* ---------- Spotlight-Style Multi-Region Search Modal ---------- */
let _searchDebounceTimer = null;
let _searchAbortCtrl = null;

function syncSearchClearBtn() {
  const inp = $('searchInput'), btn = $('searchClearBtn');
  if (btn && inp) btn.classList.toggle('hidden', !inp.value.trim());
}

window.openAddSheet = function () {
  const scrim = $('addScrim'); if (!scrim) return;
  if ($('collectionsScrim')) $('collectionsScrim').classList.remove('open');
  updateSearchTargetColDropdown();
  if ($('searchRegionSelect')) $('searchRegionSelect').value = state.searchCountry || 'US';
  if ($('scopeAlbum')) $('scopeAlbum').classList.toggle('on', state.searchEntity !== 'song');
  if ($('scopeSong'))  $('scopeSong').classList.toggle('on', state.searchEntity === 'song');
  syncSearchClearBtn();
  scrim.classList.add('open');
  setTimeout(() => { const i = $('searchInput'); if (i && state.addMode === 'search') { i.focus(); i.select(); } }, 220);
};
window.closeAddSheet = function () {
  clearTimeout(_searchDebounceTimer);
  if (_searchAbortCtrl) { _searchAbortCtrl.abort(); _searchAbortCtrl = null; }
  $('addScrim').classList.remove('open');
  requestRender(500);
};
window.setAddMode = function (mode) {
  state.addMode = mode;
  $('segSearch').classList.toggle('on', mode === 'search');
  $('segLink').classList.toggle('on', mode === 'link');
  $('searchPane').style.display = mode === 'search' ? '' : 'none';
  $('linkPane').style.display = mode === 'link' ? '' : 'none';
};
window.setSearchEntity = function (entity) {
  state.searchEntity = entity === 'song' ? 'song' : 'album';
  if ($('scopeAlbum')) $('scopeAlbum').classList.toggle('on', state.searchEntity === 'album');
  if ($('scopeSong'))  $('scopeSong').classList.toggle('on', state.searchEntity === 'song');
  const inp = $('searchInput');
  if (inp && inp.value.trim()) runSearch();
};
window.setSearchCountry = function (cc) {
  state.searchCountry = String(cc || 'US').toUpperCase();
  const inp = $('searchInput');
  if (inp && inp.value.trim()) runSearch();
};
window.setSearchTargetCol = function (colId) {
  state.searchTargetCol = colId || 'all';
};
window.clearSearchInput = function () {
  clearTimeout(_searchDebounceTimer);
  if (_searchAbortCtrl) { _searchAbortCtrl.abort(); _searchAbortCtrl = null; }
  const inp = $('searchInput'), host = $('searchResults');
  if (inp) { inp.value = ''; inp.focus(); }
  state.searchQuery = '';
  state.searchResults = [];
  syncSearchClearBtn();
  if (host) host.innerHTML = `<div class="spotlight-empty">Search any album or artist worldwide to fetch its real-life vinyl pressing, catalog spine, and physical disc scans.</div>`;
};
window.onSearchInputChanged = function () {
  syncSearchClearBtn();
  clearTimeout(_searchDebounceTimer);
  const inp = $('searchInput');
  const q = (inp && inp.value || '').trim();
  if (!q) {
    if (_searchAbortCtrl) { _searchAbortCtrl.abort(); _searchAbortCtrl = null; }
    state.searchQuery = '';
    state.searchResults = [];
    const host = $('searchResults');
    if (host) host.innerHTML = `<div class="spotlight-empty">Search any album or artist worldwide to fetch its real-life vinyl pressing, catalog spine, and physical disc scans.</div>`;
    return;
  }
  _searchDebounceTimer = setTimeout(() => { runSearch(); }, 350);
};
window.quickSearch = function (q, country = '') {
  const i = $('searchInput');
  if (country) {
    state.searchCountry = country.toUpperCase();
    const sel = $('searchRegionSelect'); if (sel) sel.value = state.searchCountry;
  }
  if (i) i.value = q;
  syncSearchClearBtn();
  runSearch();
};

window.runSearch = async function () {
  clearTimeout(_searchDebounceTimer);
  const inp = $('searchInput'), host = $('searchResults');
  const q = (inp && inp.value || '').trim();
  if (!q || !host) return;
  if (_searchAbortCtrl) _searchAbortCtrl.abort();
  _searchAbortCtrl = new AbortController();
  const sig = _searchAbortCtrl.signal;
  const reqSig = `${q}|${state.searchEntity}|${state.searchCountry}`;
  state.searchQuery = q;

  const entityLabel = state.searchEntity === 'album' ? 'albums' : 'tracks';
  host.innerHTML = `<div class="spotlight-empty">Searching ${escHtml(state.searchCountry)} ${entityLabel} for “${escHtml(q)}”…</div>`;

  const itRes = await searchItunesCatalog(q, {
    entity: state.searchEntity,
    country: state.searchCountry,
    limit: 16,
    signal: sig,
  });
  if (sig.aborted || `${state.searchQuery}|${state.searchEntity}|${state.searchCountry}` !== reqSig) return;

  let merged = itRes;
  if (!merged.length && state.searchEntity === 'song') {
    const ytRes = await searchStudio(q, state.settings.officialOnly);
    if (sig.aborted) return;
    merged = ytRes;
    ytRes.forEach(tr => upgradeMeta(tr, true));
  }
  state.searchResults = merged;
  renderSearchResults();
};

function renderSearchResults() {
  const host = $('searchResults'); if (!host) return;
  if (!state.searchResults.length) {
    host.innerHTML = `<div class="spotlight-empty">No ${state.searchEntity === 'album' ? 'albums' : 'tracks'} found for “${escHtml(state.searchQuery)}” in ${escHtml(state.searchCountry)}. Try another region or spelling.</div>`;
    return;
  }
  host.innerHTML = state.searchResults.map((tr, idx) => {
    const inCrate = isTrackInMasterLibrary(tr);
    const crop = isYtFallbackArt(tr.artwork) ? 'class="crop"' : '';
    const subParts = [tr.artist];
    if (!tr.isAlbumResult && tr.album) subParts.push(displayAlbumName(tr.album));
    if (tr.releaseYear) subParts.push(tr.releaseYear);
    if (tr.isAlbumResult && tr.trackCount > 0) subParts.push(`${tr.trackCount} tracks`);
    else if (tr.durationHint > 0) subParts.push(formatTime(tr.durationHint));
    const displayTitle = tr.isAlbumResult ? displayAlbumName(tr.album || tr.title) : tr.title;
    return `<div class="result" onclick="addFromSearch(${idx}, event, true)">
      <div class="result-thumb"><img crossorigin="anonymous" data-uid="${escAttr(tr.uid)}" src="${escAttr(tr.artwork)}" alt="" ${crop} /></div>
      <div class="result-meta">
        <div class="result-title">${escHtml(displayTitle)}</div>
        <div class="result-sub">${escHtml(subParts.filter(Boolean).join(' · '))}</div>
      </div>
      <button class="result-add-btn ${inCrate ? 'in-crate' : ''}" onclick="addFromSearch(${idx}, event, false)" aria-label="${inCrate ? 'Already in crate' : 'Add to crate'}">${inCrate ? '✓ In Crate' : '+ Add'}</button>
    </div>`;
  }).join('');
}

window.playFromSearch = async function (idx) {
  const tr = state.searchResults[idx]; if (!tr) return;
  const targetCol = state.searchTargetCol !== 'all' ? state.searchTargetCol : null;
  const saved = upsertLibrary(makeTrack(tr), targetCol);
  closeAddSheet();
  if (saved.isAlbumResult || !saved.tracklist.length) await resolveAlbumRecord(saved, saved.country || state.searchCountry);
  enqueueRealVinylLookup(saved, true, true);
  requestRender(700);
  playQueue([saved], 0);
};

window.addFromSearch = function (idx, e, openAfter = false) {
  if (e) e.stopPropagation();
  const tr = state.searchResults[idx]; if (!tr) return;
  const targetCol = state.searchTargetCol !== 'all' ? state.searchTargetCol : null;
  const saved = upsertLibrary(makeTrack(tr), targetCol);
  // Immediately resolve lead track + full tracklist and preempt MusicBrainz queue for authentic 3D pressings!
  if (saved.isAlbumResult || !saved.tracklist.length || !saved.previewUrl) {
    resolveAlbumRecord(saved, saved.country || state.searchCountry);
  } else {
    upgradeMeta(saved, true);
  }
  enqueueRealVinylLookup(saved, true, true);
  requestRender(700);
  renderSearchResults();
  const label = displayAlbumName(saved.album || saved.title);
  toast(`Added “${label}” to shelf`);
  if (openAfter) {
    closeAddSheet();
    const shelf = getActiveShelfTracks();
    const sIdx = shelf.findIndex(x => x.uid === saved.uid);
    if (sIdx >= 0) {
      state.shelfIndex = sIdx;
      GL.shelfPos = sIdx; GL.shelfTarget = sIdx;
      resetShelfSlotBindings();
      renderShelfUI(); onFocusedShelfChanged();
      openDetail();
    }
  }
};

window.submitLink = async function (playNow = true) {
  const urlInp = $('linkUrl'), tInp = $('linkTitle'), aInp = $('linkArtist'), fb = $('linkFeedback');
  const vid = parseYtId((urlInp && urlInp.value) || '');
  if (!vid) { if (fb) fb.textContent = 'Paste a valid YouTube link or 11-character ID.'; return; }
  if (fb) fb.textContent = 'Fetching record metadata & artwork…';
  const meta = await fetchNoembed(vid);
  const title = (tInp && tInp.value.trim()) || meta.title, artist = (aInp && aInp.value.trim()) || meta.artist;
  let cover = ytThumb(vid), album = '', year = '', date = '', genre = '', tc = 0, previewUrl = '', collectionId = 0;
  const info = await fetchItunesMeta(title, artist, '', '', state.searchCountry || 'US');
  if (info) { if (info.artwork) cover = info.artwork; album = info.album || ''; year = info.releaseYear || ''; date = info.releaseDate || ''; genre = info.genre || ''; tc = info.trackCount || 0; previewUrl = info.previewUrl || ''; collectionId = info.collectionId || 0; }
  const targetCol = state.searchTargetCol !== 'all' ? state.searchTargetCol : null;
  const saved = upsertLibrary(makeTrack({ ytId: vid, title, artist, album, collectionId, country: state.searchCountry || 'US', isOfficial: !!meta.isTopic, artwork: cover, previewUrl, releaseYear: year, releaseDate: date, genre, trackCount: tc }), targetCol);
  enqueueRealVinylLookup(saved, true, true);
  if (saved.collectionId) fetchAlbumTracklist(saved);
  requestRender(700);
  if (urlInp) urlInp.value = ''; if (tInp) tInp.value = ''; if (aInp) aInp.value = '';
  if (fb) fb.textContent = `Added “${saved.title}”`;
  if (playNow) {
    closeAddSheet();
    const shelf = getActiveShelfTracks();
    playQueue(shelf.slice(), Math.max(0, shelf.findIndex(t => t.uid === saved.uid)));
  } else toast(`Added “${saved.title}”`);
};

let toastTimer = null;
function toast(msg) { const el = $('toast'); if (!el) return; el.textContent = msg; el.classList.add('show'); if (toastTimer) clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2300); }

/* ==========================================================================
   16. AUDIO EVENTS, KEYBOARD & HYDRATION
   ========================================================================== */


// Wire clean acyclic upward callbacks between state, api, gl, audio, and app UI!
registerStateHooks({
  onLibraryUpsert(track, isNew) {
    if (isNew && !state.digMode && !state.sharedCrateActive) {
      const shelf = getActiveShelfTracks();
      const idx = shelf.findIndex(t => t.uid === track.uid);
      state.shelfIndex = idx >= 0 ? idx : 0;
      GL.shelfTarget = state.shelfIndex; GL.shelfPos = state.shelfIndex;
      resetShelfSlotBindings();
      renderShelfUI();
      requestRender(750);
    }
    enqueueRealVinylLookup(track, true, true);
  },
});

registerApiCallbacks({
  onMbApplied(track) {
    invalidateTrackSleeveCache(track.uid);
    const active = activeTrackForVisual();
    if (active && active.uid === track.uid) {
      scheduleVinylTextureUpdate(track, true, 80);
      scheduleInsertTextureUpdate(track, true, 80);
      updateShelfMeta();
      if (state.view === 'detail') { paintDetailMeta(); paintDetailPressingUI(); updateInsertStepperUI(); }
      if (state.view === 'player') paintPlayer();
      requestRender(450);
    }
  },
  onMbTransientError(track) {
    const active = activeTrackForVisual();
    if (active && active.uid === track.uid && state.view === 'detail') {
      paintDetailPressingUI();
      updateInsertStepperUI();
    }
  },
  onTracklistUpdated(track) {
    invalidateTrackSleeveCache(track.uid);
    const active = activeTrackForVisual();
    if (active && active.uid === track.uid) {
      scheduleVinylTextureUpdate(track, true, 80);
      scheduleInsertTextureUpdate(track, true, 80);
      requestRender(400);
    }
  },
  onMetaUpgraded(track, silent) {
    invalidateTrackSleeveCache(track.uid);
    const active = activeTrackForVisual();
    if (active && active.uid === track.uid) {
      scheduleVinylTextureUpdate(track, true, 80);
      scheduleInsertTextureUpdate(track, true, 80);
      if (!silent) {
        updateMediaMeta(track);
        updateShelfMeta();
        if (state.view === 'detail') paintDetailMeta();
        if (state.view === 'player') paintPlayer();
      }
      requestRender(400);
    }
  },
});

registerGlCallbacks({
  onFocusedShelfChanged,
  updateAnatomyHotspots,
  updateCompareHudUI,
  updateShelfMeta,
  paintDetailPressingUI,
});

registerAudioCallbacks({
  paintPlayer,
  paintStatus,
  updateMiniDock,
  updateScrubber,
  gotoPlayer,
  toast,
});

function setupKeyboard() {
  window.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
    // Cmd/Ctrl+K always toggles Spotlight Search cleanly
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if ($('addScrim').classList.contains('open')) closeAddSheet();
      else openAddSheet();
      return;
    }
    if (isTyping) {
      if (e.key === 'Escape') {
        if ($('addScrim').classList.contains('open')) closeAddSheet();
        else if ($('collectionsScrim') && $('collectionsScrim').classList.contains('open')) toggleCollectionsDrawer(false);
        else if (e.target && typeof e.target.blur === 'function') e.target.blur();
      }
      return;
    }
    if ($('collectionsScrim') && $('collectionsScrim').classList.contains('open')) {
      if (e.key === 'Escape') toggleCollectionsDrawer(false);
      return;
    }
    if ($('addScrim').classList.contains('open')) { if (e.key === 'Escape') closeAddSheet(); return; }
    if (e.key === '/') { e.preventDefault(); openAddSheet(); return; }
    if (e.key === ' ') { e.preventDefault(); togglePlayPause(); }
    else if (e.key === 'Escape' || e.key === 'Backspace') {
      e.preventDefault();
      if (state.anatomyPin >= 0) closeAnatomyCard();
      else if (state.inspectFullScreen) toggleInspectFullScreen(false);
      else if (state.view === 'player') backFromPlayer();
      else if (state.view === 'detail') backToShelf();
    }
    else if ((e.key === 'f' || e.key === 'F') && state.view === 'detail') { e.preventDefault(); toggleInspectFullScreen(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (state.view === 'player') nextTrack(false); else if (state.view === 'shelf') stepShelf(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (state.view === 'player') prevTrack(); else if (state.view === 'shelf') stepShelf(-1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (state.view === 'player') adjustVolume(state.settings.volume + 5); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (state.view === 'player') adjustVolume(state.settings.volume - 5); }
    else if (e.key === 'Enter') {
      const shelf = getActiveShelfTracks();
      if (state.view === 'shelf' && shelf.length) openDetail();
      else if (state.view === 'detail') playFromDetail();
    }
  });
}

async function seedCrate() {
  state.library = STARTER_CRATE.map(item => makeTrack({ title: item.title, artist: item.artist, album: item.album, isOfficial: true }));
  state.shelfIndex = 3; // Start right on Post Malone — Hollywood's Bleeding (with Bon Jovi Water-Filled & Taylor Swift right beside!)
  GL.shelfPos = state.shelfIndex; GL.shelfTarget = state.shelfIndex; requestRender(900);
  renderShelfUI(); onFocusedShelfChanged();

  await Promise.all(STARTER_CRATE.map(async (item, idx) => {
    const info = await fetchItunesMeta(item.title, item.artist, item.query, item.album);
    if (!info) return;
    const tr = state.library[idx]; if (!tr) return;
    Object.assign(tr, {
      artwork: info.artwork || tr.artwork, album: info.album || tr.album,
      collectionId: info.collectionId || tr.collectionId || 0,
      releaseYear: info.releaseYear || tr.releaseYear, releaseDate: info.releaseDate || tr.releaseDate,
      genre: info.genre || tr.genre, trackCount: info.trackCount || tr.trackCount,
      previewUrl: info.previewUrl || tr.previewUrl, durationHint: info.durationHint || tr.durationHint,
    });
    if (idx === state.shelfIndex) { updateShelfMeta(); applyVinylTextures(tr, true); applyInsertTextures(tr, true); if (state.view === 'detail') paintDetailMeta(); }
  }));
  saveLibrary(); localStorage.setItem(KEYS.seeded, '1');
  // Background-enrich any records needing MusicBrainz real scans/catalog codes
  state.library.forEach(tr => enqueueRealVinylLookup(tr, false));
}

function hydrate() {
  let saved = [];
  try { const raw = JSON.parse(localStorage.getItem(KEYS.library) || '[]'); if (Array.isArray(raw)) saved = raw.filter(t => t && (t.ytId || t.title)); } catch (e) {}

  // Check for a Shareable 3D Crate URL (#crate=<base64url>)
  const shared = decodeCrateHash(window.location.hash);
  if (shared && shared.length) {
    state.savedLibraryBackup = saved.length ? saved.map(makeTrack) : null;
    state.sharedCrateActive = true;
    const b = $('sharedBannerWrap'); if (b) b.classList.remove('hidden');
    state.library = shared;
    state.shelfIndex = 0; GL.shelfPos = 0; GL.shelfTarget = 0; requestRender(900);
    renderShelfUI(); onFocusedShelfChanged();
    const snapLib = state.library;
    Promise.all(snapLib.map(async (tr, idx) => {
      const info = await fetchItunesMeta(tr.title, tr.artist, '', tr.album);
      if (!info || state.library !== snapLib) return;
      Object.assign(tr, {
        artwork: info.artwork || tr.artwork, album: info.album || tr.album,
        collectionId: info.collectionId || tr.collectionId || 0,
        releaseYear: info.releaseYear || tr.releaseYear, releaseDate: info.releaseDate || tr.releaseDate,
        genre: info.genre || tr.genre, trackCount: info.trackCount || tr.trackCount,
        previewUrl: info.previewUrl || tr.previewUrl, durationHint: info.durationHint || tr.durationHint,
      });
      invalidateTrackSleeveCache(tr.uid);
      if (idx === state.shelfIndex) { updateShelfMeta(); applyVinylTextures(tr, true); applyInsertTextures(tr, true); }
    })).then(() => {
      if (state.library === snapLib) snapLib.forEach(tr => enqueueRealVinylLookup(tr, false));
    });
    return;
  }

  if (saved.length) {
    state.library = saved.map(makeTrack);
    const shelf = getActiveShelfTracks();
    try {
      const sess = JSON.parse(localStorage.getItem(KEYS.session) || 'null');
      if (sess && Number.isFinite(sess.shelfIndex)) state.shelfIndex = clamp(sess.shelfIndex, 0, Math.max(0, shelf.length - 1));
    } catch (e) {}
    GL.shelfPos = state.shelfIndex; GL.shelfTarget = state.shelfIndex;
    renderShelfUI(); onFocusedShelfChanged();
    state.library.slice(0, 15).forEach(tr => { upgradeMeta(tr, true); enqueueRealVinylLookup(tr, false); });
  } else { seedCrate(); }
}

window.addEventListener('load', () => {
  loadPersisted();
  // Restore saved studio lighting preset before initGL() bakes environment & creates lights
  const savedLpIdx = LIGHTING_PRESETS.findIndex(p => p.id === state.settings.lightingPreset);
  GL.lightPresetIdx = savedLpIdx >= 0 ? savedLpIdx : 0;

  $('volSlider').value = state.settings.volume;
  $('shuffleBtn').innerHTML = SHUFFLE_SVG;
  $('dtLike').innerHTML = HEART_SVG; $('dtLikeTop').innerHTML = HEART_SVG; $('likeGlyph').innerHTML = HEART_SVG;
  updatePlayGlyphs(); updateRepeatBtn(); updateShuffleBtn();
  updateFoleyBtn(); updateCrackleBtn(); updateLightingUI(); updateCrateSwitcherUI();

  // Lazily unlock Web Audio Foley on the first user interaction (iOS Safari safe!)
  const unlockOnce = () => { Foley.unlock(); };
  ['pointerdown', 'keydown', 'click'].forEach(evt => window.addEventListener(evt, unlockOnce, { passive: true }));

  try { initGL(); } catch (e) { console.error('WebGL init failed:', e); }
  setupMediaHandlers(); loadYouTubeApi(); setupAudioEvents(); setupKeyboard();
  bindShelfInteractions(); bindDetailInteractions(); bindScrubberAndDeck();
  showView('shelf'); hydrate();
  state.hydrated = true;
  setTimeout(resizeGL, 250);
});

