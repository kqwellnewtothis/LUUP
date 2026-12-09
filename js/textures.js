/* ==========================================================================
   LUUP · js/textures.js — Procedural Vinyl Wax, Center Labels, Jackets & Inserts
   ========================================================================== */
import * as THREE from 'three';
import {
  FONT_CANVAS, clamp, lerp, formatTime, hashStr, seededRand,
  hexToRgb, rgbToHex, mixHex, shadeHex, luminance, displayAlbumName, isYtFallbackArt,
} from './utils.js';
import { findRealPressing, getTrackPalette } from './pressings.js';

let _anisoProvider = () => 4;
export function setTextureAnisoProvider(fn) {
  if (typeof fn === 'function') _anisoProvider = fn;
}
export function getMaxAniso() {
  return Math.min(8, _anisoProvider());
}

function buildPaperGrainTextures() {
  const S = 256;
  const bc = document.createElement('canvas'); bc.width = bc.height = S;
  const rc = document.createElement('canvas'); rc.width = rc.height = S;
  const bg = bc.getContext('2d'), rg = rc.getContext('2d');
  const bImg = bg.createImageData(S, S), rImg = rg.createImageData(S, S);
  const bd = bImg.data, rd = rImg.data;
  const rand = seededRand(90210);
  // Periodic tiled base noise table (modulo 256 for 100% invisible seams!)
  const grid = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) grid[i] = rand();
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) & 255, xp = (x + 1) & 255;
      const ym = (y - 1 + S) & 255, yp = (y + 1) & 255;
      const fine = grid[y * S + x];
      // Subtle horizontal + vertical cardboard linen weave
      const horiz = (grid[y * S + xm] + fine + grid[y * S + xp]) / 3;
      const vert  = (grid[ym * S + x] + fine + grid[yp * S + x]) / 3;
      const grain = 0.52 * fine + 0.28 * horiz + 0.20 * vert;
      const bv = clamp(Math.round(92 + grain * 104), 0, 255);
      const rv = clamp(Math.round(145 + grain * 78), 0, 255);
      const idx = (y * S + x) * 4;
      bd[idx] = bd[idx + 1] = bd[idx + 2] = bv; bd[idx + 3] = 255;
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv; rd[idx + 3] = 255;
    }
  }
  bg.putImageData(bImg, 0, 0);
  rg.putImageData(rImg, 0, 0);
  // Short subtle pressed cellulose fibers wrapped cleanly across tile edges
  bg.strokeStyle = 'rgba(255,255,255,0.09)'; bg.lineWidth = 0.8;
  for (let i = 0; i < 180; i++) {
    const fx = rand() * S, fy = rand() * S, len = 4 + rand() * 14, ang = rand() * Math.PI * 2;
    const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
    for (let ox = -S; ox <= S; ox += S) {
      bg.beginPath(); bg.moveTo(fx + ox, fy); bg.lineTo(fx + ox + dx, fy + dy); bg.stroke();
    }
  }
  const makeTile = canvas => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    t.anisotropy = getMaxAniso();
    t.needsUpdate = true;
    return t;
  };
  return { bump: makeTile(bc), rough: makeTile(rc) };
}

/* Reusable 256x256 radial bump map with authentic 32mm & 68mm hydraulic pressing stamper rings */
function buildLabelStamperBump() {
  const S = 256, cx = S / 2, cy = S / 2, R = S / 2;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S), d = img.data;
  const rand = seededRand(33451);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const rNorm = Math.hypot(x - cx, y - cy) / R;
      // Neutral paper grain base
      let h = 132 + (rand() - 0.5) * 24;
      // 32mm primary hydraulic press stamper groove (r = 0.32 of 100mm label)
      const d32 = rNorm - 0.32;
      h -= Math.exp(-(d32 * d32) / 0.00028) * 95;
      h += Math.exp(-((d32 - 0.018) * (d32 - 0.018)) / 0.00022) * 42;
      // 68mm outer stamper indentation ring (r = 0.68 of 100mm label)
      const d68 = rNorm - 0.68;
      h -= Math.exp(-(d68 * d68) / 0.00024) * 76;
      h += Math.exp(-((d68 - 0.015) * (d68 - 0.015)) / 0.00020) * 34;
      // Subtle spindle punch collar bevel (r = 0.095)
      const dSp = rNorm - 0.095;
      h -= Math.exp(-(dSp * dSp) / 0.00018) * 52;
      const v = clamp(Math.round(h), 0, 255);
      const idx = (y * S + x) * 4;
      d[idx] = d[idx + 1] = d[idx + 2] = v; d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = getMaxAniso();
  tex.needsUpdate = true;
  return tex;
}

/* Soft elongated radial contact shadow map for turntable tonearm + headshell */
function buildTonearmShadowTex() {
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  // Soft wand shadow streak down center
  const wg = g.createLinearGradient(W * 0.32, 0, W * 0.68, 0);
  wg.addColorStop(0, 'rgba(0,0,0,0)'); wg.addColorStop(0.5, 'rgba(0,0,0,0.42)'); wg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = wg; g.fillRect(W * 0.32, H * 0.08, W * 0.36, H * 0.72);
  // Soft headshell & cartridge elliptical contact blob at bottom end
  const hg = g.createRadialGradient(W * 0.56, H * 0.84, 4, W * 0.56, H * 0.84, W * 0.38);
  hg.addColorStop(0, 'rgba(0,0,0,0.72)'); hg.addColorStop(0.52, 'rgba(0,0,0,0.34)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hg;
  g.beginPath(); g.ellipse(W * 0.56, H * 0.84, W * 0.36, H * 0.14, 0.25, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}


function makeFbmNoise2D(seed) {
  const rand = seededRand(seed);
  const perm = new Uint8Array(512), p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (h, x, y) => {
    switch (h & 7) { case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y; case 4: return x; case 5: return -x; case 6: return y; default: return -y; }
  };
  const n2 = (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x), yf = y - Math.floor(y);
    const u = fade(xf), v = fade(yf);
    const aa = perm[perm[X] + Y], ab = perm[perm[X] + Y + 1], ba = perm[perm[X + 1] + Y], bb = perm[perm[X + 1] + Y + 1];
    return lerp(lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u), lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u), v);
  };
  return (x, y) => 0.5 + 0.5 * (n2(x, y) * 0.55 + n2(x * 2.07 + 3.1, y * 2.07 - 1.7) * 0.28 + n2(x * 4.2 - 2.3, y * 4.2 + 4.9) * 0.17);
}

