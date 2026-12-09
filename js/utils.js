/* ==========================================================================
   LUUP · js/utils.js — Shared SVG Icons, Math, Color, Formatting & CORS Loader
   ========================================================================== */

const PLAY_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const PLAY_SM_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const PAUSE_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const PAUSE_SM_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const HEART_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 1 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>';
const HEART_FILL_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21l-8.8-8.6a5.5 5.5 0 1 1 7.8-7.8l1 1 1-1a5.5 5.5 0 1 1 7.8 7.8L12 21z"/></svg>';
const SHUFFLE_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>';
const REPEAT_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
const REPEAT_ONE_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><text x="12" y="15.5" font-size="8" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle">1</text></svg>';
const ADD_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
const FOLEY_ON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
const FOLEY_OFF_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

const FONT_CANVAS = '"Neue Haas Grotesk Display Pro", "Neue Haas Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif';
const $ = id => document.getElementById(id);
const ytThumb = id => id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '';
const isYtFallbackArt = u => !u || String(u).includes('i.ytimg.com') || String(u).includes('googleusercontent.com');
const escHtml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escAttr = s => escHtml(s).replace(/'/g, '&#39;');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const formatTime = sec => {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec), m = Math.floor(s / 60), r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
};
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < String(s).length; i++) { h ^= String(s).charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function seededRand(seed) {
  let t = (seed + 0x6D2B79F5) | 0;
  return () => {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hexToRgb(hex) {
  const h = String(hex || '#18181b').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}
function mixHex(c1, c2, t) {
  const a = hexToRgb(c1), b = hexToRgb(c2);
  return rgbToHex(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t));
}
function shadeHex(hex, amt) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r + amt, g + amt, b + amt);
}
function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function displayAlbumName(name) {
  return String(name || '')
    .replace(/\s*[\(\[]\s*[^)\]]*(anniversary|deluxe|remaster|edition|expanded|bonus|version|special|super)[^)\]]*[\)\]]/gi, '')
    .trim() || name;
}

export function lerpSnap(a, b, k, eps = 0.0005) {
  const v = lerp(a, b, k);
  return Math.abs(v - b) < eps ? b : v;
}

function cleanForMeta(title = '', artist = '') {
  const t = String(title).replace(/\((feat\.|ft\.|with|official|audio|lyrics|music video|visualizer|remaster|explicit|clean)[^)]*\)/gi, '').replace(/\[[^\]]*\]/g, '').replace(/\s+(feat\.|ft\.)\s+.*$/i, '').trim();
  const a = String(artist).replace(/\s*-\s*Topic$/i, '').replace(/\b(VEVO|Official)\b/gi, '').replace(/\s+(feat\.|ft\.|&|x)\s+.*$/i, '').trim();
  return { cleanTitle: t || title, cleanArtist: (a && a.toLowerCase() !== 'youtube') ? a : '' };
}


const loadedImageCache = new Map();
const failedImageUrls = new Set();
function corsUrl(url) {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
  const safe = url.replace(/^http:\/\//i, 'https://');
  return safe + (safe.includes('?') ? '&' : '?') + 'luup_cors=1';
}
function loadCorsImage(url) {
  if (!url) return Promise.resolve(null);
  const key = url.replace(/^http:\/\//i, 'https://');
  if (loadedImageCache.has(key)) return Promise.resolve(loadedImageCache.get(key));
  if (failedImageUrls.has(key)) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 0) { loadedImageCache.set(key, img); resolve(img); }
      else { failedImageUrls.add(key); resolve(null); }
    };
    img.onerror = () => { failedImageUrls.add(key); resolve(null); };
    img.src = corsUrl(key);
  });
}


export {
  PLAY_SVG, PLAY_SM_SVG, PAUSE_SVG, PAUSE_SM_SVG,
  HEART_SVG, HEART_FILL_SVG, SHUFFLE_SVG, REPEAT_SVG, REPEAT_ONE_SVG,
  ADD_SVG, FOLEY_ON_SVG, FOLEY_OFF_SVG,
  FONT_CANVAS, $, ytThumb, isYtFallbackArt, escHtml, escAttr,
  clamp, lerp, smoothstep, formatTime, hashStr, seededRand,
  hexToRgb, rgbToHex, mixHex, shadeHex, luminance, displayAlbumName,
  cleanForMeta, loadedImageCache, failedImageUrls, corsUrl, loadCorsImage,
};