function buildVinylArtTexture(track, spec, coverImg, mediumImg) {
  const S = 512;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = S;
  const g = canvas.getContext('2d');
  const cx = S / 2, cy = S / 2, R = S / 2;
  const seed = hashStr((track.uid || track.title) + '#' + spec.style + '#' + spec.primary);
  const rand = seededRand(seed);

  if (spec.useRealScan && mediumImg && mediumImg.naturalWidth) {
    // Actual real-life physical vinyl disc photograph from Cover Art Archive!
    g.fillStyle = '#0c0c0f'; g.fillRect(0, 0, S, S);
    const iw = mediumImg.naturalWidth, ih = mediumImg.naturalHeight;
    const side = Math.min(iw, ih) * 0.96;
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
    g.drawImage(mediumImg, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, S, S);
    g.restore();
  }
  else if (spec.style === 'water') {
    // Base clear acrylic PVC map (water simulation, meniscus, bubbles & refraction run live in VINYL_FRAG!)
    const rg = g.createRadialGradient(cx, cy, R * 0.25, cx, cy, R);
    rg.addColorStop(0, '#cfd9de');
    rg.addColorStop(0.75, '#b6c6ce');
    rg.addColorStop(0.95, '#96aab4');
    rg.addColorStop(1, '#7a909b');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
  }
  else if (spec.style === 'glitter') {
    // Authentic Sweat & Vanilla Perfume Orange Glitter Translucent PVC base (live metallic sparkle runs in VINYL_FRAG!)
    const base = spec.primary || '#e86822';
    const hi = mixHex(base, '#ffcf88', 0.34);
    const edge = mixHex(base, '#6e2006', 0.36);
    const rg = g.createRadialGradient(cx, cy, R * 0.14, cx, cy, R);
    rg.addColorStop(0, hi);
    rg.addColorStop(0.52, base);
    rg.addColorStop(0.88, mixHex(base, edge, 0.55));
    rg.addColorStop(1, edge);
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    // Warm vanilla-gold translucent swirl depth inside the orange wax
    for (let i = 0; i < 18; i++) {
      const a = rand() * Math.PI * 2, r = R * (0.36 + rand() * 0.50);
      g.save(); g.translate(cx + Math.cos(a) * r * 0.44, cy + Math.sin(a) * r * 0.44); g.rotate(a);
      const lg = g.createRadialGradient(0, 0, 2, 0, 0, R * 0.36);
      lg.addColorStop(0, 'rgba(255,224,160,0.16)'); lg.addColorStop(1, 'rgba(255,224,160,0)');
      g.fillStyle = lg; g.beginPath(); g.ellipse(0, 0, R * 0.36, R * 0.16, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
    // Fine suspended champagne-gold & copper metallic glitter flecks embedded in the PVC
    const flecks = ['#fff3c8', '#ffd268', '#ff9b38', '#ffffff', '#e85b18'];
    for (let i = 0; i < 950; i++) {
      const a = rand() * Math.PI * 2;
      const rad = R * (0.33 + Math.sqrt(rand()) * 0.65);
      const fx = cx + Math.cos(a) * rad, fy = cy + Math.sin(a) * rad;
      const sz = 0.7 + rand() * 1.9;
      g.fillStyle = flecks[Math.floor(rand() * flecks.length)];
      g.globalAlpha = 0.25 + rand() * 0.65;
      g.fillRect(fx, fy, sz, sz * (0.7 + rand() * 0.7));
    }
    g.globalAlpha = 1;
  }
  else if (spec.style === 'black') {
    const rg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    rg.addColorStop(0, '#121216'); rg.addColorStop(0.65, '#0b0b0e'); rg.addColorStop(1, '#070709');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
  }
  else if (spec.style === 'prism') {
    const rg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    rg.addColorStop(0, '#131318'); rg.addColorStop(0.7, '#0a0a0e'); rg.addColorStop(1, '#060608');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    const bands = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'];
    g.save(); g.translate(cx, cy); g.rotate(-0.22);
    g.strokeStyle = 'rgba(244,242,236,0.55)'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(-R, 0); g.lineTo(-R * 0.34, 0); g.stroke();
    const spread = 0.56;
    bands.forEach((col, i) => {
      const a0 = -spread / 2 + (i / bands.length) * spread, a1 = -spread / 2 + ((i + 1) / bands.length) * spread;
      g.fillStyle = col; g.globalAlpha = 0.84;
      g.beginPath(); g.moveTo(R * 0.32, 0); g.arc(0, 0, R * 0.99, a0, a1); g.closePath(); g.fill();
    });
    g.restore(); g.globalAlpha = 1;
  }
  else if (spec.style === 'translucent') {
    const base = spec.primary, hi = mixHex(base, '#ffffff', 0.16), edge = mixHex(base, '#0a0a0c', 0.24);
    const rg = g.createRadialGradient(cx, cy, R * 0.12, cx, cy, R);
    rg.addColorStop(0, hi); rg.addColorStop(0.58, base); rg.addColorStop(0.92, edge); rg.addColorStop(1, shadeHex(edge, -24));
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2, r = R * (0.38 + rand() * 0.50);
      g.save(); g.translate(cx + Math.cos(a) * r * 0.42, cy + Math.sin(a) * r * 0.42); g.rotate(a);
      const lg = g.createRadialGradient(0, 0, 2, 0, 0, R * 0.42);
      lg.addColorStop(0, 'rgba(255,255,255,0.08)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.beginPath(); g.ellipse(0, 0, R * 0.42, R * 0.18, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }
  else if (spec.style === 'marble') {
    const M = 128;
    const mc = document.createElement('canvas'); mc.width = mc.height = M;
    const mg = mc.getContext('2d'), imgData = mg.createImageData(M, M), d = imgData.data;
    const fbm = makeFbmNoise2D(seed);
    const cA = hexToRgb(spec.primary), cB = hexToRgb(spec.secondary), cC = hexToRgb(mixHex(spec.accent, '#09090d', 0.28));
    for (let y = 0; y < M; y++) {
      for (let x = 0; x < M; x++) {
        const nx = (x - M / 2) / (M / 2), ny = (y - M / 2) / (M / 2);
        const rad = Math.hypot(nx, ny), ang = Math.atan2(ny, nx), swirl = ang + rad * 2.1;
        const ux = Math.cos(swirl) * rad * 2.0 + 4.0, uy = Math.sin(swirl) * rad * 2.0 + 4.0;
        const v = fbm(ux + fbm(ux, uy) * 1.35, uy + fbm(ux + 5.2, uy + 1.3) * 1.35);
        const vein = Math.pow(Math.sin(v * Math.PI * 3.1) * 0.5 + 0.5, 2.2);
        const idx = (y * M + x) * 4;
        d[idx]     = clamp(lerp(lerp(cC.r, cA.r, clamp(v * 1.35, 0, 1)), cB.r, vein * 0.72), 0, 255);
        d[idx + 1] = clamp(lerp(lerp(cC.g, cA.g, clamp(v * 1.35, 0, 1)), cB.g, vein * 0.72), 0, 255);
        d[idx + 2] = clamp(lerp(lerp(cC.b, cA.b, clamp(v * 1.35, 0, 1)), cB.b, vein * 0.72), 0, 255);
        d[idx + 3] = 255;
      }
    }
    mg.putImageData(imgData, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(mc, 0, 0, S, S);
  }
  else if (spec.style === 'splatter') {
    const baseHex = mixHex(spec.secondary, '#ebe6dc', 0.34);
    const rg = g.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
    rg.addColorStop(0, mixHex(baseHex, '#ffffff', 0.14)); rg.addColorStop(0.85, baseHex); rg.addColorStop(1, shadeHex(baseHex, -22));
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    const cols = [spec.primary, spec.accent, shadeHex(spec.primary, 28), '#1c1d20'];
    for (let i = 0; i < 140; i++) {
      const a = rand() * Math.PI * 2, rStart = R * (0.24 + Math.pow(rand(), 1.3) * 0.62), len = R * (0.06 + Math.pow(rand(), 1.8) * 0.34);
      const w1 = 1.2 + rand() * 5.2, w2 = 0.5 + rand() * 2.2;
      g.save(); g.translate(cx, cy); g.rotate(a); g.globalAlpha = 0.56 + rand() * 0.38; g.fillStyle = cols[Math.floor(rand() * cols.length)];
      g.beginPath(); g.moveTo(rStart, -w1 * 0.5); g.quadraticCurveTo(rStart + len * 0.55, -w1 * 0.75, rStart + len, -w2 * 0.35);
      g.arc(rStart + len, 0, w2 * 0.45, -Math.PI / 2, Math.PI / 2); g.quadraticCurveTo(rStart + len * 0.55, w1 * 0.75, rStart, w1 * 0.5);
      g.arc(rStart, 0, w1 * 0.5, Math.PI / 2, -Math.PI / 2); g.closePath(); g.fill(); g.restore();
    }
    g.globalAlpha = 1;
  }
  else if (spec.style === 'colorincolor') {
    const outer = spec.primary, inner = spec.secondary;
    const rg = g.createRadialGradient(cx, cy, R * 0.25, cx, cy, R);
    rg.addColorStop(0, outer); rg.addColorStop(0.9, shadeHex(outer, -16)); rg.addColorStop(1, shadeHex(outer, -36));
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    g.save(); g.translate(cx, cy);
    for (let layer = 3; layer >= 0; layer--) {
      const scale = 1.0 + layer * 0.032; g.globalAlpha = layer === 0 ? 0.96 : 0.26; g.fillStyle = inner;
      g.beginPath();
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2, wob = 1.0 + 0.075 * Math.sin(a * 3 + seed) + 0.045 * Math.cos(a * 7 - seed * 0.5);
        const rad = R * 0.64 * wob * scale;
        if (i === 0) g.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); else g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.closePath(); g.fill();
    }
    g.restore(); g.globalAlpha = 1;
  }
  else if (spec.style === 'split') {
    g.fillStyle = spec.primary; g.fillRect(0, 0, S, S);
    g.save(); g.translate(cx, cy); g.rotate((seed % 360) * Math.PI / 180); g.fillStyle = spec.secondary;
    g.beginPath(); g.moveTo(0, -R * 1.1);
    for (let y = -R * 1.1; y <= R * 1.1; y += 14) g.lineTo(Math.sin(y * 0.03 + seed) * 4, y);
    g.lineTo(R * 1.2, R * 1.1); g.lineTo(R * 1.2, -R * 1.1); g.closePath(); g.fill(); g.restore();
  }
  else if (spec.style === 'picturedisc') {
    g.fillStyle = '#121216'; g.fillRect(0, 0, S, S);
    if (coverImg && coverImg.naturalWidth) {
      g.save(); g.beginPath(); g.arc(cx, cy, R * 0.96, 0, Math.PI * 2); g.clip();
      const ds = S * 1.06; g.drawImage(coverImg, (S - ds) / 2, (S - ds) / 2, ds, ds);
      const rim = g.createRadialGradient(cx, cy, R * 0.78, cx, cy, R * 0.98);
      rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(0.86, 'rgba(0,0,0,0.12)'); rim.addColorStop(1, 'rgba(12,12,15,0.92)');
      g.fillStyle = rim; g.fillRect(0, 0, S, S); g.restore();
    }
  }

  if (spec.style !== 'water') {
    const edgeGrad = g.createRadialGradient(cx, cy, R * 0.92, cx, cy, R);
    edgeGrad.addColorStop(0, 'rgba(0,0,0,0)'); edgeGrad.addColorStop(1, 'rgba(0,0,0,0.32)');
    g.fillStyle = edgeGrad; g.fillRect(0, 0, S, S);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso(); tex.needsUpdate = true;
  return tex;
}

/* Helper: authentic 360° curved perimeter legal/copyright rim text on physical 12" LP center labels */
function drawArcText(g, text, cx, cy, radius, startAngle, stepRad, color, font, flipBottom = false) {
  if (!text) return;
  g.save();
  g.fillStyle = color;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const str = String(text);
  const totalSpan = (str.length - 1) * stepRad;
  const a0 = startAngle - totalSpan / 2;
  for (let i = 0; i < str.length; i++) {
    const a = flipBottom ? (startAngle + totalSpan / 2 - i * stepRad) : (a0 + i * stepRad);
    g.save();
    g.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    g.rotate(flipBottom ? (a - Math.PI / 2) : (a + Math.PI / 2));
    g.fillText(str[i], 0, 0);
    g.restore();
  }
  g.restore();
}

/* Authentic 512x512 double-sided real-world center paper labels (Side A & Side B):
   - PRIORITY 1: Exact photographed real-life center label scan from Cover Art Archive / VinylSet repository!
   - PRIORITY 2: Period-accurate procedural label with curved perimeter legal text & tracklists! */
function buildCenterLabelTexture(track, spec, coverImg, side = 'A', realLabelImg = null, highRes = false) {
  const px = highRes ? 1024 : 512;
  const S = 512;
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d');
  g.scale(px / S, px / S);
  const cx = S / 2, cy = S / 2, R = S / 2;

  if (realLabelImg && realLabelImg.naturalWidth) {
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
    const iw = realLabelImg.naturalWidth, ih = realLabelImg.naturalHeight;
    const sidePx = Math.min(iw, ih);
    // Slight 1.035 crop trims tiny black scanner border while keeping full curved perimeter rim text crisp!
    const crop = sidePx / 1.035;
    g.drawImage(realLabelImg, (iw - crop) / 2, (ih - crop) / 2, crop, crop, 0, 0, S, S);
    // Subtle physical paper pressing stamper rings aligned to 32mm & 68mm bump map
    g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 1.4;
    g.beginPath(); g.arc(cx, cy, R * 0.32, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1.0;
    g.beginPath(); g.arc(cx, cy, R * 0.326, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, cy, R * 0.68, 0, Math.PI * 2); g.stroke();
    g.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso(); tex.needsUpdate = true;
    return tex;
  }

  const rand = seededRand(hashStr((track.uid || track.title) + '#lbl#' + side));
  const isB = side === 'B';
  const real = findRealPressing(track);
  const rimFont = `500 8.5px ${FONT_CANVAS}`;

  // Helper: pick real tracklist slice for Side A / Side B
  const getSideSongs = (fallbackA, fallbackB) => {
    if (Array.isArray(track.tracklist) && track.tracklist.length >= 2) {
      const half = Math.ceil(track.tracklist.length / 2);
      const list = isB ? track.tracklist.slice(half) : track.tracklist.slice(0, half);
      return list.slice(0, 6).map((s, i) => `${s.num || (i + 1)}. ${(s.name || '').toUpperCase()}${s.dur ? ' ' + s.dur : ''}`);
    }
    return isB ? fallbackB : fallbackA;
  };

  if (spec.labelTheme === 'hollywood') {
    // Post Malone — Hollywood's Bleeding (Republic Records B0031120-01 Crimson-Black Gothic Label)
    const bg = g.createRadialGradient(cx, cy, 12, cx, cy, R);
    bg.addColorStop(0, '#2a0909'); bg.addColorStop(0.55, '#170607'); bg.addColorStop(1, '#090405');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    // Crimson outer border & gothic sword-cross emblem motif at top
    g.strokeStyle = '#c8261c'; g.lineWidth = 4;
    g.beginPath(); g.arc(cx, cy, R * 0.90, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(200,38,28,0.45)'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, cy, R * 0.85, 0, Math.PI * 2); g.stroke();
    // Barbed Gothic sword silhouette behind top title
    g.save(); g.strokeStyle = 'rgba(200,38,28,0.55)'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(cx, cy - R * 0.78); g.lineTo(cx, cy - R * 0.14); g.stroke();
    g.beginPath(); g.moveTo(cx - 26, cy - R * 0.62); g.lineTo(cx + 26, cy - R * 0.62); g.stroke();
    g.restore();

    g.fillStyle = '#e8dfd4'; g.textAlign = 'center';
    g.font = `700 18px ${FONT_CANVAS}`; g.fillText('POST MALONE', cx, cy - R * 0.44);
    g.fillStyle = '#d92d22';
    g.font = `800 20px ${FONT_CANVAS}`; g.fillText("HOLLYWOOD'S BLEEDING", cx, cy - R * 0.28);

    // Left/Right side & catalog columns flanking the spindle
    g.fillStyle = 'rgba(232,223,212,0.86)'; g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left';
    g.fillText(`SIDE ${side}`, cx - R * 0.74, cy - 8);
    g.font = `500 9.5px ${FONT_CANVAS}`;
    g.fillText('33⅓ RPM', cx - R * 0.74, cy + 7);
    g.fillText('STEREO', cx - R * 0.74, cy + 20);
    g.textAlign = 'right';
    g.font = `600 10px ${FONT_CANVAS}`;
    g.fillText('REPUBLIC', cx + R * 0.74, cy - 8);
    g.font = `500 9.5px ${FONT_CANVAS}`;
    g.fillText('B0031120-01', cx + R * 0.74, cy + 7);
    g.fillText(isB ? 'LP1 · B' : 'LP1 · A', cx + R * 0.74, cy + 20);

    // Tracklist below spindle
    const tracks = !isB
      ? ["1. HOLLYWOOD'S BLEEDING  2:36", "2. SAINT-TROPEZ  2:30", "3. ENEMIES (FEAT. DABABY)  3:16", "4. ALLERGIC  2:36", "5. A THOUSAND BAD TIMES  3:41"]
      : ["1. CIRCLES  3:35", "2. DIE FOR ME (FEAT. FUTURE & HALSEY)  4:05", "3. ON THE ROAD (FEAT. MEEK MILL & LIL BABY)  3:38", "4. TAKE WHAT YOU WANT  3:49"];
    g.textAlign = 'center'; g.fillStyle = '#f0e8de'; g.font = `500 10px ${FONT_CANVAS}`;
    tracks.forEach((line, i) => g.fillText(line, cx, cy + R * 0.25 + i * 16, R * 1.44));
    g.fillStyle = 'rgba(232,223,212,0.62)'; g.font = `500 8.5px ${FONT_CANVAS}`;
    g.fillText('EXECUTIVE PRODUCERS: LOUIS BELL & AUSTIN POST', cx, cy + R * 0.73);
    drawArcText(g, '℗© 2019 REPUBLIC RECORDS, A DIVISION OF UMG RECORDINGS, INC. · 1755 BROADWAY, NEW YORK, NY 10019 · ALL RIGHTS RESERVED.', cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(232,223,212,0.65)', rimFont, true);
  }
  else if (spec.labelTheme === 'mercury') {
    // Authentic 1986 Black Mercury Records Label (matches user's image_2.png!)
    const bg = g.createRadialGradient(cx, cy, 10, cx, cy, R);
    bg.addColorStop(0, '#1f1e22'); bg.addColorStop(0.72, '#131216'); bg.addColorStop(1, '#09090c');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(238,234,226,0.20)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, cy, R * 0.90, 0, Math.PI * 2); g.stroke();

    // Classic Mercury Records Winged-Head oval emblem at 12 o'clock
    g.save();
    g.strokeStyle = '#ebe6dc'; g.fillStyle = '#ebe6dc'; g.lineWidth = 2.2;
    g.beginPath(); g.ellipse(cx, cy - R * 0.65, 28, 17, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(cx, cy - R * 0.65, 7, 0, Math.PI * 2); g.fill();
    // Stylized wings on left & right of Mercury head
    g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(cx - 7, cy - R * 0.66); g.quadraticCurveTo(cx - 18, cy - R * 0.74, cx - 23, cy - R * 0.64); g.stroke();
    g.beginPath(); g.moveTo(cx + 7, cy - R * 0.66); g.quadraticCurveTo(cx + 18, cy - R * 0.74, cx + 23, cy - R * 0.64); g.stroke();
    g.restore();

    // Iconic neon red-orange MERCURY double-glow wordmark
    const mGrad = g.createLinearGradient(cx - 115, cy - R * 0.44, cx + 115, cy - R * 0.22);
    mGrad.addColorStop(0, '#ff9824'); mGrad.addColorStop(0.45, '#e8341c'); mGrad.addColorStop(1, '#ff7218');
    g.fillStyle = mGrad; g.strokeStyle = 'rgba(255,212,130,0.45)'; g.lineWidth = 1.2;
    g.font = `800 42px ${FONT_CANVAS}`; g.textAlign = 'center';
    g.fillText('MERCURY', cx, cy - R * 0.27);
    g.strokeText('MERCURY', cx, cy - R * 0.27);

    // Left/Right authentic PolyGram metadata columns
    g.fillStyle = '#f2eee6'; g.font = `700 12px ${FONT_CANVAS}`;
    g.textAlign = 'left';
    g.fillText(`SIDE ${isB ? '2' : '1'}`, cx - R * 0.76, cy - 10);
    g.font = `500 10px ${FONT_CANVAS}`;
    g.fillText('STEREO', cx - R * 0.76, cy + 5);
    g.fillText('33⅓ RPM', cx - R * 0.76, cy + 19);
    g.textAlign = 'right';
    g.font = `700 11.5px ${FONT_CANVAS}`;
    g.fillText('830 264-1', cx + R * 0.76, cy - 10);
    g.font = `500 9.5px ${FONT_CANVAS}`;
    g.fillText(`422-830 264-1 ${isB ? 'B' : 'A'}`, cx + R * 0.76, cy + 5);
    g.fillText('INTL. # 830 264-1', cx + R * 0.76, cy + 19);

    g.textAlign = 'center'; g.fillStyle = '#ffffff';
    g.font = `800 16px ${FONT_CANVAS}`; g.fillText('BON JOVI', cx, cy + R * 0.20);
    g.font = `600 12.5px ${FONT_CANVAS}`; g.fillText('SLIPPERY WHEN WET', cx, cy + R * 0.31);
    g.fillStyle = 'rgba(242,238,230,0.82)'; g.font = `500 9.6px ${FONT_CANVAS}`;
    const bj = !isB
      ? ["1. LET IT ROCK (Bon Jovi/Sambora) 5:26", "2. YOU GIVE LOVE A BAD NAME (Bon Jovi/Sambora/Child) 3:44", "3. LIVIN' ON A PRAYER (Bon Jovi/Sambora/Child) 4:09", "4. SOCIAL DISEASE 4:18 · 5. WANTED DEAD OR ALIVE 5:09"]
      : ["1. RAISE YOUR HANDS (Bon Jovi/Sambora) 4:16", "2. WITHOUT LOVE (Bon Jovi/Sambora/Child) 3:30", "3. I'D DIE FOR YOU (Bon Jovi/Sambora) 4:30", "4. NEVER SAY GOODBYE 4:48 · 5. WILD IN THE STREETS 3:54"];
    bj.forEach((line, i) => g.fillText(line, cx, cy + R * 0.43 + i * 15, R * 1.48));
    g.fillStyle = 'rgba(242,238,230,0.62)'; g.font = `500 8.5px ${FONT_CANVAS}`;
    g.fillText('PRODUCED BY BRUCE FAIRBAIRN · ℗ 1986 POLYGRAM RECORDS, INC.', cx, cy + R * 0.79);
    drawArcText(g, 'MANUFACTURED AND MARKETED BY POLYGRAM RECORDS, INC., 810 SEVENTH AVENUE, NEW YORK, N.Y. 10019 · ALL RIGHTS RESERVED.', cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(235,230,222,0.65)', rimFont, true);
  }
  else if (spec.labelTheme === 'showgirl') {
    // Taylor Swift — The Life of a Showgirl (Mint-Teal & Sparkling Gold Art-Deco Republic Label)
    const bg = g.createRadialGradient(cx, cy, 14, cx, cy, R);
    bg.addColorStop(0, '#3ca999'); bg.addColorStop(0.62, '#24796e'); bg.addColorStop(1, '#12423c');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    // Art-deco radial stage spotlight rays
    g.save(); g.translate(cx, cy);
    for (let i = 0; i < 24; i++) {
      g.rotate((Math.PI * 2) / 24);
      g.fillStyle = i % 2 === 0 ? 'rgba(255,214,142,0.065)' : 'rgba(10,36,32,0.06)';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-14, -R); g.lineTo(14, -R); g.closePath(); g.fill();
    }
    g.restore();
    // Double Art-Deco gold rings + diamond ornaments
    g.strokeStyle = 'rgba(255,216,142,0.82)'; g.lineWidth = 2.6;
    g.beginPath(); g.arc(cx, cy, R * 0.89, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,216,142,0.38)'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, cy, R * 0.83, 0, Math.PI * 2); g.stroke();

    g.fillStyle = '#ffe9bd'; g.textAlign = 'center';
    g.font = `700 17px ${FONT_CANVAS}`; g.fillText('TAYLOR SWIFT', cx, cy - R * 0.54);
    g.fillStyle = '#f8a248';
    g.font = `800 20px ${FONT_CANVAS}`; g.fillText('THE LIFE OF A SHOWGIRL', cx, cy - R * 0.37);
    g.fillStyle = 'rgba(255,234,196,0.80)'; g.font = `500 9.5px ${FONT_CANVAS}`;
    g.fillText('SWEAT & VANILLA PERFUME EDITION', cx, cy - R * 0.25);

    g.textAlign = 'left'; g.fillStyle = '#ffe9bd'; g.font = `700 11px ${FONT_CANVAS}`;
    g.fillText(`SIDE ${side}`, cx - R * 0.74, cy - 7);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM · STEREO', cx - R * 0.74, cy + 9);
    g.textAlign = 'right'; g.font = `600 10px ${FONT_CANVAS}`;
    g.fillText('REPUBLIC RECORDS', cx + R * 0.74, cy - 7);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('0602478225260', cx + R * 0.74, cy + 9);

    g.textAlign = 'center'; g.fillStyle = 'rgba(255,244,224,0.92)'; g.font = `500 10px ${FONT_CANVAS}`;
    const ts = !isB
      ? ['1. THE FATE OF OPHELIA  3:46', '2. ELIZABETH TAYLOR  3:28', '3. OPALITE  3:55   ·   4. FATHER FIGURE  3:32', '5. ELDEST DAUGHTER  4:06   ·   6. RUIN THE FRIENDSHIP  3:40']
      : ['7. ACTUALLY ROMANTIC  2:43   ·   8. WI$H LI$T  3:27', '9. WOOD  2:30   ·   10. CANCELLED!  3:31', '11. HONEY  3:01', '12. THE LIFE OF A SHOWGIRL (FEAT. SABRINA CARPENTER)  4:01'];
    ts.forEach((line, i) => g.fillText(line, cx, cy + R * 0.26 + i * 16, R * 1.46));
    g.fillStyle = 'rgba(255,228,176,0.72)'; g.font = `500 8.5px ${FONT_CANVAS}`;
    g.fillText('PRODUCED BY MAX MARTIN, SHELLBACK & TAYLOR SWIFT', cx, cy + R * 0.72);
    drawArcText(g, '℗© 2025 TAYLOR SWIFT · MANUFACTURED & DISTRIBUTED BY REPUBLIC RECORDS, A DIVISION OF UMG RECORDINGS, INC. · ALL RIGHTS RESERVED.', cx, cy, R * 0.945, Math.PI * 0.5, 0.035, 'rgba(255,232,190,0.72)', rimFont, true);
  }
  else if (spec.labelTheme === 'wildflower') {
    // Billie Eilish — Lush Botanical Wildflower Meadow Label (matches user's image.png!)
    const bg = g.createRadialGradient(cx, cy, 14, cx, cy, R);
    bg.addColorStop(0, '#5a7048'); bg.addColorStop(0.68, '#445836'); bg.addColorStop(1, '#2d3b23');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    // Dense painterly grass blades & meadow stems
    const grassCols = ['#6c8354', '#3f5433', '#7f9460', '#2e3f25', '#556c42'];
    for (let i = 0; i < 420; i++) {
      g.save();
      g.translate(rand() * S, rand() * S);
      g.rotate((rand() - 0.5) * 1.1);
      g.fillStyle = grassCols[Math.floor(rand() * grassCols.length)];
      g.globalAlpha = 0.58;
      g.beginPath(); g.ellipse(0, 0, 1.8 + rand() * 3.8, 9 + rand() * 20, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // Crisp multi-petal daisies, buttercups, poppies & lavender blossoms
    for (let i = 0; i < 85; i++) {
      const fx = rand() * S, fy = rand() * S, fType = rand();
      g.save(); g.translate(fx, fy); g.globalAlpha = 0.90;
      if (fType < 0.48) {
        // White daisy with golden center
        const pr = 3.2 + rand() * 3.8;
        g.fillStyle = '#f6f3ea';
        for (let p = 0; p < 6; p++) {
          const pa = (p / 6) * Math.PI * 2;
          g.beginPath(); g.ellipse(Math.cos(pa) * pr, Math.sin(pa) * pr, pr * 0.65, pr * 0.42, pa, 0, Math.PI * 2); g.fill();
        }
        g.fillStyle = '#e8c43a'; g.beginPath(); g.arc(0, 0, pr * 0.48, 0, Math.PI * 2); g.fill();
      } else if (fType < 0.72) {
        g.fillStyle = '#f0cf4a'; g.beginPath(); g.arc(0, 0, 3.2 + rand() * 4.2, 0, Math.PI * 2); g.fill();
      } else if (fType < 0.88) {
        g.fillStyle = '#d9483b'; g.beginPath(); g.arc(0, 0, 3.5 + rand() * 4.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#1b1414'; g.beginPath(); g.arc(0, 0, 1.5, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = '#cbb0e6'; g.beginPath(); g.arc(0, 0, 2.8 + rand() * 3.5, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    g.globalAlpha = 1;
    // Subtle translucent dark botanical band so crisp typography reads cleanly over the meadow
    const scrim = g.createRadialGradient(cx, cy, R * 0.14, cx, cy, R * 0.88);
    scrim.addColorStop(0, 'rgba(18,26,16,0.42)'); scrim.addColorStop(0.75, 'rgba(18,26,16,0.28)'); scrim.addColorStop(1, 'rgba(12,18,10,0.62)');
    g.fillStyle = scrim; g.fillRect(0, 0, S, S);

    g.fillStyle = '#f8f2e2'; g.textAlign = 'center';
    g.font = `700 18px ${FONT_CANVAS}`; g.fillText('BILLIE EILISH', cx, cy - R * 0.48);
    g.font = `600 13.5px ${FONT_CANVAS}`; g.fillText(displayAlbumName(track.album || 'HIT ME HARD AND SOFT').toUpperCase(), cx, cy - R * 0.34, R * 1.4);
    g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.74, cy - 6);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM', cx - R * 0.74, cy + 9);
    g.textAlign = 'right'; g.font = `600 9.5px ${FONT_CANVAS}`;
    g.fillText('DARKROOM', cx + R * 0.74, cy - 6);
    g.fillText(spec.catno || '602465824193', cx + R * 0.74, cy + 9);

    g.textAlign = 'center'; g.fillStyle = 'rgba(248,242,226,0.92)'; g.font = `500 10px ${FONT_CANVAS}`;
    const be = getSideSongs(
      ['1. SKINNY  3:39 · 2. LUNCH  3:00', '3. CHIHIRO  5:03 · 4. BIRDS OF A FEATHER  3:30', '5. WILDFLOWER  4:21'],
      ['6. THE GREATEST  4:53 · 7. L’AMOUR DE MA VIE  5:34', '8. THE DINER  3:06 · 9. BITTERSUITE  4:58', '10. BLUE  5:43']
    );
    be.slice(0, 5).forEach((line, i) => g.fillText(line, cx, cy + R * 0.28 + i * 16, R * 1.44));
    g.fillStyle = 'rgba(248,242,226,0.72)'; g.font = `500 8.5px ${FONT_CANVAS}`;
    g.fillText('PRODUCED BY FINNEAS · DARKROOM / INTERSCOPE RECORDS', cx, cy + R * 0.75);
    drawArcText(g, '℗© 2024 DARKROOM / INTERSCOPE RECORDS · ALL RIGHTS RESERVED · UNAUTHORIZED COPYING PROHIBITED · ECO-MIX VINYL.', cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(248,242,226,0.72)', rimFont, true);
  }
  else if (spec.labelTheme === 'columbia') {
    // Authentic 1970s Columbia Orange-Red & Golden-Yellow Perimeter Logo Label (exact real Daft Punk RAM label!)
    const bg = g.createRadialGradient(cx, cy, 12, cx, cy, R);
    bg.addColorStop(0, '#c82b1e'); bg.addColorStop(0.75, '#a82116'); bg.addColorStop(1, '#7c160e');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    // 6 iconic golden-yellow "COLUMBIA" + Walking-Eye emblems curving around the perimeter!
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + i * (Math.PI / 3);
      drawArcText(g, 'COLUMBIA', cx, cy, R * 0.88, a, 0.068, '#f0b83a', `700 13px ${FONT_CANVAS}`, false);
      // tiny golden eye dot between words
      const ea = a + Math.PI / 6;
      g.save(); g.translate(cx + Math.cos(ea) * R * 0.88, cy + Math.sin(ea) * R * 0.88); g.rotate(ea + Math.PI / 2);
      g.strokeStyle = '#f0b83a'; g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(0, 0, 7, 4.2, 0, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#f0b83a'; g.beginPath(); g.arc(0, 0, 2.2, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.fillStyle = '#110d0c'; g.textAlign = 'center';
    g.font = `800 20px ${FONT_CANVAS}`; g.fillText((track.artist || 'DAFT PUNK').toUpperCase(), cx, cy - R * 0.44);
    g.font = `700 14px ${FONT_CANVAS}`; g.fillText(displayAlbumName(track.album || track.title).toUpperCase(), cx, cy - R * 0.30, R * 1.32);

    g.font = `700 11.5px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.68, cy - 8);
    g.font = `600 9.5px ${FONT_CANVAS}`; g.fillText('STEREO', cx - R * 0.68, cy + 7);
    g.fillText('33⅓ RPM', cx - R * 0.68, cy + 20);
    g.textAlign = 'right'; g.font = `700 10.5px ${FONT_CANVAS}`;
    g.fillText(spec.catno || '88883716861', cx + R * 0.68, cy - 8);
    g.font = `600 9.5px ${FONT_CANVAS}`; g.fillText('AL 37168', cx + R * 0.68, cy + 7);
    g.fillText('180G LP', cx + R * 0.68, cy + 20);

    const ram = getSideSongs(
      ['1. GIVE LIFE BACK TO MUSIC  4:34', '2. THE GAME OF LOVE  5:21', '3. GIORGIO BY MORODER  9:04'],
      ['1. WITHIN  3:48', '2. INSTANT CRUSH  5:37', '3. LOSE YOURSELF TO DANCE  5:53', '4. GET LUCKY  6:09']
    );
    g.textAlign = 'center'; g.font = `600 10.2px ${FONT_CANVAS}`;
    ram.slice(0, 5).forEach((line, i) => g.fillText(line, cx, cy + R * 0.26 + i * 16, R * 1.32));
    g.font = `600 8.5px ${FONT_CANVAS}`; g.fillText('PRODUCED BY DAFT PUNK · EXECUTIVE PRODUCER: CÉDRIC HERVET', cx, cy + R * 0.72, R * 1.32);
  }
  else if (spec.labelTheme === 'burbank') {
    // Iconic 1977 Warner Bros. Records "Burbank Palm Trees" Label (Fleetwood Mac — Rumours BSK 3010!)
    const sky = g.createLinearGradient(0, 0, 0, S * 0.56);
    sky.addColorStop(0, '#c89b54'); sky.addColorStop(0.55, '#e8ca86'); sky.addColorStop(1, '#f4dfb0');
    g.fillStyle = sky; g.fillRect(0, 0, S, S * 0.56);
    const ground = g.createLinearGradient(0, S * 0.54, 0, S);
    ground.addColorStop(0, '#d8bc82'); ground.addColorStop(1, '#b89658');
    g.fillStyle = ground; g.fillRect(0, S * 0.54, S, S * 0.46);
    // Silhouetted Burbank California palm trees along left & right horizon!
    const drawPalm = (px, baseY, h, lean) => {
      g.save(); g.strokeStyle = '#5a4626'; g.fillStyle = '#5a4626'; g.lineWidth = 4.5;
      g.beginPath(); g.moveTo(px, baseY); g.quadraticCurveTo(px + lean * 0.4, baseY - h * 0.5, px + lean, baseY - h); g.stroke();
      const tx = px + lean, ty = baseY - h;
      for (let f = 0; f < 7; f++) {
        const a = -Math.PI * 0.95 + (f / 6) * Math.PI * 1.3;
        g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * 18, ty + Math.sin(a) * 12 - 6, tx + Math.cos(a) * 32, ty + Math.sin(a) * 18 + 6); g.stroke();
      }
      g.restore();
    };
    drawPalm(cx - 148, cy + 16, 130, 14);
    drawPalm(cx - 102, cy + 12, 108, -8);
    drawPalm(cx + 104, cy + 12, 112, 10);
    drawPalm(cx + 150, cy + 16, 136, -14);
    // Classic Warner Bros. WB Shield at 12 o'clock
    g.save();
    g.fillStyle = '#1d160e'; g.strokeStyle = '#f4dfb0'; g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(cx - 24, cy - R * 0.78); g.lineTo(cx + 24, cy - R * 0.78);
    g.lineTo(cx + 22, cy - R * 0.58); g.quadraticCurveTo(cx, cy - R * 0.46, cx - 22, cy - R * 0.58);
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#f4dfb0'; g.font = `800 20px ${FONT_CANVAS}`; g.textAlign = 'center';
    g.fillText('WB', cx, cy - R * 0.59);
    g.restore();

    g.fillStyle = '#1b140c'; g.textAlign = 'center';
    g.font = `800 18px ${FONT_CANVAS}`; g.fillText('FLEETWOOD MAC', cx, cy - R * 0.34);
    g.font = `700 14px ${FONT_CANVAS}`; g.fillText('RUMOURS', cx, cy - R * 0.22);

    g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${isB ? 'II' : 'I'}`, cx - R * 0.74, cy - 6);
    g.font = `600 9.5px ${FONT_CANVAS}`; g.fillText('STEREO · 33⅓', cx - R * 0.74, cy + 9);
    g.textAlign = 'right'; g.font = `700 11px ${FONT_CANVAS}`;
    g.fillText('BSK 3010', cx + R * 0.74, cy - 6);
    g.font = `600 9.5px ${FONT_CANVAS}`; g.fillText(isB ? '(S41,474)' : '(S41,473)', cx + R * 0.74, cy + 9);

    const fm = !isB
      ? ['1. SECOND HAND NEWS  2:43 · 2. DREAMS  4:14', "3. NEVER GOING BACK AGAIN  2:02 · 4. DON'T STOP  3:11", '5. GO YOUR OWN WAY  3:38 · 6. SONGBIRD  3:20']
      : ['1. THE CHAIN  4:28 · 2. YOU MAKE LOVING FUN  3:31', "3. I DON'T WANT TO KNOW  3:11 · 4. OH DADDY  3:54", '5. GOLD DUST WOMAN  4:51'];
    g.textAlign = 'center'; g.font = `600 10px ${FONT_CANVAS}`;
    fm.forEach((line, i) => g.fillText(line, cx, cy + R * 0.27 + i * 17, R * 1.46));
    g.font = `600 8.5px ${FONT_CANVAS}`;
    g.fillText('PRODUCED BY FLEETWOOD MAC, KEN CAILLAT & RICHARD DASHUT', cx, cy + R * 0.68, R * 1.42);
    g.fillText('℗ 1977 WARNER BROS. RECORDS INC.', cx, cy + R * 0.77);
    drawArcText(g, 'WARNER BROS. RECORDS INC. · A SUBSIDIARY AND LICENSEE OF WARNER BROS. INC. · 3300 WARNER BLVD., BURBANK, CALIF. 91510 · MADE IN U.S.A.', cx, cy, R * 0.945, Math.PI * 0.5, 0.034, '#241a0e', rimFont, true);
  }
  else if (spec.labelTheme === 'igor') {
    // Tyler, The Creator — IGOR (Pastel Pink Columbia 19075965221 Label with Portrait Box & Full Tracklist)
    g.fillStyle = '#f2b6c8'; g.fillRect(0, 0, S, S);
    // Iconic black-bordered monochrome top emblem box
    if (coverImg && coverImg.naturalWidth) {
      g.save();
      g.beginPath(); g.rect(cx - 34, cy - R * 0.80, 68, 56); g.clip();
      g.drawImage(coverImg, cx - 34, cy - R * 0.80, 68, 68);
      g.restore();
      g.strokeStyle = '#161417'; g.lineWidth = 2; g.strokeRect(cx - 34, cy - R * 0.80, 68, 56);
    }
    g.fillStyle = '#141316'; g.textAlign = 'center';
    g.font = `800 32px ${FONT_CANVAS}`; g.fillText('IGOR', cx, cy - R * 0.26);

    g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.76, cy - 6);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM · STEREO', cx - R * 0.76, cy + 9);
    g.textAlign = 'right'; g.font = `700 10.5px ${FONT_CANVAS}`;
    g.fillText('COLUMBIA', cx + R * 0.76, cy - 6);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('19075965221', cx + R * 0.76, cy + 9);

    const ig = !isB
      ? ["1. IGOR'S THEME  3:20 · 2. EARFQUAKE  3:10", "3. I THINK  3:32 · 4. BOYFRIEND  4:00", "5. RUNNING OUT OF TIME  2:57 · 6. NEW MAGIC WAND  3:15"]
      : ["1. A BOY IS A GUN*  3:30 · 2. PUPPET  2:59", "3. WHAT'S GOOD  3:25 · 4. GONE, GONE / THANK YOU  6:15", "5. I DON'T LOVE YOU ANYMORE  2:41 · 6. ARE WE STILL FRIENDS?  4:25"];
    g.textAlign = 'center'; g.font = `600 9.6px ${FONT_CANVAS}`;
    ig.forEach((line, i) => g.fillText(line, cx, cy + R * 0.28 + i * 16, R * 1.48));
    g.font = `700 9px ${FONT_CANVAS}`;
    g.fillText('ALL SONGS WRITTEN, PRODUCED AND ARRANGED BY TYLER OKONMA', cx, cy + R * 0.72, R * 1.44);
    drawArcText(g, '℗© 2019 COLUMBIA RECORDS, A DIVISION OF SONY MUSIC ENTERTAINMENT · ALL RIGHTS RESERVED · 19075965221.', cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(20,19,22,0.78)', rimFont, true);
  }
  else if (spec.labelTheme === 'prism') {
    // Iconic 1973 First-Pressing Harvest SHVL 804 Solid Blue Prism Label (Pink Floyd — Dark Side of the Moon!)
    g.fillStyle = '#0c0c10'; g.fillRect(0, 0, S, S);
    // Iconic SOLID ELECTRIC BLUE PRISM centered across spindle!
    g.fillStyle = '#2e88c8';
    g.beginPath(); g.moveTo(cx, cy - R * 0.66); g.lineTo(cx + R * 0.60, cy + R * 0.36); g.lineTo(cx - R * 0.60, cy + R * 0.36); g.closePath(); g.fill();
    g.fillStyle = '#0c0c10';
    g.beginPath(); g.moveTo(cx, cy - R * 0.48); g.lineTo(cx + R * 0.42, cy + R * 0.25); g.lineTo(cx - R * 0.42, cy + R * 0.25); g.closePath(); g.fill();

    g.fillStyle = '#edeae4'; g.font = `700 12px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText('HARVEST', cx - R * 0.76, cy - 12);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM', cx - R * 0.76, cy + 4);
    g.fillText('STEREO', cx - R * 0.76, cy + 18);
    g.textAlign = 'right'; g.font = `700 11.5px ${FONT_CANVAS}`;
    g.fillText('SHVL 804', cx + R * 0.76, cy - 12);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText(`SIDE ${isB ? 'TWO' : 'ONE'}`, cx + R * 0.76, cy + 4);
    g.fillText(isB ? '(SHVL 804 B)' : '(SHVL 804 A)', cx + R * 0.76, cy + 18);

    g.textAlign = 'center'; g.fillStyle = '#ffffff';
    g.font = `700 14px ${FONT_CANVAS}`; g.fillText('PINK FLOYD · THE DARK SIDE OF THE MOON', cx, cy + R * 0.48, R * 1.48);
    g.fillStyle = 'rgba(237,234,228,0.82)'; g.font = `500 9.5px ${FONT_CANVAS}`;
    const pf = !isB
      ? ['1. SPEAK TO ME / BREATHE  ·  2. ON THE RUN', '3. TIME  ·  4. THE GREAT GIG IN THE SKY']
      : ['1. MONEY  ·  2. US AND THEM  ·  3. ANY COLOUR YOU LIKE', '4. BRAIN DAMAGE  ·  5. ECLIPSE'];
    pf.forEach((line, i) => g.fillText(line, cx, cy + R * 0.61 + i * 15, R * 1.44));
    g.fillStyle = 'rgba(237,234,228,0.60)'; g.font = `500 8.5px ${FONT_CANVAS}`;
    g.fillText('PRODUCED BY PINK FLOYD · ℗ 1973 THE GRAMOPHONE CO. LTD.', cx, cy + R * 0.80);
    drawArcText(g, 'THE GRAMOPHONE CO. LTD. · ALL RIGHTS OF THE MANUFACTURER AND OF THE OWNER OF THE RECORDED WORK RESERVED · MADE IN GT BRITAIN.', cx, cy, R * 0.945, Math.PI * 0.5, 0.034, 'rgba(237,234,228,0.68)', rimFont, true);
  }
  else if (spec.labelTheme === 'currents') {
    // Tame Impala — Currents (Silver Op-Art Undulating Lines + Metallic Sphere Label)
    const bg = g.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#c2c0c8'); bg.addColorStop(0.5, '#7e7c8a'); bg.addColorStop(1, '#383244');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    // Iconic Currents op-art parallel wave stripes curving around the center
    g.strokeStyle = 'rgba(20,16,28,0.58)'; g.lineWidth = 4;
    for (let y = 18; y < S; y += 16) {
      g.beginPath();
      for (let x = 0; x <= S; x += 12) {
        const dx = (x - cx) / R, dy = (y - cy) / R;
        const dist = Math.hypot(dx, dy);
        const deflect = Math.exp(-dist * dist * 3.8) * Math.sin(dx * 3.2) * 24;
        if (x === 0) g.moveTo(x, y + deflect); else g.lineTo(x, y + deflect);
      }
      g.stroke();
    }
    // Subtle translucent magenta-violet center vignette for legibility
    const v = g.createRadialGradient(cx, cy, 18, cx, cy, R);
    v.addColorStop(0, 'rgba(28,16,42,0.52)'); v.addColorStop(0.75, 'rgba(28,16,42,0.36)'); v.addColorStop(1, 'rgba(18,10,28,0.78)');
    g.fillStyle = v; g.fillRect(0, 0, S, S);

    g.fillStyle = '#f6f2fa'; g.textAlign = 'center';
    g.font = `800 18px ${FONT_CANVAS}`; g.fillText('TAME IMPALA', cx, cy - R * 0.48);
    g.fillStyle = '#f2a452'; g.font = `700 16px ${FONT_CANVAS}`; g.fillText('CURRENTS', cx, cy - R * 0.34);

    g.fillStyle = '#f6f2fa'; g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.74, cy - 6);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('45 RPM · STEREO', cx - R * 0.74, cy + 9);
    g.textAlign = 'right'; g.font = `600 9.5px ${FONT_CANVAS}`;
    g.fillText('INTERSCOPE', cx + R * 0.74, cy - 6);
    g.fillText('B0023320-01', cx + R * 0.74, cy + 9);

    const ti = getSideSongs(
      ['1. LET IT HAPPEN  7:46', '2. NANGS  1:47 · 3. THE MOMENT  4:15', "4. YES I'M CHANGING  4:30 · 5. EVENTUALLY  5:19"],
      ['1. THE LESS I KNOW THE BETTER  3:36', '2. PAST LIFE  3:47 · 3. DISCIPLES  1:48', '4. NEW PERSON, SAME OLD MISTAKES  6:03']
    );
    g.textAlign = 'center'; g.font = `500 10px ${FONT_CANVAS}`;
    ti.slice(0, 4).forEach((line, i) => g.fillText(line, cx, cy + R * 0.28 + i * 16, R * 1.44));
    g.fillStyle = 'rgba(246,242,250,0.72)'; g.font = `500 8.5px ${FONT_CANVAS}`;
    g.fillText('WRITTEN, RECORDED & PRODUCED BY KEVIN PARKER', cx, cy + R * 0.76);
    drawArcText(g, '℗© 2015 MODULAR RECORDINGS PTY LTD UNDER EXCLUSIVE LICENSE TO INTERSCOPE RECORDS · ALL RIGHTS RESERVED.', cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(246,242,250,0.72)', rimFont, true);
  }
  else if (spec.labelTheme === 'blonde') {
    // Frank Ocean — Blonde (Stark Boys Don't Cry / XL Recordings Off-White Label)
    g.fillStyle = '#eeebe3'; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(18,18,22,0.16)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx, cy, R * 0.88, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#121216'; g.textAlign = 'center';
    g.font = `700 32px ${FONT_CANVAS}`; g.fillText('blond', cx, cy - R * 0.42);
    g.font = `600 11px ${FONT_CANVAS}`; g.fillText('FRANK OCEAN', cx, cy - R * 0.28);

    g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.74, cy - 6);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM · STEREO', cx - R * 0.74, cy + 9);
    g.textAlign = 'right'; g.font = `600 9.5px ${FONT_CANVAS}`;
    g.fillText('XL RECORDINGS', cx + R * 0.74, cy - 6);
    g.fillText('BBOYS001', cx + R * 0.74, cy + 9);

    const fo = getSideSongs(
      ['1. NIKES  5:14 · 2. IVY  4:09', '3. PINK + WHITE  3:04 · 4. BE YOURSELF  1:26', '5. SOLO  4:17 · 6. SKYLINE TO  3:04'],
      ['1. NIGHTS  5:07 · 2. SOLO (REPRISE)  1:18', '3. PRETTY SWEET  2:38 · 4. WHITE FERRARI  4:08', '5. SEIGFRIED  5:34 · 6. GODSPEED  2:57']
    );
    g.textAlign = 'center'; g.font = `500 10px ${FONT_CANVAS}`;
    fo.slice(0, 4).forEach((line, i) => g.fillText(line, cx, cy + R * 0.28 + i * 16, R * 1.44));
    g.fillStyle = 'rgba(18,18,22,0.62)'; g.font = `600 8.5px ${FONT_CANVAS}`;
    g.fillText("BOYS DON'T CRY · BLACK FRIDAY 180G EDITION", cx, cy + R * 0.75);
    drawArcText(g, "℗© 2016 BOYS DON'T CRY · DISTRIBUTED EXCLUSIVELY BY XL RECORDINGS LTD · ALL RIGHTS RESERVED · BBOYS001.", cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(18,18,22,0.58)', rimFont, true);
  }
  else if (spec.labelTheme === 'fred') {
    // Fred again.. — ten days (Atlantic UK TEN001 Atmospheric Blue-Silver Label)
    const bg = g.createRadialGradient(cx - 40, cy - 50, 12, cx, cy, R);
    bg.addColorStop(0, '#7898c8'); bg.addColorStop(0.55, '#435d88'); bg.addColorStop(1, '#1a263a');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(238,242,248,0.28)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx, cy, R * 0.89, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#f2f6fc'; g.textAlign = 'center';
    g.font = `700 22px ${FONT_CANVAS}`; g.fillText('ten days', cx, cy - R * 0.44);
    g.font = `500 13px ${FONT_CANVAS}`; g.fillText('fred again..', cx, cy - R * 0.30);

    g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.74, cy - 6);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM · STEREO', cx - R * 0.74, cy + 9);
    g.textAlign = 'right'; g.font = `600 9.5px ${FONT_CANVAS}`;
    g.fillText('ATLANTIC UK', cx + R * 0.74, cy - 6);
    g.fillText('TEN001', cx + R * 0.74, cy + 9);

    const fa = getSideSongs(
      ['1. .one  ·  2. adore u  ·  3. .two', '4. ten  ·  5. .three  ·  6. fear less'],
      ['1. places to be (with Anderson .Paak & CHIKA)', '2. glow  ·  3. i saw you  ·  4. backseat']
    );
    g.textAlign = 'center'; g.font = `500 10.2px ${FONT_CANVAS}`;
    fa.slice(0, 4).forEach((line, i) => g.fillText(line, cx, cy + R * 0.28 + i * 16, R * 1.44));
    g.fillStyle = 'rgba(242,246,252,0.68)'; g.font = `500 8.5px ${FONT_CANVAS}`;
    g.fillText('PRODUCED BY FRED GIBSON · AGAIN.. RECORDS', cx, cy + R * 0.76);
    drawArcText(g, '℗© 2024 AGAIN.. RECORDS / ATLANTIC RECORDS UK, A WARNER MUSIC GROUP COMPANY · ALL RIGHTS RESERVED · TEN001.', cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(242,246,252,0.65)', rimFont, true);
  }
  else if (spec.labelTheme === 'vintage') {
    const bg = g.createRadialGradient(cx, cy, 12, cx, cy, R);
    bg.addColorStop(0, '#ebe0c8'); bg.addColorStop(0.75, '#d9c9a6'); bg.addColorStop(1, '#bfa982');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(30,24,18,0.45)'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, R * 0.88, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#1f1a14'; g.textAlign = 'center';
    g.font = `800 17px ${FONT_CANVAS}`; g.fillText((track.artist || '').toUpperCase(), cx, cy - R * 0.46, R * 1.38);
    g.font = `600 13px ${FONT_CANVAS}`; g.fillText(displayAlbumName(track.album || track.title).toUpperCase(), cx, cy - R * 0.32, R * 1.38);
    g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.72, cy - 5);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM', cx - R * 0.72, cy + 9);
    g.textAlign = 'right'; g.fillText(spec.recordLabel || 'STEREO', cx + R * 0.72, cy - 5);
    g.fillText(spec.catno || '', cx + R * 0.72, cy + 9);
    const vt = getSideSongs([`1. ${(track.title || '').toUpperCase()}`], [`SIDE B · ${displayAlbumName(track.album || track.title).toUpperCase()}`]);
    g.textAlign = 'center'; g.font = `500 10px ${FONT_CANVAS}`;
    vt.slice(0, 4).forEach((line, i) => g.fillText(line, cx, cy + R * 0.28 + i * 16, R * 1.4));
    drawArcText(g, `ALL RIGHTS RESERVED · UNAUTHORIZED DUPLICATION PROHIBITED · 33⅓ RPM STEREO · ${spec.recordLabel || 'ARCHIVAL LP'}.`, cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(31,26,20,0.68)', rimFont, true);
  }
  else {
    // Authentic Album-Art Center Label for any searched/added LP (with real tracklist, catalog & curved rim text!)
    if (coverImg && coverImg.naturalWidth) {
      g.drawImage(coverImg, 0, 0, S, S);
      const vig = g.createRadialGradient(cx, cy, R * 0.18, cx, cy, R);
      vig.addColorStop(0, 'rgba(10,10,14,0.34)'); vig.addColorStop(0.68, 'rgba(10,10,14,0.48)'); vig.addColorStop(1, 'rgba(8,8,10,0.82)');
      g.fillStyle = vig; g.fillRect(0, 0, S, S);
    } else {
      const rg = g.createRadialGradient(cx, cy, 10, cx, cy, R);
      rg.addColorStop(0, spec.primary); rg.addColorStop(1, spec.accent);
      g.fillStyle = rg; g.fillRect(0, 0, S, S);
    }
    g.strokeStyle = 'rgba(244,241,234,0.45)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, cy, R * 0.88, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#f6f3ec'; g.textAlign = 'center';
    g.font = `800 16px ${FONT_CANVAS}`; g.fillText((track.artist || '').toUpperCase(), cx, cy - R * 0.46, R * 1.38);
    g.font = `600 12.5px ${FONT_CANVAS}`; g.fillText(displayAlbumName(track.album || track.title).toUpperCase(), cx, cy - R * 0.32, R * 1.38);
    g.font = `700 11px ${FONT_CANVAS}`;
    g.textAlign = 'left'; g.fillText(`SIDE ${side}`, cx - R * 0.72, cy - 5);
    g.font = `500 9.5px ${FONT_CANVAS}`; g.fillText('33⅓ RPM · STEREO', cx - R * 0.72, cy + 9);
    g.textAlign = 'right'; g.fillText((spec.recordLabel || 'STEREO').slice(0, 14), cx + R * 0.72, cy - 5);
    g.fillText((spec.catno || track.releaseYear || '180G LP').slice(0, 14), cx + R * 0.72, cy + 9);
    const al = getSideSongs([`1. ${(track.title || '').toUpperCase()}`], [`SIDE B · ${displayAlbumName(track.album || track.title).toUpperCase()}`]);
    g.textAlign = 'center'; g.font = `500 9.8px ${FONT_CANVAS}`;
    al.slice(0, 4).forEach((line, i) => g.fillText(line, cx, cy + R * 0.28 + i * 16, R * 1.4));
    drawArcText(g, `℗© ${track.releaseYear || '2025'} ${(spec.recordLabel || track.artist || 'ALL RIGHTS RESERVED').toUpperCase()} · ALL RIGHTS RESERVED · 33⅓ RPM STEREO.`, cx, cy, R * 0.945, Math.PI * 0.5, 0.036, 'rgba(246,243,236,0.72)', rimFont, true);
  }

  // Authentic debossed pressing stamper rings (aligned exactly to 32mm / 68mm GL.labelBumpTex!)
  g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 2.0;
  g.beginPath(); g.arc(cx, cy, R * 0.32, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1.1;
  g.beginPath(); g.arc(cx, cy, R * 0.32 - 1.8, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.13)'; g.lineWidth = 1.4;
  g.beginPath(); g.arc(cx, cy, R * 0.68, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1.0;
  g.beginPath(); g.arc(cx, cy, R * 0.68 - 1.4, 0, Math.PI * 2); g.stroke();

  const hole = g.createRadialGradient(cx, cy, R * 0.055, cx, cy, R * 0.14);
  hole.addColorStop(0, 'rgba(0,0,0,0.85)'); hole.addColorStop(0.6, 'rgba(0,0,0,0.20)'); hole.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hole; g.beginPath(); g.arc(cx, cy, R * 0.14, 0, Math.PI * 2); g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso(); tex.needsUpdate = true;
  return tex;
}

/* Physical cardboard front cover + subtle archival clear poly outer sleeve sheen */
function buildSleeveFrontTexture(track, palette, coverImg, highRes = false) {
  const px = highRes ? 1024 : 512;
  const S = 512;
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d');
  g.scale(px / S, px / S);

  if (coverImg && coverImg.naturalWidth) {
    const iw = coverImg.naturalWidth, ih = coverImg.naturalHeight;
    const cropScale = isYtFallbackArt(track.artwork) ? 0.72 : 1.0;
    const side = Math.min(iw, ih) * cropScale;
    g.drawImage(coverImg, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, S, S);
  } else {
    const lg = g.createLinearGradient(0, 0, S, S);
    lg.addColorStop(0, palette.primary); lg.addColorStop(1, palette.accent);
    g.fillStyle = lg; g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(244,241,234,0.92)'; g.font = `700 32px ${FONT_CANVAS}`;
    g.fillText(displayAlbumName(track.album || track.title).slice(0, 22), 34, S - 76);
    g.fillStyle = 'rgba(244,241,234,0.68)'; g.font = `500 18px ${FONT_CANVAS}`;
    g.fillText((track.artist || '').slice(0, 28), 34, S - 42);
  }

  // Crisp left-edge spine fold & subtle clear poly-sleeve sheen (like image_3.png!)
  const fold = g.createLinearGradient(0, 0, 14, 0);
  fold.addColorStop(0, 'rgba(0,0,0,0.40)'); fold.addColorStop(0.28, 'rgba(255,255,255,0.16)');
  fold.addColorStop(0.55, 'rgba(0,0,0,0.12)'); fold.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fold; g.fillRect(0, 0, 14, S);

  const rEdge = g.createLinearGradient(S - 9, 0, S, 0);
  rEdge.addColorStop(0, 'rgba(0,0,0,0)'); rEdge.addColorStop(0.72, 'rgba(0,0,0,0.14)'); rEdge.addColorStop(1, 'rgba(255,255,255,0.16)');
  g.fillStyle = rEdge; g.fillRect(S - 9, 0, 9, S);

  // Subtle poly outer sleeve top/diagonal reflection
  const sheen = g.createLinearGradient(0, 0, S * 0.85, S * 0.6);
  sheen.addColorStop(0, 'rgba(255,255,255,0.085)'); sheen.addColorStop(0.28, 'rgba(255,255,255,0.015)'); sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
  g.fillStyle = sheen; g.fillRect(0, 0, S, S);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso(); tex.needsUpdate = true;
  return tex;
}

/* Helper: crisp EAN/UPC barcode box for authentic LP Back Covers */
function drawBarcodeBox(g, x, y, w, h, seedStr) {
  g.fillStyle = '#f4f1ea';
  g.fillRect(x, y, w, h);
  const rand = seededRand(hashStr(seedStr || '0602478225260'));
  g.fillStyle = '#111114';
  let bx = x + 8;
  const endX = x + w - 8;
  const barH = h - 18;
  let i = 0;
  while (bx < endX) {
    const isGuard = i < 2 || bx > endX - 6;
    const bw = isGuard ? 1.5 : (1.1 + Math.floor(rand() * 3) * 1.15);
    const gap = isGuard ? 1.8 : (1.2 + Math.floor(rand() * 3) * 1.1);
    g.fillRect(bx, y + 5, Math.min(bw, endX - bx), isGuard ? barH + 3 : barH);
    bx += bw + gap;
    i++;
  }
  const digits = (seedStr || '').replace(/[^0-9]/g, '').padEnd(12, '472819').slice(0, 12);
  g.font = `500 8.5px ${FONT_CANVAS}`;
  g.textAlign = 'center';
  g.fillText(digits.split('').join(' '), x + w / 2, y + h - 4);
  g.textAlign = 'left';
}

/* Authentic 12" LP Back Jacket:
   - Uses REAL Cover Art Archive `Back` photograph when available!
   - Otherwise renders an editorial archival Back Cover in Neue Haas Grotesk with real Side A / Side B
     tracklist (from Apple iTunes Lookup), record label, catalog number, pressing spec & barcode. */
function buildSleeveBackTexture(track, palette, spec, coverImg, backImg, highRes = false) {
  const px = highRes ? 1024 : 512;
  const S = 512;
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d');
  g.scale(px / S, px / S);

  if (backImg && backImg.naturalWidth) {
    const iw = backImg.naturalWidth, ih = backImg.naturalHeight, side = Math.min(iw, ih);
    g.drawImage(backImg, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, S, S);
  } else {
    const real = findRealPressing(track);
    const baseBg = (real && real.spineBg) ? real.spineBg : (palette.spine || '#16161a');
    const isLight = luminance(baseBg) > 0.56;
    const ink = isLight ? '#141418' : '#f2efe9';
    const ink2 = isLight ? 'rgba(20,20,24,0.68)' : 'rgba(242,239,233,0.68)';
    const rule = isLight ? 'rgba(20,20,24,0.16)' : 'rgba(242,239,233,0.16)';

    g.fillStyle = baseBg; g.fillRect(0, 0, S, S);

    // Subtle atmospheric cover wash along the top edge (keeps real photography without fake shapes)
    if (coverImg && coverImg.naturalWidth) {
      g.save();
      g.globalAlpha = isLight ? 0.10 : 0.16;
      const iw = coverImg.naturalWidth, ih = coverImg.naturalHeight, side = Math.min(iw, ih);
      g.drawImage(coverImg, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, S, S);
      g.restore();
    }

    // Matte paper vignette
    const vig = g.createLinearGradient(0, 0, 0, S);
    vig.addColorStop(0, isLight ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)');
    vig.addColorStop(1, isLight ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.42)');
    g.fillStyle = vig; g.fillRect(0, 0, S, S);

    const pad = 34;
    // Top header: Artist & Album Title
    g.fillStyle = ink2;
    g.font = `600 11.5px ${FONT_CANVAS}`;
    g.fillText((track.artist || '').toUpperCase().slice(0, 38), pad, 46);
    g.fillStyle = ink;
    const backAlbumTxt = displayAlbumName(track.album || track.title);
    g.font = `700 ${backAlbumTxt.length > 26 ? 18 : 22}px ${FONT_CANVAS}`;
    g.fillText(backAlbumTxt, pad, 74, S - pad * 2);

    if (spec && spec.catno) {
      g.fillStyle = ink2; g.textAlign = 'right';
      g.font = `500 10.5px ${FONT_CANVAS}`;
      g.fillText(spec.catno.toUpperCase().slice(0, 18), S - pad, 46);
      g.textAlign = 'left';
    }

    g.fillStyle = rule; g.fillRect(pad, 88, S - pad * 2, 1);

    // Side A & Side B Tracklist
    const songs = (Array.isArray(track.tracklist) && track.tracklist.length)
      ? track.tracklist
      : [{ num: 1, name: track.title, dur: track.durationHint ? formatTime(track.durationHint) : '' }];
    const splitAt = Math.ceil(songs.length / 2);
    const sideA = songs.slice(0, splitAt);
    const sideB = songs.slice(splitAt);

    const colW = (S - pad * 2 - 24) / 2;
    const drawSideCol = (label, list, x0, y0) => {
      g.fillStyle = ink2;
      g.font = `700 10.5px ${FONT_CANVAS}`;
      g.fillText(label, x0, y0);
      let y = y0 + 22;
      list.slice(0, 9).forEach((s, idx) => {
        const numStr = String(s.num || (idx + 1)).padStart(2, '0');
        g.fillStyle = ink2;
        g.font = `500 10.5px ${FONT_CANVAS}`;
        g.fillText(numStr, x0, y);
        g.fillStyle = ink;
        g.font = `500 11.5px ${FONT_CANVAS}`;
        const maxW = (sideB.length ? colW : S - pad * 2) - 52;
        g.fillText(s.name || '', x0 + 22, y, maxW);
        if (s.dur) {
          g.fillStyle = ink2; g.textAlign = 'right';
          g.font = `400 10px ${FONT_CANVAS}`;
          g.fillText(s.dur, x0 + (sideB.length ? colW : S - pad * 2), y);
          g.textAlign = 'left';
        }
        y += 24;
      });
    };

    drawSideCol('SIDE A', sideA, pad, 118);
    if (sideB.length) drawSideCol('SIDE B', sideB, pad + colW + 24, 118);

    // Bottom archival credits + real pressing edition + EAN barcode
    const footY = S - 92;
    g.fillStyle = rule; g.fillRect(pad, footY - 12, S - pad * 2, 1);

    g.fillStyle = ink;
    g.font = `600 11px ${FONT_CANVAS}`;
    g.fillText((spec?.label || '180g Original LP').toUpperCase(), pad, footY + 10, S - pad * 2 - 120);

    g.fillStyle = ink2;
    g.font = `500 9.5px ${FONT_CANVAS}`;
    const lblLine = [spec?.recordLabel || 'STEREO', track.releaseYear || '', '33⅓ RPM · 12" LP'].filter(Boolean).join(' · ');
    g.fillText(lblLine.toUpperCase(), pad, footY + 28, S - pad * 2 - 120);
    g.font = `400 8.5px ${FONT_CANVAS}`;
    g.fillText('ALL RIGHTS RESERVED · UNAUTHORIZED COPYING PROHIBITED.', pad, footY + 46, S - pad * 2 - 120);
    g.fillText(`℗ & © ${track.releaseYear || '2025'} ${(spec?.recordLabel || track.artist || '').toUpperCase()}`, pad, footY + 60, S - pad * 2 - 120);

    drawBarcodeBox(g, S - pad - 106, footY + 2, 106, 56, spec?.catno || track.uid);
  }

  // Subtle right-edge spine fold shadow (back face spine lies on +X when viewed from back)
  const rFold = g.createLinearGradient(S - 14, 0, S, 0);
  rFold.addColorStop(0, 'rgba(0,0,0,0)'); rFold.addColorStop(0.55, 'rgba(0,0,0,0.14)'); rFold.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = rFold; g.fillRect(S - 14, 0, 14, S);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso(); tex.needsUpdate = true;
  return tex;
}

/* iOS-Safari-safe high-contrast monochrome editorial portrait processor (zero ctx.filter!) */
function makeMonoPortraitCanvas(img, targetW, targetH) {
  if (!img || !img.naturalWidth) return null;
  const c = document.createElement('canvas'); c.width = targetW; c.height = targetH;
  const g = c.getContext('2d', { willReadFrequently: true });
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const scale = Math.max(targetW / iw, targetH / ih);
  const dw = iw * scale, dh = ih * scale;
  // Bias crop slightly upward for human portraits so faces are framed cleanly!
  g.drawImage(img, (targetW - dw) / 2, Math.min(0, (targetH - dh) * 0.24), dw, dh);
  try {
    const id = g.getImageData(0, 0, targetW, targetH);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // Editorial darkroom S-curve contrast (matches monochrome portraits in Hollywood's Bleeding!)
      const v = clamp(((lum - 122) * 1.42) + 122, 10, 242);
      d[i] = v; d[i + 1] = v * 0.985; d[i + 2] = v * 0.965;
    }
    g.putImageData(id, 0, 0);
  } catch (e) {}
  return c;
}

function drawWrappedLines(g, text, x, y, maxW, lineH, maxLines = 12) {
  if (!text) return y;
  const words = String(text).split(/\s+/);
  let line = '', drawn = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (g.measureText(test).width > maxW && line) {
      g.fillText(line, x, y, maxW);
      y += lineH; drawn++;
      if (drawn >= maxLines) return y;
      line = words[i];
    } else {
      line = test;
    }
  }
  if (line && drawn < maxLines) { g.fillText(line, x, y, maxW); y += lineH; }
  return y;
}

/* Sample dominant outer-margin paper tone & contrasting ink from a real insert scan */
function samplePaperTone(img) {
  const fb = { bg: '#19191e', ink: '#f0ece4', ink2: 'rgba(240,236,228,0.62)', rule: 'rgba(240,236,228,0.16)', isLight: false };
  if (!img || !img.naturalWidth) return fb;
  try {
    const S = 32, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    let r = 0, gr = 0, b = 0, n = 0;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (x < 3 || x >= S - 3 || y < 3 || y >= S - 3) {
          const idx = (y * S + x) * 4;
          r += d[idx]; gr += d[idx + 1]; b += d[idx + 2]; n++;
        }
      }
    }
    if (!n) return fb;
    const bg = rgbToHex(r / n, gr / n, b / n);
    const isLight = luminance(bg) > 0.54;
    return {
      bg, isLight,
      ink: isLight ? '#16161a' : '#f2efe9',
      ink2: isLight ? 'rgba(22,22,26,0.64)' : 'rgba(242,239,233,0.64)',
      rule: isLight ? 'rgba(22,22,26,0.16)' : 'rgba(242,239,233,0.16)',
    };
  } catch (e) { return fb; }
}

/* Split a wide gatefold canvas cleanly into Left & Right hinged panel CanvasTextures */
function splitGatefoldCanvasTextures(srcCanvas, isBackFace = false) {
  const halfW = Math.floor(srcCanvas.width / 2);
  const H = srcCanvas.height;
  const makeHalf = (sx, creaseSide) => {
    const hc = document.createElement('canvas'); hc.width = halfW; hc.height = H;
    const hg = hc.getContext('2d');
    hg.drawImage(srcCanvas, sx, 0, halfW, H, 0, 0, halfW, H);
    // Realistic soft binding crease shadow along the center spine edge
    const x0 = creaseSide === 'right' ? halfW - 22 : 0;
    const x1 = creaseSide === 'right' ? halfW : 22;
    const cg = hg.createLinearGradient(x0, 0, x1, 0);
    if (creaseSide === 'right') { cg.addColorStop(0, 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(0,0,0,0.24)'); }
    else { cg.addColorStop(0, 'rgba(0,0,0,0.24)'); cg.addColorStop(1, 'rgba(0,0,0,0)'); }
    hg.fillStyle = cg; hg.fillRect(x0, 0, 22, H);
    const t = new THREE.CanvasTexture(hc);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = getMaxAniso(); t.needsUpdate = true;
    return t;
  };
  // Back face UV runs right-to-left when viewed from behind, so swap halves for seamless continuity
  const left  = makeHalf(isBackFace ? halfW : 0, isBackFace ? 'left' : 'right');
  const right = makeHalf(isBackFace ? 0 : halfW, isBackFace ? 'right' : 'left');
  return { left, right };
}

/* True-to-Package Physical 12" Printed Inner Sleeve / Booklet / Hinged Gatefold Interior:
   - PRIORITY 1: Exact REAL Cover Art Archive scans preserving TRUE aspect ratios (0.62..2.10) — zero square cropping!
   - PRIORITY 2: Tone-matched archival reverse when a real front insert exists without an archived back scan!
   - PRIORITY 3: Distinct album-authentic IRL inner sleeves! */
function buildInnerInsertTexture(track, palette, spec, coverImg, insertImg, artistImg, face = 'front', pairedFrontImg = null) {
  const S = 1024;
  const real = findRealPressing(track);
  const songs = (Array.isArray(track.tracklist) && track.tracklist.length)
    ? track.tracklist
    : [
        { num: 1, name: track.title, dur: track.durationHint ? formatTime(track.durationHint) : '3:35' },
        { num: 2, name: `${displayAlbumName(track.album || track.title)} (Part II)`, dur: '3:48' },
      ];
  const cr = (real && real.credits) ? real.credits : {
    producer: `${track.artist || 'Artist'}`,
    writer: track.artist || 'Artist',
    recordedBy: 'Studio Engineering',
    recordedAt: 'Recording Studios',
    mixedBy: 'Analog Mix Suite',
    masteredBy: 'Vinyl Lacquer Mastering',
    vocalProd: track.artist || 'Artist',
    instruments: `${track.artist || 'Artist'}`,
    pub: `℗© ${track.releaseYear || '2025'} ${spec?.recordLabel || track.artist || 'All Rights Reserved'} · ${spec?.catno || '33⅓ RPM · STEREO'}`,
  };

  if (insertImg && insertImg.naturalWidth) {
    const iw = insertImg.naturalWidth, ih = insertImg.naturalHeight;
    const ratio = clamp(iw / Math.max(1, ih), 0.62, 2.10);
    const isGatefold = ratio >= 1.45;
    let W, H;
    if (isGatefold) {
      W = 1440; H = Math.round(W / ratio);
    } else if (ratio >= 1.0) {
      W = S; H = Math.round(S / ratio);
    } else {
      H = S; W = Math.round(S * ratio);
    }
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    // Fit true aspect ratio cleanly without cropping rectangular booklets or lyric sheets!
    g.drawImage(insertImg, 0, 0, iw, ih, 0, 0, W, H);
    const sh = g.createLinearGradient(0, 0, W, H);
    sh.addColorStop(0, 'rgba(255,255,255,0.035)'); sh.addColorStop(1, 'rgba(0,0,0,0.065)');
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso();
    tex.userData = { aspect: W / H, isGatefold, canvas: c, halves: isGatefold ? splitGatefoldCanvasTextures(c, face === 'back') : null };
    tex.needsUpdate = true;
    return tex;
  }

  // Tone-matched archival reverse when Front scan is real but Back scan is not archived!
  if (face === 'back' && pairedFrontImg && pairedFrontImg.naturalWidth) {
    const iw = pairedFrontImg.naturalWidth, ih = pairedFrontImg.naturalHeight;
    const ratio = clamp(iw / Math.max(1, ih), 0.62, 2.10);
    const isGatefold = ratio >= 1.45;
    const W = isGatefold ? 1440 : (ratio >= 1.0 ? S : Math.round(S * ratio));
    const H = isGatefold ? Math.round(W / ratio) : (ratio >= 1.0 ? Math.round(S / ratio) : S);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const tone = samplePaperTone(pairedFrontImg);

    g.fillStyle = tone.bg; g.fillRect(0, 0, W, H);
    // Subtle paper vignette
    const vig = g.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.15, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    vig.addColorStop(0, tone.isLight ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)');
    vig.addColorStop(1, 'rgba(0,0,0,0.14)');
    g.fillStyle = vig; g.fillRect(0, 0, W, H);

    const pad = Math.round(Math.min(W, H) * 0.085);
    g.fillStyle = tone.ink2; g.font = `600 16px ${FONT_CANVAS}`;
    g.fillText((track.artist || '').toUpperCase(), pad, pad + 18, W - pad * 2);
    g.fillStyle = tone.ink; g.font = `700 32px ${FONT_CANVAS}`;
    g.fillText(displayAlbumName(track.album || track.title), pad, pad + 56, W - pad * 2);
    g.fillStyle = tone.rule; g.fillRect(pad, pad + 78, W - pad * 2, 1.5);

    // Two-column tracklist & archival liner notes
    const colW = isGatefold ? (W - pad * 2 - 72) / 2 : (W - pad * 2);
    let y = pad + 118;
    g.fillStyle = tone.ink2; g.font = `700 13px ${FONT_CANVAS}`;
    g.fillText('TRACKLIST & EDITION CREDITS', pad, y);
    y += 28;
    songs.slice(0, isGatefold ? 12 : 10).forEach((s, idx) => {
      g.fillStyle = tone.ink2; g.font = `500 13px ${FONT_CANVAS}`;
      g.fillText(String(s.num || (idx + 1)).padStart(2, '0'), pad, y);
      g.fillStyle = tone.ink; g.font = `500 15px ${FONT_CANVAS}`;
      g.fillText(s.name || '', pad + 32, y, colW - 86);
      if (s.dur) {
        g.fillStyle = tone.ink2; g.textAlign = 'right'; g.font = `400 13px ${FONT_CANVAS}`;
        g.fillText(s.dur, pad + colW, y); g.textAlign = 'left';
      }
      y += 30;
    });

    const notesX = isGatefold ? (pad + colW + 72) : pad;
    const notesY = isGatefold ? (pad + 118) : Math.min(H - pad - 170, y + 26);
    const notesW = isGatefold ? colW : (W - pad * 2);
    g.fillStyle = tone.ink2; g.font = `700 13px ${FONT_CANVAS}`;
    g.fillText('PRESSING SPECIFICATION', notesX, notesY);
    g.fillStyle = tone.ink; g.font = `500 15px ${FONT_CANVAS}`;
    g.fillText(`${spec?.label || '180g Original LP'}${spec?.catno ? ' · ' + spec.catno : ''}`, notesX, notesY + 26, notesW);
    g.fillStyle = tone.ink2; g.font = `400 13.5px ${FONT_CANVAS}`;
    drawWrappedLines(g, track.albumNotes || `Produced by ${cr.producer}. ${cr.pub}.`, notesX, notesY + 56, notesW, 22, isGatefold ? 10 : 4);

    // Discreet archival colophon
    g.fillStyle = tone.rule; g.fillRect(pad, H - pad - 42, W - pad * 2, 1);
    g.fillStyle = tone.ink2; g.font = `500 11.5px ${FONT_CANVAS}`;
    g.fillText('BACK SCAN NOT ARCHIVED · TONE-MATCHED ARCHIVAL CREDITS', pad, H - pad - 16, W - pad * 2);
    g.textAlign = 'right';
    g.fillText((spec?.recordLabel || '33⅓ RPM · 12" LP').toUpperCase(), W - pad, H - pad - 16);
    g.textAlign = 'left';

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso();
    tex.userData = { aspect: W / H, isGatefold, canvas: c, halves: isGatefold ? splitGatefoldCanvasTextures(c, true) : null };
    tex.needsUpdate = true;
    return tex;
  }

  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const layout = (real && real.innerLayout) || 'archival-plain';
  const rand = seededRand(hashStr((track.uid || '') + '#inner#' + face));
  const photoSrc = (artistImg && artistImg.naturalWidth) ? artistImg : coverImg;

  const finishTex = () => {
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso();
    tex.userData = { aspect: 1.0, isGatefold: false, halves: null };
    tex.needsUpdate = true;
    return tex;
  };

  // ----- LAYOUT A: Frank Ocean — Blonde (Minimalist Matte Archival White Boys Don't Cry Sleeve) -----
  if (layout === 'blonde-minimal') {
    g.fillStyle = '#f2f0eb'; g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(0,0,0,0.018)';
    for (let i = 0; i < 450; i++) g.fillRect(rand() * S, rand() * S, 2 + rand() * 14, 1);
    g.fillStyle = '#141416';
    if (face === 'front') {
      g.font = `600 13px ${FONT_CANVAS}`;
      g.fillText('blond', 64, 72);
      g.textAlign = 'right'; g.fillStyle = 'rgba(20,20,22,0.55)';
      g.font = `500 11px ${FONT_CANVAS}`; g.fillText('BOYS DON’T CRY · ISSUE 01 · BBOYS001', S - 64, 72);
      g.textAlign = 'left';
      const plate = makeMonoPortraitCanvas(photoSrc, 520, 620);
      if (plate) g.drawImage(plate, (S - 520) / 2, 160, 520, 620);
      g.fillStyle = 'rgba(20,20,22,0.68)'; g.font = `500 11px ${FONT_CANVAS}`;
      g.fillText('FRANK OCEAN  ·  180G BLACK FRIDAY PRESSING  ·  33⅓ RPM', 64, S - 74);
      g.fillStyle = 'rgba(20,20,22,0.45)'; g.font = `400 10px ${FONT_CANVAS}`;
      g.fillText(cr.pub, 64, S - 52, S - 128);
    } else {
      g.font = `700 12px ${FONT_CANVAS}`; g.fillText('CREDITS & TRACK INDEX', 64, 78);
      g.fillStyle = 'rgba(20,20,22,0.14)'; g.fillRect(64, 92, S - 128, 1);
      let y = 136;
      songs.slice(0, 17).forEach((s, idx) => {
        const col = idx < 9 ? 64 : 540;
        const row = idx < 9 ? idx : idx - 9;
        const ry = y + row * 48;
        g.fillStyle = 'rgba(20,20,22,0.42)'; g.font = `500 11px ${FONT_CANVAS}`;
        g.fillText(String(s.num || (idx + 1)).padStart(2, '0'), col, ry);
        g.fillStyle = '#141416'; g.font = `500 14px ${FONT_CANVAS}`;
        g.fillText(s.name || '', col + 34, ry, 360);
      });
      g.fillStyle = 'rgba(20,20,22,0.14)'; g.fillRect(64, S - 240, S - 128, 1);
      g.fillStyle = 'rgba(20,20,22,0.70)'; g.font = `500 11.5px ${FONT_CANVAS}`;
      drawWrappedLines(g, `PRODUCED BY ${cr.producer}. RECORDED AT ${cr.recordedAt}. MIXED BY ${cr.mixedBy}. MASTERED BY ${cr.masteredBy}.`, 64, S - 208, S - 128, 18, 5);
      g.fillStyle = 'rgba(20,20,22,0.45)'; g.font = `400 10px ${FONT_CANVAS}`;
      g.fillText(cr.pub, 64, S - 54, S - 128);
    }
    return finishTex();
  }

  // ----- LAYOUT B: Tame Impala — Currents (Glossy Charcoal & Silver Op-Art Wave Sleeve) -----
  if (layout === 'currents-opart') {
    g.fillStyle = '#111015'; g.fillRect(0, 0, S, S);
    // Iconic undulating silver/violet op-art flow lines
    g.save();
    for (let i = 0; i < 42; i++) {
      const yBase = 48 + i * 23;
      g.strokeStyle = i % 5 === 0 ? 'rgba(182,126,222,0.28)' : 'rgba(220,224,235,0.16)';
      g.lineWidth = i % 5 === 0 ? 1.8 : 1.0;
      g.beginPath();
      for (let x = 0; x <= S; x += 16) {
        const dist = Math.hypot(x - S * 0.5, yBase - S * 0.48) / 260;
        const bend = Math.exp(-dist * dist) * 62 * Math.sin(dist * 3.2 + (face === 'back' ? 1.5 : 0));
        const y = yBase + Math.sin(x * 0.011 + i * 0.18) * 14 + bend;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
    // Center matte translucent card
    g.fillStyle = 'rgba(14,12,20,0.82)'; g.fillRect(88, 110, S - 176, S - 220);
    g.strokeStyle = 'rgba(224,218,238,0.25)'; g.lineWidth = 1.2; g.strokeRect(88, 110, S - 176, S - 220);
    g.fillStyle = '#f2ecf7'; g.textAlign = 'center';
    g.font = `700 22px ${FONT_CANVAS}`; g.fillText('TAME IMPALA  ·  CURRENTS', S / 2, 170);
    g.fillStyle = '#c88ae8'; g.font = `500 11.5px ${FONT_CANVAS}`;
    g.fillText(face === 'front' ? 'ALL MUSIC WRITTEN, PERFORMED, RECORDED & MIXED BY KEVIN PARKER' : 'FREMANTLE, WESTERN AUSTRALIA  ·  B0023320-01', S / 2, 198);
    g.textAlign = 'left';
    if (face === 'front') {
      let y = 264;
      songs.slice(0, 13).forEach((s, i) => {
        const colX = i < 7 ? 136 : 540;
        const rowY = y + (i % 7) * 58;
        g.fillStyle = '#c88ae8'; g.font = `600 11px ${FONT_CANVAS}`;
        g.fillText(String(i + 1).padStart(2, '0'), colX, rowY);
        g.fillStyle = '#f2ecf7'; g.font = `600 15px ${FONT_CANVAS}`;
        g.fillText((s.name || '').toUpperCase(), colX + 32, rowY, 310);
        if (s.dur) { g.fillStyle = 'rgba(242,236,247,0.52)'; g.font = `400 11px ${FONT_CANVAS}`; g.fillText(s.dur, colX + 32, rowY + 18); }
      });
    } else {
      const mono = makeMonoPortraitCanvas(photoSrc, 340, 380);
      if (mono) g.drawImage(mono, 136, 250, 340, 380);
      g.fillStyle = '#f2ecf7'; g.font = `700 12px ${FONT_CANVAS}`; g.fillText('STUDIO & MASTERING NOTES', 514, 272);
      g.fillStyle = 'rgba(242,236,247,0.76)'; g.font = `400 13px ${FONT_CANVAS}`;
      drawWrappedLines(g, track.albumNotes || `Recorded and mixed by Kevin Parker in Fremantle, Western Australia. Mastered by ${cr.masteredBy}.`, 514, 302, 370, 20, 14);
    }
    g.fillStyle = 'rgba(242,236,247,0.48)'; g.font = `400 10px ${FONT_CANVAS}`; g.textAlign = 'center';
    g.fillText(cr.pub, S / 2, S - 134, S - 220);
    g.textAlign = 'left';
    return finishTex();
  }

  // ----- LAYOUT C: Fred again.. — ten days (London Studio Contact Sheet / Voice-Note Sleeve) -----
  if (layout === 'fred-studio') {
    g.fillStyle = '#202c40'; g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(255,255,255,0.024)';
    for (let i = 0; i < 480; i++) g.fillRect(rand() * S, rand() * S, 1 + rand() * 12, 1.2);
    g.fillStyle = '#eef2f8';
    g.font = `700 28px ${FONT_CANVAS}`; g.fillText('ten days', 64, 92);
    g.fillStyle = 'rgba(238,242,248,0.62)'; g.font = `500 12px ${FONT_CANVAS}`;
    g.fillText('fred again..  ·  TEN001  ·  ATLANTIC RECORDS UK', 64, 118);
    g.fillStyle = 'rgba(238,242,248,0.18)'; g.fillRect(64, 140, S - 128, 1);
    if (face === 'front') {
      const mono = makeMonoPortraitCanvas(photoSrc, 420, 420);
      if (mono) g.drawImage(mono, 64, 182, 420, 420);
      let y = 204;
      songs.slice(0, 10).forEach((s, i) => {
        g.fillStyle = 'rgba(238,242,248,0.50)'; g.font = `500 11px ${FONT_CANVAS}`;
        g.fillText(`DAY ${String(i + 1).padStart(2, '0')}`, 524, y);
        g.fillStyle = '#eef2f8'; g.font = `600 15px ${FONT_CANVAS}`;
        g.fillText(s.name || '', 596, y, 350);
        y += 42;
      });
      g.fillStyle = 'rgba(238,242,248,0.65)'; g.font = `400 13px ${FONT_CANVAS}`;
      drawWrappedLines(g, track.albumNotes || 'Ten songs about ten intimate days. Recorded across London and on location.', 64, 650, S - 128, 22, 6);
    } else {
      g.fillStyle = 'rgba(238,242,248,0.78)'; g.font = `500 13px ${FONT_CANVAS}`;
      drawWrappedLines(g, `PRODUCED BY ${cr.producer}\nRECORDED AT ${cr.recordedAt}\nMIXED BY ${cr.mixedBy}\nMASTERED BY ${cr.masteredBy}`, 64, 210, S - 128, 28, 8);
    }
    g.fillStyle = 'rgba(238,242,248,0.45)'; g.font = `400 10px ${FONT_CANVAS}`;
    g.fillText(cr.pub, 64, S - 56, S - 128);
    return finishTex();
  }

  // ----- LAYOUT D: Honest Die-Cut Archival Matte Poly-Lined Inner Paper Sleeve (Default when no CAA inner scan exists) -----
  if (layout !== 'hollywood-credits') {
    // Authentic heavyweight off-white archival anti-static paper inner sleeve
    g.fillStyle = '#eae5d9'; g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(0,0,0,0.022)';
    for (let i = 0; i < 600; i++) g.fillRect(rand() * S, rand() * S, 1 + rand() * 16, 1.1);
    // Folded glue-flap side seams (authentic paper inner sleeve construction!)
    g.strokeStyle = 'rgba(30,26,22,0.09)'; g.lineWidth = 2;
    g.strokeRect(22, 16, S - 44, S - 32);
    // Center 100mm die-cut circular inspection window (reveals archival dark poly liner inside)
    const holeR = S * 0.168;
    g.save();
    const holeGrad = g.createRadialGradient(S / 2, S / 2, holeR * 0.2, S / 2, S / 2, holeR);
    holeGrad.addColorStop(0, '#18181c'); holeGrad.addColorStop(0.88, '#121216'); holeGrad.addColorStop(1, '#09090b');
    g.fillStyle = holeGrad;
    g.beginPath(); g.arc(S / 2, S / 2, holeR, 0, Math.PI * 2); g.fill();
    // Subtle translucent poly-liner sheen across die-cut circle + crisp paper die-cut bevel
    const sheen = g.createLinearGradient(S / 2 - holeR, S / 2 - holeR, S / 2 + holeR, S / 2 + holeR);
    sheen.addColorStop(0, 'rgba(255,255,255,0.09)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(255,255,255,0.05)');
    g.fillStyle = sheen; g.fill();
    g.strokeStyle = 'rgba(25,22,18,0.28)'; g.lineWidth = 2.5; g.stroke();
    g.restore();
    // Subtle thumb-notch curve at top opening edge
    g.fillStyle = '#d8d2c4';
    g.beginPath(); g.arc(S / 2, 0, 56, 0, Math.PI); g.fill();
    // Discreet archival pressing plant stamp in bottom corners (no fake artist layouts!)
    g.fillStyle = 'rgba(30,26,22,0.44)'; g.font = `600 11px ${FONT_CANVAS}`;
    g.fillText(`${(spec?.recordLabel || 'ARCHIVAL 12" POLY-LINED INNER SLEEVE').toUpperCase()}`, 54, S - 56, 460);
    g.textAlign = 'right';
    g.fillText(`${(spec?.catno || 'ANTI-STATIC · 33⅓ RPM').toUpperCase()}`, S - 54, S - 56);
    g.textAlign = 'left';
    g.fillStyle = 'rgba(30,26,22,0.34)'; g.font = `400 9.5px ${FONT_CANVAS}`;
    g.fillText('ARCHIVAL INNER SLEEVE · HANDLE RECORD BY OUTER EDGES ONLY', 54, S - 36);
    return finishTex();
  }

  // ----- LAYOUT E: Post Malone — Hollywood's Bleeding EXACT Crimson 3-Column Printed Inner Sleeve -----
  const paper  = (real && real.innerBg)     ? real.innerBg     : '#c5261a';
  const isLightPaper = luminance(paper) > 0.30;
  const ink    = (real && real.innerInk)    ? real.innerInk    : '#110a09';
  const ink2   = isLightPaper ? 'rgba(18,13,12,0.74)' : 'rgba(239,234,224,0.74)';
  const barBg  = (real && real.innerBarBg)  ? real.innerBarBg  : '#110a09';
  const barInk = (real && real.innerBarInk) ? real.innerBarInk : paper;

  // Full-bleed printed heavyweight inner sleeve stock
  g.fillStyle = paper; g.fillRect(0, 0, S, S);
  g.fillStyle = isLightPaper ? 'rgba(0,0,0,0.028)' : 'rgba(255,255,255,0.022)';
  for (let i = 0; i < 650; i++) g.fillRect(rand() * S, rand() * S, 1 + rand() * 14, 1.2);

  // Subtle physical paper edge lighting & inner-sleeve perimeter crease
  const topLight = g.createLinearGradient(0, 0, 0, 26);
  topLight.addColorStop(0, 'rgba(255,255,255,0.12)'); topLight.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = topLight; g.fillRect(0, 0, S, 26);
  const btmShade = g.createLinearGradient(0, S - 24, 0, S);
  btmShade.addColorStop(0, 'rgba(0,0,0,0)'); btmShade.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = btmShade; g.fillRect(0, S - 24, S, 24);

  const splitAt = Math.max(1, Math.ceil(songs.length / 2));
  const sideA = songs.slice(0, splitAt);
  const sideB = songs.slice(splitAt);

  const drawCreditSubHead = (txt, x, y, maxW) => {
    g.fillStyle = ink;
    g.font = `700 10.5px ${FONT_CANVAS}`;
    g.fillText(txt, x, y, maxW);
    const tw = Math.min(maxW, g.measureText(txt).width);
    g.fillRect(x, y + 2, tw, 0.9);
    return y + 13.5;
  };

  // Authentic Hollywood's Bleeding-style track production block: solid bar + 2 tight credit sub-columns!
  const drawTrackBlock = (song, displayNum, x, y, colW, maxH) => {
    const startY = y;
    // Solid horizontal track title bar (e.g. "1 HOLLYWOOD'S BLEEDING")
    g.fillStyle = barBg;
    g.fillRect(x, y, colW, 19);
    g.fillStyle = barInk;
    g.font = `700 11.5px ${FONT_CANVAS}`;
    const barTitle = `${displayNum}  ${(song.name || '').toUpperCase()}`;
    g.fillText(barTitle, x + 7, y + 13.5, colW - 14);
    y += 30;

    const subGap = 12;
    const subW = (colW - subGap) / 2;
    const lx = x, rx = x + subW + subGap;
    let ly = y, ry = y;

    // Left credit subcolumn
    ly = drawCreditSubHead('PRODUCED BY', lx, ly, subW);
    g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
    ly = drawWrappedLines(g, cr.producer, lx, ly, subW, 12, 2) + 5;

    ly = drawCreditSubHead('WRITTEN BY', lx, ly, subW);
    g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
    ly = drawWrappedLines(g, cr.writer, lx, ly, subW, 12, 2) + 5;

    ly = drawCreditSubHead('RECORDED BY', lx, ly, subW);
    g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
    ly = drawWrappedLines(g, cr.recordedBy, lx, ly, subW, 12, 1) + 5;

    if (ly - startY < maxH - 36) {
      ly = drawCreditSubHead('RECORDED AT', lx, ly, subW);
      g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
      ly = drawWrappedLines(g, cr.recordedAt, lx, ly, subW, 12, 2) + 5;
    }
    if (ly - startY < maxH - 26) {
      ly = drawCreditSubHead('VOCAL PRODUCTION BY', lx, ly, subW);
      g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
      ly = drawWrappedLines(g, cr.vocalProd, lx, ly, subW, 12, 1) + 4;
    }

    // Right credit subcolumn
    ry = drawCreditSubHead('PROGRAMMING & INSTRUMENTS', rx, ry, subW);
    g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
    ry = drawWrappedLines(g, cr.instruments, rx, ry, subW, 12, 2) + 5;

    ry = drawCreditSubHead('MIXED BY', rx, ry, subW);
    g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
    ry = drawWrappedLines(g, cr.mixedBy, rx, ry, subW, 12, 3) + 5;

    ry = drawCreditSubHead('MASTERED BY', rx, ry, subW);
    g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
    ry = drawWrappedLines(g, cr.masteredBy, rx, ry, subW, 12, 2) + 6;

    if (ry - startY < maxH - 18) {
      g.fillStyle = ink2; g.font = `400 7.8px ${FONT_CANVAS}`;
      ry = drawWrappedLines(g, cr.pub, rx, ry, subW, 9.5, 3);
    }
    return Math.max(ly, ry) + 12;
  };

  const drawSideHeader = (label, x, y, colW) => {
    g.fillStyle = ink;
    g.beginPath(); g.arc(x + 8, y - 6, 7.5, 0, Math.PI * 2); g.fill();
    g.font = `600 19px ${FONT_CANVAS}`; g.textAlign = 'center';
    g.fillText(label, x + colW * 0.52, y);
    g.textAlign = 'left';
    return y + 18;
  };

  const margin = 30, gutter = 28;
  const colW = (S - margin * 2 - gutter * 2) / 3;
  const col1X = margin;
  const col2X = margin + colW + gutter;
  const col3X = margin + (colW + gutter) * 2;

  if (face === 'front') {
    // ===== COLUMN 1: ● SIDE A + Tracks 1–4 =====
    let y1 = drawSideHeader('SIDE A', col1X, 42, colW);
    sideA.slice(0, 4).forEach((s, idx) => {
      if (y1 < S - 130) y1 = drawTrackBlock(s, idx + 1, col1X, y1, colW, 224);
    });

    // ===== COLUMN 2: Track 5 + Center Horizontal Monochrome Portrait + ● SIDE B + Side B Tracks 1–2 =====
    let y2 = 28;
    if (sideA[4]) {
      y2 = drawTrackBlock(sideA[4], 5, col2X, y2, colW, 210);
    } else {
      // Album edition colophon when Side A has <= 4 tracks
      g.fillStyle = barBg; g.fillRect(col2X, y2, colW, 20);
      g.fillStyle = barInk; g.font = `700 11.5px ${FONT_CANVAS}`;
      g.fillText(`${(track.artist || '').toUpperCase()} — ${displayAlbumName(track.album || track.title).toUpperCase()}`, col2X + 7, y2 + 14, colW - 14);
      y2 += 34;
      g.fillStyle = ink2; g.font = `500 10.5px ${FONT_CANVAS}`;
      y2 = drawWrappedLines(g, `${spec?.label || '180g Original LP'} · ${spec?.recordLabel || 'STEREO'} · ${spec?.catno || '33⅓ RPM'}`, col2X, y2, colW, 14, 3) + 12;
    }

    // Embedded horizontal high-contrast monochrome editorial portrait right above SIDE B (like Hollywood's Bleeding!)
    const p1Y = Math.max(y2 + 6, 252);
    const p1H = 148;
    const mono1 = makeMonoPortraitCanvas(photoSrc, Math.round(colW), p1H);
    if (mono1) g.drawImage(mono1, col2X, p1Y, colW, p1H);
    else { g.fillStyle = '#181414'; g.fillRect(col2X, p1Y, colW, p1H); }

    let y2b = drawSideHeader('SIDE B', col2X, p1Y + p1H + 34, colW);
    const bList = sideB.length ? sideB : sideA;
    bList.slice(0, 2).forEach((s, idx) => {
      if (y2b < S - 140) y2b = drawTrackBlock(s, idx + 1, col2X, y2b, colW, 232);
    });

    // ===== COLUMN 3: Side B Tracks 3–4 + Bottom-Right Arched Monochrome Portrait + Registration Dots =====
    let y3 = 28;
    const bRest = bList.slice(2, 4);
    if (bRest.length) {
      bRest.forEach((s, idx) => {
        if (y3 < 540) y3 = drawTrackBlock(s, idx + 3, col3X, y3, colW, 240);
      });
    } else {
      // Full credits & publishing block if short EP/single
      y3 = drawCreditSubHead('ALBUM EDITION & PRODUCTION', col3X, y3 + 12, colW);
      g.fillStyle = ink2; g.font = `500 11px ${FONT_CANVAS}`;
      y3 = drawWrappedLines(g, `${displayAlbumName(track.album || track.title)} by ${track.artist}. ${cr.pub}`, col3X, y3, colW, 16, 8) + 20;
    }

    // Iconic arched darkroom portrait frame in bottom-right corner (exact silhouette from Hollywood's Bleeding!)
    const archW = Math.round(colW * 0.62);
    const archH = 296;
    const archX = col3X + Math.round((colW - archW) * 0.64);
    const archY = S - 94 - archH;
    const archSrc = (coverImg && coverImg.naturalWidth && artistImg && artistImg.naturalWidth) ? artistImg : photoSrc;
    const mono2 = makeMonoPortraitCanvas(archSrc, archW, archH);
    g.save();
    g.beginPath();
    g.arc(archX + archW / 2, archY + archW / 2, archW / 2, Math.PI, 0, false);
    g.lineTo(archX + archW, archY + archH);
    g.lineTo(archX, archY + archH);
    g.closePath();
    g.clip();
    if (mono2) g.drawImage(mono2, archX, archY, archW, archH);
    else { g.fillStyle = '#151212'; g.fillRect(archX, archY, archW, archH); }
    g.restore();

    // Authentic bottom-right print registration marks: (01) (02)  ●
    g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 1.2;
    const regY = S - 36;
    ['01', '02'].forEach((num, idx) => {
      const rx = col3X + colW - 148 + idx * 24;
      g.beginPath(); g.arc(rx, regY, 9.5, 0, Math.PI * 2); g.stroke();
      g.font = `600 8px ${FONT_CANVAS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(num, rx, regY + 0.5);
    });
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.beginPath(); g.arc(col3X + colW - 10, regY, 8.5, 0, Math.PI * 2); g.fill();
  } else {
    // ===== REVERSE SIDE OF PRINTED INNER SLEEVE (visible when user orbits Inside · 360° by 180°!) =====
    const pad = 42;
    // Top typographic bar across full inner sleeve
    g.fillStyle = barBg; g.fillRect(pad, pad, S - pad * 2, 26);
    g.fillStyle = barInk; g.font = `700 13.5px ${FONT_CANVAS}`;
    g.fillText(`${(track.artist || '').toUpperCase()}  —  ${displayAlbumName(track.album || track.title).toUpperCase()}`, pad + 12, pad + 18, S - pad * 2 - 180);
    g.textAlign = 'right';
    g.fillText(`${(spec?.catno || '33⅓ RPM · 12" LP').toUpperCase()}`, S - pad - 12, pad + 18);
    g.textAlign = 'left';

    // Left half: Dramatic full-height high-contrast editorial plate + caption
    const plateW = 438, plateH = 540, plateY = 102;
    const monoLarge = makeMonoPortraitCanvas(photoSrc || coverImg, plateW, plateH);
    if (monoLarge) g.drawImage(monoLarge, pad, plateY, plateW, plateH);
    else { g.fillStyle = '#181414'; g.fillRect(pad, plateY, plateW, plateH); }
    g.strokeStyle = ink; g.lineWidth = 1.4; g.strokeRect(pad, plateY, plateW, plateH);

    // Liner notes caption underneath portrait
    g.fillStyle = ink; g.font = `700 12px ${FONT_CANVAS}`;
    g.fillText('ARCHIVE LINER NOTES & CREDITS', pad, plateY + plateH + 34);
    g.fillStyle = ink2; g.font = `500 12.5px ${FONT_CANVAS}`;
    const notes = track.albumNotes || `${displayAlbumName(track.album || track.title)} by ${track.artist}, pressed on ${spec?.label || '180g Original Black LP'}. Recorded at ${cr.recordedAt}. Mixed by ${cr.mixedBy}. Mastered by ${cr.masteredBy}.`;
    drawWrappedLines(g, notes, pad, plateY + plateH + 58, plateW, 18, 12);

    // Right half: Remaining album tracks (or complete tracklist) with full studio production block
    const rx = pad + plateW + 38, rw = S - rx - pad;
    let ry = 102;
    const extraTracks = songs.slice(9).length ? songs.slice(9) : songs.slice(0, 4);
    ry = drawSideHeader(songs.length > 9 ? 'SIDE C / D' : 'FULL CREDITS', rx, ry + 14, rw);
    extraTracks.slice(0, 3).forEach((s, idx) => {
      if (ry < S - 240) ry = drawTrackBlock(s, s.num || (idx + 1), rx, ry, rw, 232);
    });

    // Bottom colophon box on right
    const boxY = S - 190;
    g.strokeStyle = ink; g.lineWidth = 1.2; g.strokeRect(rx, boxY, rw, 128);
    g.fillStyle = ink; g.font = `700 11.5px ${FONT_CANVAS}`;
    g.fillText('PRESSING SPECIFICATION', rx + 16, boxY + 26);
    g.fillStyle = ink2; g.font = `500 11px ${FONT_CANVAS}`;
    g.fillText(`EDITION: ${(spec?.label || '180g Original LP').toUpperCase()}`, rx + 16, boxY + 48, rw - 32);
    g.fillText(`LABEL: ${(spec?.recordLabel || 'STEREO').toUpperCase()}  ·  CAT: ${(spec?.catno || '—').toUpperCase()}`, rx + 16, boxY + 66, rw - 32);
    g.font = `400 9.5px ${FONT_CANVAS}`;
    drawWrappedLines(g, cr.pub, rx + 16, boxY + 88, rw - 32, 13, 3);

    // Bottom registration footer
    g.fillStyle = ink;
    g.beginPath(); g.arc(S - pad - 10, S - 36, 8.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = ink2; g.font = `500 10px ${FONT_CANVAS}`;
    g.fillText('PRINTED IN U.S.A. · HANDLE VINYL BY OUTER EDGES ONLY · STORE VERTICALLY', pad, S - 32);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso(); tex.needsUpdate = true;
  return tex;
}

/* Authentic true-to-life slim vinyl SPINE texture (modeled directly on image_3.png!):
   - Uses real Cover Art Archive Spine scan when available
   - Otherwise wraps the actual leftmost edge color of the album jacket, prints the real record-label
     catalog number (e.g. 19075965221, 830 264-1, 88883716861), real Artist & Album in Neue Haas Grotesk,
     and real Record Label (MERCURY, COLUMBIA, WARNER BROS., ATLANTIC) — ZERO fake "LP-01 / LUUP" stamps! */
function buildSleeveSpineTexture(track, palette, spec, spineImg) {
  const W = 64, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');

  if (spineImg && spineImg.naturalWidth) {
    g.drawImage(spineImg, 0, 0, W, H);
  } else {
    const real = findRealPressing(track);
    const bg = (real && real.spineBg) ? real.spineBg : (palette.spine || '#1a1a1f');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    // Authentic slight cardboard spine crease & clear poly-sleeve catchlight along edges
    const grad = g.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.26)');
    grad.addColorStop(0.14, 'rgba(255,255,255,0.04)');
    grad.addColorStop(0.86, 'rgba(0,0,0,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);

    const isLight = luminance(bg) > 0.52;
    const ink = (real && real.spineInk) ? real.spineInk : (isLight ? '#121215' : '#f2efe9');
    const muted = isLight ? 'rgba(18,18,21,0.68)' : 'rgba(242,239,233,0.68)';

    g.save();
    g.translate(W / 2, H / 2);
    g.rotate(Math.PI / 2);
    g.textBaseline = 'middle';

    if (real && real.spineDisplay) {
      // Exact authentic real-life spine layout (e.g. IGOR, Call Me If You Get Lost, ten days)
      g.fillStyle = ink;
      g.font = `600 17px ${FONT_CANVAS}`;
      g.textAlign = 'center';
      g.fillText(real.spineDisplay, 0, 0);
    } else {
      const cat = (spec.catno || '').toUpperCase().slice(0, 14);
      const recLbl = (spec.recordLabel || '').toUpperCase().slice(0, 14);
      const albumClean = displayAlbumName(track.album || track.title).toUpperCase();
      const artistClean = (track.artist || '').toUpperCase();

      // Top: real catalog number
      if (cat) {
        g.fillStyle = muted;
        g.font = `500 13.5px ${FONT_CANVAS}`;
        g.textAlign = 'left';
        g.fillText(cat, -H / 2 + 18, 0);
      }
      // Center: Artist  Album
      g.fillStyle = ink;
      g.font = `600 16.5px ${FONT_CANVAS}`;
      g.textAlign = 'center';
      const mainText = `${artistClean}   ${albumClean}`.slice(0, 34);
      g.fillText(mainText, 0, 0);
      // Bottom: real record label
      if (recLbl) {
        g.fillStyle = (real && real.spineAccent) ? real.spineAccent : muted;
        g.font = `600 12.5px ${FONT_CANVAS}`;
        g.textAlign = 'right';
        g.fillText(recLbl, H / 2 - 18, 0);
      }
    }
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = getMaxAniso(); tex.needsUpdate = true;
  return tex;
}

function buildSleeveOpenEdgeTexture(palette) {
  const W = 48, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = shadeHex(palette.spine || '#202024', 18); g.fillRect(0, 0, W, H);
  g.fillStyle = '#050507'; g.fillRect(8, 6, W - 16, H - 12);
  g.fillStyle = 'rgba(232, 224, 208, 0.28)';
  g.fillRect(11, 14, 4, H - 28); g.fillRect(W - 15, 14, 4, H - 28);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}


export {
  buildPaperGrainTextures, buildLabelStamperBump, buildTonearmShadowTex,
  makeFbmNoise2D, buildVinylArtTexture, drawArcText, buildCenterLabelTexture,
  buildSleeveFrontTexture, drawBarcodeBox, buildSleeveBackTexture,
  makeMonoPortraitCanvas, drawWrappedLines, samplePaperTone,
  splitGatefoldCanvasTextures, buildInnerInsertTexture,
  buildSleeveSpineTexture, buildSleeveOpenEdgeTexture,
};
