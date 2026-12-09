/* ==========================================================================
   LUUP · js/api.js — iTunes, MusicBrainz, Cover Art Archive, Artist Portraits & Audio Search
   ========================================================================== */
import {
  clamp, formatTime, displayAlbumName, cleanForMeta, ytThumb, isYtFallbackArt,
} from './utils.js';
import {
  state, upgradeArtUrl1000, makeTrack, saveLibrary, saveCoverCache, saveWikiCache, saveMbCache,
} from './state.js';
import { findRealPressing, parsePressingVariant } from './pressings.js';

const _apiCbs = {
  onMbApplied: null,
  onMbTransientError: null,
  onTracklistUpdated: null,
  onMetaUpgraded: null,
};
export function registerApiCallbacks(cbs = {}) { Object.assign(_apiCbs, cbs); }

function parseCoverArtArchiveSet(imgs) {
  const pickUrl = im => ((im.thumbnails && (im.thumbnails['1200'] || im.thumbnails['500'] || im.thumbnails.large)) || im.image || '').replace(/^http:\/\//i, 'https://');
  const typesOf = im => Array.isArray(im.types) ? im.types : [];
  const hasType = (im, re) => typesOf(im).some(t => re.test(t));

  let frontUrl = '', backUrl = '', spineUrl = '', labelAUrl = '', labelBUrl = '', discUrl = '';
  const frontImg = imgs.find(im => im.front || hasType(im, /^front$/i));
  if (frontImg) frontUrl = pickUrl(frontImg);

  const backImg = imgs.find(im => im.back || hasType(im, /^back$/i));
  if (backImg) backUrl = pickUrl(backImg);

  const spineImg = imgs.find(im => hasType(im, /^spine$/i));
  if (spineImg) spineUrl = pickUrl(spineImg);

  // Medium scans: preserve ALL Medium URLs + parse any variant color clues from their comments!
  const mediums = imgs.filter(im => hasType(im, /^medium$/i));
  const mediumUrls = mediums.map(im => ({ url: pickUrl(im), comment: im.comment || '' })).filter(m => m.url);
  const mediumCommentText = mediums.map(im => im.comment || '').join(' ');
  const variantFromMedia = parsePressingVariant(mediumCommentText);

  // Only assign explicit labelAUrl/labelBUrl immediately when comment explicitly mentions label or Side A/B (1/2)
  // Otherwise leave unclassified mediums in mediumUrls[] so classifyMediumScan() routes full discs vs 100mm labels accurately!
  const medA = mediums.find(im => /\b(side\s*(a|1)|label\s*(a|1))\b/i.test(im.comment || '') && !/\b(full\s*disc|vinyl\s*photo)\b/i.test(im.comment || ''));
  const medB = mediums.find(im => /\b(side\s*(b|2)|label\s*(b|2))\b/i.test(im.comment || '') && !/\b(full\s*disc|vinyl\s*photo)\b/i.test(im.comment || ''));
  const medFull = mediums.find(im => /\b(disc|vinyl|record|lp|wax|color|splatter|marble|clear|glitter)\b/i.test(im.comment || '') && !/\blabel\b/i.test(im.comment || ''));
  if (medA) labelAUrl = pickUrl(medA);
  if (medB) labelBUrl = pickUrl(medB);
  if (medFull) discUrl = pickUrl(medFull);
  else if (mediumUrls.length >= 1 && !labelAUrl && !labelBUrl) discUrl = mediumUrls[0].url;

  // Clean Multi-Insert Stack: strictly reject hype stickers, barcodes, obi strips, watermarks, and front/back duplicates!
  const seenUrls = new Set([frontUrl, backUrl, spineUrl].filter(Boolean));
  const innerCandidates = imgs.filter(im => {
    const url = pickUrl(im);
    if (!url || seenUrls.has(url)) return false;
    if (im.front || im.back) return false;
    if (hasType(im, /^(front|back|medium|spine|sticker|obi|barcode|watermark|raw\/unedited|matrix\/runout|track)$/i)) return false;
    const cmt = (im.comment || '').toLowerCase();
    if (/\b(hype|sticker|barcode|upc|ean|obi|shrink|seal|outside|front\s*cover|back\s*cover|spine|matrix|runout)\b/i.test(cmt) && !/\b(inside|inner|gatefold|booklet|liner|insert)\b/i.test(cmt)) return false;
    return hasType(im, /^(liner|booklet|panel|poster|tray|other)$/i) || typesOf(im).length === 0;
  });

  const classifyInsertLabel = im => {
    const c = (im.comment || '').toLowerCase();
    if (/gatefold|spread|inside\s*cover|inner\s*gatefold/i.test(c) || hasType(im, /^panel$/i)) return 'Gatefold';
    if (/inner\s*sleeve|sleeve\s*side|dust\s*sleeve/i.test(c) || hasType(im, /^liner$/i)) return 'Inner Sleeve';
    if (/booklet|page\s*\d|lyric/i.test(c) || hasType(im, /^booklet$/i)) return 'Booklet';
    if (/poster/i.test(c) || hasType(im, /^poster$/i)) return 'Poster';
    return 'Liner Notes';
  };
  const scoreInner = im => {
    const lbl = classifyInsertLabel(im);
    const c = (im.comment || '').toLowerCase();
    if (lbl === 'Gatefold') return 110;
    if (lbl === 'Inner Sleeve') return /side\s*a|front|1\b/i.test(c) ? 102 : 96;
    if (lbl === 'Booklet') return 86;
    if (lbl === 'Poster') return 76;
    return 64;
  };
  innerCandidates.sort((a, b) => scoreInner(b) - scoreInner(a));

  // Pair consecutive non-gatefold scans of the same insert type into `{ label, frontUrl, backUrl }` items!
  const inserts = [];
  const used = new Set();
  for (let i = 0; i < innerCandidates.length && inserts.length < 6; i++) {
    if (used.has(i)) continue;
    const im = innerCandidates[i];
    const url = pickUrl(im);
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    used.add(i);
    const lbl = classifyInsertLabel(im);
    let backScan = '';
    // Pair with next matching-category scan (unless it's a standalone gatefold spread!)
    if (lbl !== 'Gatefold') {
      for (let j = i + 1; j < innerCandidates.length; j++) {
        if (used.has(j)) continue;
        const nxt = innerCandidates[j];
        const nxtUrl = pickUrl(nxt);
        if (seenUrls.has(nxtUrl)) continue;
        if (classifyInsertLabel(nxt) === lbl) {
          backScan = nxtUrl;
          seenUrls.add(nxtUrl);
          used.add(j);
          break;
        }
      }
    }
    inserts.push({ label: lbl, frontUrl: url, backUrl: backScan });
  }

  const insertFrontUrl = (inserts[0] && inserts[0].frontUrl) || '';
  const insertBackUrl  = (inserts[0] && inserts[0].backUrl)  || '';
  return { frontUrl, backUrl, spineUrl, labelAUrl, labelBUrl, discUrl, mediumUrls, variantFromMedia, insertFrontUrl, insertBackUrl, inserts };
}

const mbQueue = [];
let mbBusy = false;
let mbLastCall = 0;
const caaReleaseCache = new Map();

async function fetchReleaseCaa(mbid) {
  if (!mbid) return null;
  if (caaReleaseCache.has(mbid)) return caaReleaseCache.get(mbid);
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 4800);
    const res = await fetch(`https://coverartarchive.org/release/${encodeURIComponent(mbid)}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const cj = await res.json();
    const parsed = parseCoverArtArchiveSet((cj && cj.images) || []);
    caaReleaseCache.set(mbid, parsed);
    return parsed;
  } catch (e) { return null; }
}

function mbCacheKeyFor(track) {
  return `mb3:${(track.artist || '').toLowerCase()}|${displayAlbumName(track.album || track.title).toLowerCase()}`;
}

function enqueueRealVinylLookup(track, highPriority = false, forceVersions = false) {
  if (!track) return;
  if (track.mbChecked && (!forceVersions || (Array.isArray(track.versions) && track.versions.length > 0))) return;

  // Curated flagship manifests apply immediately for instant visual realism; still allow background MB Versions fetch when requested!
  const real = findRealPressing(track);
  if (!track.mbChecked && real && real.realSet && real.realSet.backUrl && real.realSet.insertFrontUrl && real.realSet.labelAUrl) {
    applyMbInfo(track, {
      mbReleaseId: real.realSet.mbReleaseId || '',
      barcode: real.realSet.barcode || real.barcode || '',
      catno: real.catno || '',
      label: real.recordLabel || '',
      backUrl: real.realSet.backUrl,
      spineUrl: real.realSet.spineUrl || '',
      insertFrontUrl: real.realSet.insertFrontUrl,
      insertBackUrl: real.realSet.insertBackUrl || '',
      inserts: [{ label: 'Inner Sleeve', frontUrl: real.realSet.insertFrontUrl, backUrl: real.realSet.insertBackUrl || '' }],
      labelAUrl: real.realSet.labelAUrl,
      labelBUrl: real.realSet.labelBUrl || '',
      discUrl: real.realSet.discUrl || '',
    });
    if (!forceVersions) return;
  }

  const key = mbCacheKeyFor(track);
  if (state.mbCache[key] && state.mbCache[key] !== null) {
    applyMbInfo(track, state.mbCache[key]);
    return;
  }

  // Preempt mbQueue: if already queued and now highPriority, move it straight to the front!
  const existingIdx = mbQueue.findIndex(q => q.track.uid === track.uid);
  if (existingIdx >= 0) {
    if (highPriority && existingIdx > 0) {
      const [item] = mbQueue.splice(existingIdx, 1);
      item.track = track;
      mbQueue.unshift(item);
    }
    drainMbQueue();
    return;
  }
  if (highPriority) mbQueue.unshift({ track, key });
  else mbQueue.push({ track, key });
  drainMbQueue();
}

function refreshTrackArchive(track) {
  if (!track) return;
  const key = mbCacheKeyFor(track);
  delete state.mbCache[key];
  saveMbCache();
  if (track.mbReleaseId) caaReleaseCache.delete(track.mbReleaseId);
  if (Array.isArray(track.versions)) {
    track.versions.forEach(v => { if (v && v.mbid) caaReleaseCache.delete(v.mbid); });
  }
  if (track.collectionId) {
    delete state.coverCache['tl:' + track.collectionId];
    saveCoverCache();
  }
  Object.assign(track, {
    mbChecked: false, mbReleaseId: '', mbBarcode: '', mbCatno: '', mbLabel: '',
    mbMediumUrl: '', mbDiscUrl: '', mbLabelAUrl: '', mbLabelBUrl: '',
    mbBackUrl: '', mbSpineUrl: '', mbInsertUrl: '', mbInsertFrontUrl: '', mbInsertBackUrl: '',
    mbInserts: [], mbMediumUrls: [], mbVariant: null, versions: [], tracklist: [],
  });
  saveLibrary();
  enqueueRealVinylLookup(track, true, true);
  fetchAlbumTracklist(track);
}

function applyMbInfo(track, info) {
  track.mbChecked = true;
  if (info) {
    if (info.mbReleaseId && !track.mbReleaseId) track.mbReleaseId = info.mbReleaseId;
    if (info.barcode && !track.mbBarcode)       track.mbBarcode   = info.barcode;
    if (info.catno && !track.mbCatno)           track.mbCatno     = info.catno;
    if (info.label && !track.mbLabel)           track.mbLabel     = info.label;
    if ((info.discUrl || info.mediumUrl) && !track.mbDiscUrl) track.mbDiscUrl = track.mbMediumUrl = (info.discUrl || info.mediumUrl);
    if (info.labelAUrl && !track.mbLabelAUrl)   track.mbLabelAUrl = info.labelAUrl;
    if (info.labelBUrl && !track.mbLabelBUrl)   track.mbLabelBUrl = info.labelBUrl;
    if (info.backUrl && !track.mbBackUrl)       track.mbBackUrl   = info.backUrl;
    if (info.spineUrl && !track.mbSpineUrl)     track.mbSpineUrl  = info.spineUrl;
    if ((info.insertFrontUrl || info.insertUrl) && !track.mbInsertFrontUrl) track.mbInsertFrontUrl = track.mbInsertUrl = (info.insertFrontUrl || info.insertUrl);
    if (info.insertBackUrl && !track.mbInsertBackUrl) track.mbInsertBackUrl = info.insertBackUrl;
    if (Array.isArray(info.inserts) && info.inserts.length && (!Array.isArray(track.mbInserts) || info.inserts.length > track.mbInserts.length)) track.mbInserts = info.inserts;
    if (Array.isArray(info.mediumUrls) && info.mediumUrls.length) track.mbMediumUrls = info.mediumUrls;
    if (info.variant && !track.mbVariant)       track.mbVariant   = info.variant;
    if (Array.isArray(info.versions) && info.versions.length) track.versions = info.versions;
  }
  saveLibrary();
  if (_apiCbs.onMbApplied) _apiCbs.onMbApplied(track);
}


async function drainMbQueue() {
  if (mbBusy || !mbQueue.length) return;
  mbBusy = true;
  while (mbQueue.length) {
    const { track, key } = mbQueue.shift();
    if (state.mbCache[key] && state.mbCache[key] !== null) { applyMbInfo(track, state.mbCache[key]); continue; }
    const wait = Math.max(0, 1250 - (Date.now() - mbLastCall));
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    mbLastCall = Date.now();
    const info = await fetchMusicBrainzVinyl(track);
    if (info === null) {
      // Transient 503/429/network/timeout error: NEVER poison state.mbCache! Leave track.mbChecked=false for clean retry.
      if (_apiCbs.onMbTransientError) _apiCbs.onMbTransientError(track);
      continue;
    }
    state.mbCache[key] = info;
    saveMbCache();
    applyMbInfo(track, info);
  }
  mbBusy = false;
}

async function mbFetchJson(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    if (res.status === 429 || res.status >= 500) return { ok: false, transient: true, data: null };
    if (!res.ok) return { ok: false, transient: false, data: null };
    const data = await res.json();
    return { ok: true, transient: false, data };
  } catch (e) {
    clearTimeout(timer);
    return { ok: false, transient: true, data: null };
  }
}

function normUnicode(s) {
  return String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '');
}

function pickBestReleaseGroup(groups, album, cleanArtist) {
  if (!Array.isArray(groups) || !groups.length) return null;
  const nAlb = normUnicode(album);
  const nArt = normUnicode(cleanArtist);
  let best = null, bestScore = -1;
  for (const g of groups) {
    if (!g || !g.id) continue;
    const gTitle = normUnicode(g.title || '');
    const gArtists = (Array.isArray(g['artist-credit']) ? g['artist-credit'] : [])
      .map(ac => normUnicode((ac && (ac.name || (ac.artist && ac.artist.name))) || '')).join(' ');
    let sc = Number(g.score || 0);
    if (nAlb && gTitle === nAlb) sc += 40;
    else if (nAlb && (gTitle.includes(nAlb) || nAlb.includes(gTitle))) sc += 22;
    if (nArt && gArtists.includes(nArt)) sc += 32;
    if (/^album$/i.test(g['primary-type'] || '')) sc += 12;
    if (sc > bestScore) { bestScore = sc; best = g; }
  }
  return bestScore >= 65 ? best : groups[0];
}

async function fetchMusicBrainzVinyl(track) {
  const { cleanArtist } = cleanForMeta(track.title, track.artist);
  const album = displayAlbumName(track.album || track.title);
  const empty = { mbReleaseId: '', barcode: '', catno: '', label: '', discUrl: '', labelAUrl: '', labelBUrl: '', backUrl: '', spineUrl: '', insertFrontUrl: '', insertBackUrl: '', inserts: [], mediumUrls: [], variant: null, versions: [] };
  if (!cleanArtist || !album) return empty;
  try {
    // 1. Strict quoted release-group + artist query
    const rgQuery = `releasegroup:"${album.replace(/"/g, '')}" AND artist:"${cleanArtist.replace(/"/g, '')}"`;
    const rgRes1 = await mbFetchJson(`https://musicbrainz.org/ws/2/release-group?query=${encodeURIComponent(rgQuery)}&fmt=json&limit=4`, 5800);
    if (rgRes1.transient) return null; // Transient error — do NOT poison mbCache!
    let groups = (rgRes1.ok && rgRes1.data && rgRes1.data['release-groups']) || [];

    // 2. Multi-script / fuzzy fallback for Chinese, Japanese, Korean, Cyrillic, or deluxe/variant titles
    if (!groups.length) {
      await new Promise(r => setTimeout(r, 1150));
      mbLastCall = Date.now();
      const fuzzyQ = `${album} ${cleanArtist}`.replace(/[":()\[\]]+/g, ' ').trim();
      const rgRes2 = await mbFetchJson(`https://musicbrainz.org/ws/2/release-group?query=${encodeURIComponent(fuzzyQ)}&fmt=json&limit=8`, 6000);
      if (rgRes2.transient) return null;
      groups = (rgRes2.ok && rgRes2.data && rgRes2.data['release-groups']) || [];
    }

    const rg = pickBestReleaseGroup(groups, album, cleanArtist);
    if (!rg || !rg.id) return empty; // Real 200 OK "not found"

    await new Promise(r => setTimeout(r, 1150));
    mbLastCall = Date.now();

    const relRes = await mbFetchJson(`https://musicbrainz.org/ws/2/release?release-group=${encodeURIComponent(rg.id)}&inc=media+labels&fmt=json&limit=50`, 6500);
    if (relRes.transient) return null; // Transient 503/429/timeout — do NOT poison mbCache!
    if (!relRes.ok) return empty;
    const allRels = (relRes.data && relRes.data.releases) || [];
    const vinylRels = allRels.filter(r => Array.isArray(r.media) && r.media.some(m => /vinyl/i.test(m.format || '')));
    const pool = vinylRels.length ? vinylRels : allRels;
    if (!pool.length) return empty;

    // Score every release: CAA art count + parsed pressing variant richness!
    const enriched = pool.map(r => {
      const li = (r['label-info'] && r['label-info'][0]) || {};
      const artCount = (r['cover-art-archive'] && r['cover-art-archive'].artwork) ? (r['cover-art-archive'].count || 1) : 0;
      const dis = r.disambiguation || '';
      const variant = parsePressingVariant(`${dis} ${r.title || ''}`);
      const year = r.date ? String(r.date).slice(0, 4) : '';
      const country = r.country || '';
      return {
        raw: r,
        mbid: r.id || '',
        title: r.title || album,
        country, year,
        label: (li.label && li.label.name) || '',
        catno: li['catalog-number'] || '',
        barcode: r.barcode || '',
        disambiguation: dis,
        variant,
        hasArt: artCount > 0,
        artCount,
        score: artCount * 4 + (variant ? 14 : 0) + (li['catalog-number'] ? 2 : 0),
      };
    });

    const ranked = enriched.slice().sort((a, b) => b.score - a.score);

    // Build top 6–8 distinct real-world vinyl pressing Versions for the Versions Picker!
    const versions = [];
    const seenSig = new Set();
    for (const item of ranked) {
      if (versions.length >= 8) break;
      const sig = `${item.country}|${item.year}|${(item.variant && item.variant.label) || item.disambiguation.toLowerCase().slice(0, 24)}|${item.catno}`;
      if (seenSig.has(sig)) continue;
      seenSig.add(sig);
      versions.push({
        mbid: item.mbid, title: item.title, country: item.country, year: item.year,
        label: item.label, catno: item.catno, barcode: item.barcode,
        disambiguation: item.disambiguation, variant: item.variant,
        hasArt: item.hasArt, artCount: item.artCount,
      });
    }

    const metaRel = ranked.find(r => r.catno) || ranked[0];
    const topVariant = (ranked.find(r => r.variant) || {}).variant || null;
    const out = {
      ...empty,
      mbReleaseId: ranked[0].mbid || '',
      barcode: metaRel.barcode || ranked[0].barcode || '',
      catno: metaRel.catno || '',
      label: metaRel.label || '',
      variant: topVariant,
      versions,
    };

    // Pull complete multi-part real scans from top CAA vinyl releases!
    const artRels = ranked.filter(r => r.hasArt).slice(0, 3);
    for (const rel of artRels) {
      const parsed = await fetchReleaseCaa(rel.mbid);
      if (!parsed) continue;
      const verMatch = out.versions.find(v => v.mbid === rel.mbid);
      if (verMatch) {
        verMatch.caa = parsed;
        if (!verMatch.variant && parsed.variantFromMedia) verMatch.variant = parsed.variantFromMedia;
      }
      if (!out.backUrl        && parsed.backUrl)        out.backUrl        = parsed.backUrl;
      if (!out.spineUrl       && parsed.spineUrl)       out.spineUrl       = parsed.spineUrl;
      if (!out.labelAUrl      && parsed.labelAUrl)      out.labelAUrl      = parsed.labelAUrl;
      if (!out.labelBUrl      && parsed.labelBUrl)      out.labelBUrl      = parsed.labelBUrl;
      if (!out.discUrl        && parsed.discUrl)        out.discUrl        = parsed.discUrl;
      if (!out.insertFrontUrl && parsed.insertFrontUrl) out.insertFrontUrl = parsed.insertFrontUrl;
      if (!out.insertBackUrl  && parsed.insertBackUrl)  out.insertBackUrl  = parsed.insertBackUrl;
      if (parsed.inserts && parsed.inserts.length > out.inserts.length) out.inserts = parsed.inserts;
      if (parsed.mediumUrls && parsed.mediumUrls.length > out.mediumUrls.length) out.mediumUrls = parsed.mediumUrls;
      if (!out.variant && parsed.variantFromMedia) out.variant = parsed.variantFromMedia;
      if (out.backUrl && out.inserts.length && out.labelAUrl) break;
    }
    return out;
  } catch (e) { return null; }
}

/* Fetches real album full tracklist from Apple iTunes Lookup API (for authentic Back Cover & Inner Sleeve Insert!) */
async function fetchAlbumTracklist(track) {
  if (!track || (Array.isArray(track.tracklist) && track.tracklist.length)) return track?.tracklist || [];
  const country = (track.country || 'US').toUpperCase();
  let cid = track.collectionId;
  if (!cid) {
    const info = await fetchItunesMeta(track.title, track.artist, '', track.album || '', country);
    if (info && info.collectionId) { track.collectionId = cid = info.collectionId; }
  }
  if (!cid) return [];
  const cacheKey = 'tl:' + cid;
  if (state.coverCache[cacheKey]) {
    track.tracklist = state.coverCache[cacheKey];
    if (_apiCbs.onTracklistUpdated) _apiCbs.onTracklistUpdated(track);
    return track.tracklist;
  }
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(cid)}&entity=song&country=${encodeURIComponent(country)}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return [];
    const data = await res.json();
    const rawSongs = ((data && data.results) || []).filter(r => r.wrapperType === 'track' && r.trackName);
    const songs = rawSongs
      .slice(0, 18)
      .map(r => ({ num: r.trackNumber || 0, name: r.trackName, dur: r.trackTimeMillis ? formatTime(Math.round(r.trackTimeMillis / 1000)) : '' }));
    // If album-level record lacked lead track audio preview, grab lead track preview immediately!
    if (rawSongs.length) {
      const lead = rawSongs.find(r => r.previewUrl) || rawSongs[0];
      if (!track.previewUrl && lead.previewUrl) track.previewUrl = lead.previewUrl;
      if (!track.durationHint && lead.trackTimeMillis) track.durationHint = Math.round(lead.trackTimeMillis / 1000);
      if (track.isAlbumResult && lead.trackName && (!track.title || track.title === track.album)) {
        track.title = lead.trackName;
      }
    }
    if (songs.length) {
      track.tracklist = songs;
      state.coverCache[cacheKey] = songs;
      saveCoverCache(); saveLibrary();
      if (_apiCbs.onTracklistUpdated) _apiCbs.onTracklistUpdated(track);
    }
    return songs;
  } catch (e) { return []; }
}

async function resolveAlbumRecord(track, country = 'US') {
  if (!track) return track;
  const cc = (track.country || country || 'US').toUpperCase();
  if (track.collectionId) {
    await fetchAlbumTracklist(track);
  } else {
    const info = await fetchItunesMeta(track.title, track.artist, `${track.artist} ${track.album || track.title}`, track.album || '', cc);
    if (info) {
      if (info.artwork && !track.artwork) track.artwork = info.artwork;
      if (info.collectionId) track.collectionId = info.collectionId;
      if (info.previewUrl && !track.previewUrl) track.previewUrl = info.previewUrl;
      if (info.durationHint && !track.durationHint) track.durationHint = info.durationHint;
      if (info.releaseYear && !track.releaseYear) track.releaseYear = info.releaseYear;
      if (info.releaseDate && !track.releaseDate) track.releaseDate = info.releaseDate;
      if (info.genre && !track.genre) track.genre = info.genre;
      if (info.trackCount && !track.trackCount) track.trackCount = info.trackCount;
      if (track.isAlbumResult && info.title && (!track.title || track.title === track.album)) track.title = info.title;
      if (track.collectionId) await fetchAlbumTracklist(track);
    }
  }
  saveLibrary();
  if (_apiCbs.onMetaUpgraded) _apiCbs.onMetaUpgraded(track, false);
  return track;
}

async function fetchItunesMeta(title, artist, extraQuery = '', preferredAlbum = '', country = 'US') {
  const { cleanTitle, cleanArtist } = cleanForMeta(title, artist);
  const q = extraQuery || `${cleanArtist} ${cleanTitle}`.trim();
  if (!q) return null;
  const cc = String(country || 'US').toUpperCase();
  const key = `it3:${cc}:${q.toLowerCase()}${preferredAlbum ? '|' + preferredAlbum.toLowerCase() : ''}`;
  if (state.coverCache[key]) {
    state.coverCache[key].artwork = upgradeArtUrl1000(state.coverCache[key].artwork);
    return state.coverCache[key];
  }
  try {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 5500);
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&country=${encodeURIComponent(cc)}&limit=10`, { signal: ctrl.signal });
    clearTimeout(timer); if (!res.ok) return null;
    const data = await res.json(); const results = (data && data.results) || [];
    if (!results.length) {
      if (cc !== 'US') return fetchItunesMeta(title, artist, extraQuery, preferredAlbum, 'US');
      return null;
    }
    let best = results[0];
    if (cleanArtist) {
      const lowA = cleanArtist.toLowerCase(), lowT = cleanTitle.toLowerCase(), lowAlb = preferredAlbum.toLowerCase();
      best = (lowAlb && results.find(r => String(r.artistName || '').toLowerCase().includes(lowA) && String(r.trackName || '').toLowerCase().includes(lowT) && String(r.collectionName || '').toLowerCase() === lowAlb))
          || results.find(r => String(r.artistName || '').toLowerCase().includes(lowA) && String(r.trackName || '').toLowerCase().includes(lowT) && !/\b(encore|deluxe|karaoke|instrumental|commentary)\b/i.test(r.collectionName || ''))
          || results.find(r => String(r.artistName || '').toLowerCase().includes(lowA) && String(r.trackName || '').toLowerCase().includes(lowT))
          || results.find(r => String(r.artistName || '').toLowerCase().includes(lowA)) || results[0];
    }
    const art = best.artworkUrl100 || best.artworkUrl60 || '';
    const year = best.releaseDate ? String(best.releaseDate).slice(0, 4) : '';
    let date = '';
    if (best.releaseDate) { try { date = new Date(best.releaseDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(); } catch (e) {} }
    const info = {
      artwork: art ? art.replace(/\/\d+x\d+bb\./, '/1000x1000bb.') : '',
      album: best.collectionName || '', title: best.trackName || title, artist: best.artistName || artist,
      collectionId: best.collectionId || 0,
      country: cc,
      releaseYear: year, releaseDate: date, genre: best.primaryGenreName || '',
      trackCount: best.trackCount || 0, previewUrl: best.previewUrl || '',
      durationHint: best.trackTimeMillis ? Math.round(best.trackTimeMillis / 1000) : 0,
    };
    state.coverCache[key] = info; saveCoverCache(); return info;
  } catch (e) { return null; }
}

async function searchItunesCatalog(q, opts = {}) {
  const entity = opts.entity === 'song' ? 'song' : 'album';
  const country = String(opts.country || 'US').toUpperCase();
  const limit = opts.limit || 16;
  const outerSignal = opts.signal || null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  const onOuterAbort = () => ctrl.abort();
  if (outerSignal) {
    if (outerSignal.aborted) { clearTimeout(timer); return []; }
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=${entity}&country=${encodeURIComponent(country)}&limit=${limit}`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
    if (!res.ok) return [];
    const data = await res.json();
    const raw = (data && data.results) || [];
    const seen = new Set();
    const out = [];
    for (const r of raw) {
      const year = r.releaseDate ? String(r.releaseDate).slice(0, 4) : '';
      let date = '';
      if (r.releaseDate) { try { date = new Date(r.releaseDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(); } catch (e) {} }
      const art = (r.artworkUrl100 || r.artworkUrl60 || '').replace(/\/\d+x\d+bb\./, '/1000x1000bb.');
      if (entity === 'album') {
        const cid = r.collectionId || 0;
        const albName = r.collectionName || 'Untitled Album';
        const dedup = cid ? `cid:${cid}` : `${(r.artistName || '').toLowerCase()}|${albName.toLowerCase()}`;
        if (seen.has(dedup)) continue;
        seen.add(dedup);
        out.push(makeTrack({
          isAlbumResult: true,
          title: albName,
          artist: r.artistName || 'Unknown',
          album: albName,
          collectionId: cid,
          country,
          isOfficial: true,
          artwork: art,
          releaseYear: year, releaseDate: date,
          genre: r.primaryGenreName || '',
          trackCount: r.trackCount || 0,
        }));
      } else {
        out.push(makeTrack({
          title: r.trackName || 'Untitled',
          artist: r.artistName || 'Unknown',
          album: r.collectionName || '',
          collectionId: r.collectionId || 0,
          country,
          isOfficial: true,
          artwork: art,
          previewUrl: r.previewUrl || '',
          releaseYear: year, releaseDate: date,
          genre: r.primaryGenreName || '',
          trackCount: r.trackCount || 0,
          durationHint: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 0,
        }));
      }
    }
    return out;
  } catch (e) {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
    return [];
  }
}

/* Infer likely Apple storefront from freeform global dig query */
function inferCountryForQuery(q = '') {
  const s = String(q || '');
  if (/[\u4e00-\u9fff]|hong\s*kong|cantopop|hk\b/i.test(s)) return /hong\s*kong|cantopop|hk\b/i.test(s) ? 'HK' : 'TW';
  if (/[\u3040-\u30ff]|japan|j-pop|city\s*pop|shibuya|tokyo/i.test(s)) return 'JP';
  if (/[\uac00-\ud7af]|korea|k-pop|k-indie|seoul/i.test(s)) return 'KR';
  if (/[\u0400-\u04ff]|russia|soviet|post-punk|moscow|kino/i.test(s)) return 'RU';
  if (/brazil|bossa|mpb|samba|tropicalia/i.test(s)) return 'BR';
  if (/france|french|paris|chanson/i.test(s)) return 'FR';
  if (/german|krautrock|berlin|deutsch/i.test(s)) return 'DE';
  if (/ital(y|ian|o)|milano|roma/i.test(s)) return 'IT';
  if (/spain|spanish|flamenco|madrid/i.test(s)) return 'ES';
  if (/uk\b|british|london|britpop|manchester/i.test(s)) return 'GB';
  return 'US';
}

async function digLiveScene(query, preferredCountry = '') {
  const q = String(query || '').trim();
  if (!q) return [];
  const country = (preferredCountry || inferCountryForQuery(q)).toUpperCase();
  let albums = await searchItunesCatalog(q, { entity: 'album', country, limit: 10 });
  if (albums.length < 4 && country !== 'US') {
    const usAlbums = await searchItunesCatalog(q, { entity: 'album', country: 'US', limit: 10 });
    const seen = new Set(albums.map(a => a.collectionId || a.uid));
    usAlbums.forEach(a => { if (!seen.has(a.collectionId || a.uid)) albums.push(a); });
  }
  return albums.slice(0, 10);
}

async function upgradeMeta(track, silent = false) {
  if (!track) return;
  const needArt = isYtFallbackArt(track.artwork), needFacts = !track.releaseYear || !track.previewUrl || !track.collectionId;
  if (!needArt && !needFacts) return;
  const info = await fetchItunesMeta(track.title, track.artist, '', track.album || '', track.country || 'US');
  if (!info) return;
  if (needArt && info.artwork) track.artwork = info.artwork;
  if (info.album && !track.album) track.album = info.album;
  if (info.collectionId && !track.collectionId) track.collectionId = info.collectionId;
  if (info.releaseYear) track.releaseYear = info.releaseYear;
  if (info.releaseDate) track.releaseDate = info.releaseDate;
  if (info.genre && !track.genre) track.genre = info.genre;
  if (info.trackCount && !track.trackCount) track.trackCount = info.trackCount;
  if (info.previewUrl && !track.previewUrl) track.previewUrl = info.previewUrl;
  [state.library, state.queue, state.searchResults].forEach(list => {
    const m = list.find(t => t && t.uid === track.uid);
    if (m) Object.assign(m, { artwork: track.artwork, album: track.album, collectionId: track.collectionId, releaseYear: track.releaseYear, releaseDate: track.releaseDate, genre: track.genre, trackCount: track.trackCount, previewUrl: track.previewUrl });
  });
  saveLibrary();
  document.querySelectorAll(`img[data-uid="${CSS.escape(track.uid)}"]`).forEach(img => { img.src = track.artwork; img.classList.remove('crop'); });
  if (_apiCbs.onMetaUpgraded) _apiCbs.onMetaUpgraded(track, silent);
}

async function wikiSummary(query, directArtist = '') {
  const key = 'w3:' + String(directArtist || query).toLowerCase();
  if (state.wikiCache[key]) return state.wikiCache[key];
  const fetchPage = async title => {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}?redirect=true`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    return await res.json();
  };
  const isValidMusicianPage = j => {
    if (!j || j.type === 'disambiguation' || !j.extract) return false;
    const desc = (j.description || '').toLowerCase();
    if (/\b(studio|debut|live|compilation)?\s*(album|song|single|ep|film|movie|novel|disambiguation)\b/i.test(desc)) return false;
    const hay = `${desc} ${(j.extract || '').slice(0, 260).toLowerCase()}`;
    return /\b(singer|musician|rapper|band|duo|group|producer|songwriter|dj|composer|rock|pop|hip hop|artist|vocalist|guitarist|record)\b/i.test(hay);
  };
  try {
    let j = null;
    if (directArtist) {
      const direct = await fetchPage(directArtist);
      if (isValidMusicianPage(direct)) j = direct;
    }
    if (!j) {
      const sCtrl = new AbortController(); const st = setTimeout(() => sCtrl.abort(), 4500);
      const sres = await fetch(`https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(query)}&limit=4`, { signal: sCtrl.signal, headers: { Accept: 'application/json' } });
      clearTimeout(st);
      let title = null;
      if (sres.ok) {
        const sj = await sres.json();
        const pages = (sj && sj.pages) || [];
        const pick = directArtist
          ? (pages.find(p => !/\b(album|song|single|discography)\b/i.test(p.title || '') && !/\b(album|song|single)\b/i.test(p.description || '')) || pages[0])
          : pages[0];
        if (pick) title = pick.key || pick.title;
      }
      if (title) {
        const cand = await fetchPage(title);
        if (!directArtist || isValidMusicianPage(cand)) j = cand;
      }
    }
    if (!j) { const info = { extract: '', url: '', image: '', title: '' }; state.wikiCache[key] = info; saveWikiCache(); return info; }
    const info = {
      extract: j.extract || '',
      url: (j.content_urls && j.content_urls.desktop && j.content_urls.desktop.page) || '',
      title: j.title || query,
      image: (j.originalimage && j.originalimage.source) || (j.thumbnail && j.thumbnail.source) || ''
    };
    state.wikiCache[key] = info; saveWikiCache(); return info;
  } catch (e) { return { extract: '', url: '', image: '', title: '' }; }
}

/* Clean timeout-guarded Deezer JSONP helper (bypasses browser CORS with zero backend!) */
let _dzJsonpSeq = 0;
function fetchDeezerArtistJsonp(artistName) {
  return new Promise(resolve => {
    if (!artistName) { resolve(null); return; }
    const cbName = `__luupDz_${++_dzJsonpSeq}_${Date.now()}`;
    let done = false;
    const script = document.createElement('script');
    const cleanup = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
      if (script.parentNode) script.parentNode.removeChild(script);
    };
    const timer = setTimeout(() => { cleanup(); resolve(null); }, 4200);
    window[cbName] = data => {
      cleanup();
      try {
        const list = (data && data.data) || [];
        const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const target = norm(artistName);
        const match = list.find(a => norm(a.name) === target)
          || list.find(a => norm(a.name).includes(target) || target.includes(norm(a.name)));
        if (match && (match.picture_xl || match.picture_big)) {
          resolve({
            wideUrl: match.picture_xl || match.picture_big,
            cardUrl: match.picture_xl || match.picture_big,
            source: 'Deezer',
          });
          return;
        }
      } catch (e) {}
      resolve(null);
    };
    script.onerror = () => { cleanup(); resolve(null); };
    script.src = `https://api.deezer.com/search/artist?q=${encodeURIComponent(artistName)}&limit=5&output=jsonp&callback=${cbName}`;
    document.head.appendChild(script);
  });
}

/* Spotify-grade Artist Portrait Pipeline:
   1. TheAudioDB (widescreen strArtistFanart / strArtistWideThumb + strArtistThumb)
   2. Deezer JSONP (1000x1000 studio press portrait picture_xl, zero CORS errors!)
   3. Wikipedia (strictly musician-filtered!)
   4. Blurred album cover fallback */
async function fetchArtistPortrait(artistName) {
  const clean = String(artistName || '').trim();
  if (!clean) return { wideUrl: '', cardUrl: '', genre: '', bio: '', source: '' };
  const key = 'ap2:' + clean.toLowerCase();
  if (state.wikiCache[key]) return state.wikiCache[key];

  const out = { wideUrl: '', cardUrl: '', genre: '', bio: '', source: '' };
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // 1. TheAudioDB
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 4200);
    const res = await fetch(`https://www.theaudiodb.com/api/v1/json/123/search.php?s=${encodeURIComponent(clean)}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      const j = await res.json();
      const artists = (j && j.artists) || [];
      const a = artists.find(x => norm(x.strArtist) === norm(clean)) || artists[0];
      if (a) {
        const fan = a.strArtistFanart || a.strArtistFanart2 || a.strArtistWideThumb || '';
        const thumb = a.strArtistThumb || fan || '';
        if (fan || thumb) {
          out.wideUrl = (fan || thumb).replace(/^http:\/\//i, 'https://');
          out.cardUrl = (thumb || fan).replace(/^http:\/\//i, 'https://');
          out.source = 'TheAudioDB';
        }
        if (a.strGenre) out.genre = a.strGenre;
        if (a.strBiographyEN) out.bio = a.strBiographyEN;
      }
    }
  } catch (e) {}

  // 2. Deezer JSONP fallback (if TheAudioDB lacked a high-res photo)
  if (!out.wideUrl || !out.cardUrl) {
    const dz = await fetchDeezerArtistJsonp(clean);
    if (dz) {
      if (!out.wideUrl) out.wideUrl = dz.wideUrl;
      if (!out.cardUrl) out.cardUrl = dz.cardUrl;
      if (!out.source) out.source = dz.source;
    }
  }

  state.wikiCache[key] = out;
  saveWikiCache();
  return out;
}

/* Smart Face-Aware Framing (`detectFocalPoint`):
   Uses native window.FaceDetector when supported, else fast 64x64 upper-half skin-tone + edge-contrast centroid! */
async function detectFocalPoint(img) {
  const fallback = { fx: 50, fy: 22 };
  if (!img || !img.naturalWidth || !img.naturalHeight) return fallback;
  try {
    if (typeof window.FaceDetector === 'function') {
      const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
      const faces = await fd.detect(img);
      if (faces && faces.length) {
        const box = faces[0].boundingBox;
        const fx = clamp(((box.x + box.width * 0.5) / img.naturalWidth) * 100, 35, 65);
        const fy = clamp(((box.y + box.height * 0.42) / img.naturalHeight) * 100, 12, 36);
        return { fx: Math.round(fx), fy: Math.round(fy) };
      }
    }
  } catch (e) {}
  try {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    let sumW = 0, sumX = 0, sumY = 0;
    const lumAt = (x, y) => {
      const i = (y * S + x) * 4;
      return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    };
    // Focus on upper portrait zone (y: 4%..64%) where faces sit
    for (let y = 3; y < 41; y++) {
      for (let x = 6; x < S - 6; x++) {
        const i = (y * S + x) * 4;
        const r = d[i], gr = d[i + 1], b = d[i + 2];
        // Broad inclusive skin-tone chroma heuristic in YCbCr space
        const cb = 128 - 0.168736 * r - 0.331264 * gr + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * gr - 0.081312 * b;
        const skin = (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173) ? 2.4 : 0.0;
        const gx = Math.abs(lumAt(x + 1, y) - lumAt(x - 1, y));
        const gy = Math.abs(lumAt(x, y + 1) - lumAt(x, y - 1));
        const contrast = Math.min(1.8, (gx + gy) / 60);
        const w = skin + contrast * 0.45;
        if (w > 0.35) { sumW += w; sumX += x * w; sumY += y * w; }
      }
    }
    if (sumW > 12) {
      const fx = clamp((sumX / sumW / S) * 100, 35, 65);
      const fy = clamp((sumY / sumW / S) * 100, 12, 36);
      return { fx: Math.round(fx), fy: Math.round(fy) };
    }
  } catch (e) {}
  return fallback;
}

const STREAM_ENDPOINTS = [
  { type: 'piped', url: 'https://pipedapi.kavin.rocks/streams/' },
  { type: 'piped', url: 'https://pipedapi.adminforge.de/streams/' },
  { type: 'piped', url: 'https://api.piped.private.coffee/streams/' },
  { type: 'invidious', url: 'https://inv.nadeko.net/api/v1/videos/' },
  { type: 'invidious', url: 'https://invidious.nerdvpn.de/api/v1/videos/' },
];
const YTM_ENDPOINTS = [
  'https://pipedapi.kavin.rocks/search?filter=music_songs&q=',
  'https://pipedapi.adminforge.de/search?filter=music_songs&q=',
  'https://api.piped.private.coffee/search?filter=music_songs&q=',
];
const INV_ENDPOINTS = [
  'https://inv.nadeko.net/api/v1/search?type=video&q=',
  'https://invidious.nerdvpn.de/api/v1/search?type=video&q=',
];
const NON_STUDIO = [
  { kw: 'music video', re: /\b(official\s*)?music\s*video\b/i }, { kw: 'official video', re: /\bofficial\s*video\b/i },
  { kw: 'mv', re: /(\b|[\(\[])m\/?v(\b|[\)\]])/i }, { kw: 'live', re: /\b(live\s*(at|from|in|session|performance|version)|concert|tiny\s*desk|unplugged|festival)\b/i },
  { kw: 'cover', re: /\b(cover|acoustic\s*cover|piano\s*cover|guitar\s*cover)\b/i }, { kw: 'karaoke', re: /\b(karaoke|sing\s*along)\b/i },
  { kw: 'reaction', re: /\b(reaction|reacts|review|interview|behind\s*the\s*scenes|making\s*of|teaser|trailer)\b/i },
  { kw: 'sped up', re: /\b(sped\s*up|speed\s*up|slowed|reverb|nightcore|8d\s*audio|bass\s*boosted|1\s*hour|loop)\b/i },
  { kw: 'lyrics', re: /\b(lyric\s*video|lyrics)\b/i }, { kw: 'mashup', re: /\b(mashup|parody|shorts|tiktok)\b/i },
];
function isStudio(title = '', author = '', q = '') {
  const lowQ = String(q).toLowerCase();
  for (const p of NON_STUDIO) if (!lowQ.includes(p.kw) && p.re.test(String(title))) return false;
  const topic = /\s*-\s*Topic$/i.test(author), oa = /\bofficial\s*audio\b/i.test(title), oc = /(vevo|records|music)$/i.test(author);
  return state.settings.officialOnly ? (topic || oa || oc) : true;
}
function cleanTitleArtist(rawTitle = '', rawAuthor = '') {
  const isTopic = /\s*-\s*Topic$/i.test(rawAuthor);
  const author = rawAuthor.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  let title = rawTitle.replace(/\((Official\s*(Music\s*)?(Video|Audio|Visualizer|Lyric\s*Video)|Lyrics?|Audio|HD|4K|Remastered[^)]*)\)/gi, '').replace(/\[(Official[^[\]]*|HD|4K|Lyrics?|Audio)\]/gi, '').replace(/\s+\|\s+.*$/, '').trim();
  let artist = author || 'Unknown';
  if (title.includes(' - ')) { const parts = title.split(' - '); if (!author || title.toLowerCase().startsWith(author.toLowerCase())) { artist = parts[0].trim(); title = parts.slice(1).join(' - ').trim(); } }
  return { title: title || rawTitle || 'Track', artist, isTopic };
}

async function fetchStreamUrl(videoId) {
  if (!videoId) return null;
  const tasks = STREAM_ENDPOINTS.map(async ep => {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 3800);
    try {
      const res = await fetch(ep.url + encodeURIComponent(videoId), { signal: ctrl.signal }); clearTimeout(timer);
      if (!res.ok) throw 0; const data = await res.json();
      let streams = ep.type === 'piped' ? ((data && data.audioStreams) || []) : (((data && data.adaptiveFormats) || []).filter(f => String(f.type || '').startsWith('audio/')));
      if (!streams.length) throw 0;
      streams.sort((a, b) => { const am = /mp4|m4a/i.test(a.mimeType || a.type || '') ? 1 : 0, bm = /mp4|m4a/i.test(b.mimeType || b.type || '') ? 1 : 0; return am !== bm ? bm - am : Number(b.bitrate || 0) - Number(a.bitrate || 0); });
      const best = streams.find(s => s && s.url); if (!best) throw 0; return best.url;
    } catch (e) { clearTimeout(timer); throw e; }
  });
  try { return await Promise.any(tasks); } catch (e) { return null; }
}

async function searchStudio(q, strict = true) {
  const ytm = YTM_ENDPOINTS.map(async base => {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const res = await fetch(base + encodeURIComponent(q), { signal: ctrl.signal }); clearTimeout(timer);
      if (!res.ok) throw 0; const data = await res.json(); const items = (data && data.items) || []; const out = [];
      for (const item of items) {
        const m = String(item.url || '').match(/v=([a-zA-Z0-9_-]{11})/); if (!m) continue;
        const vid = m[1], dur = Number(item.duration || 0); if (dur > 0 && dur < 55) continue;
        const c = cleanTitleArtist(item.title || '', item.uploaderName || '');
        out.push(makeTrack({ ytId: vid, title: c.title, artist: c.artist, isOfficial: true, artwork: ytThumb(vid), durationHint: dur }));
        if (out.length >= 20) break;
      }
      if (!out.length) throw 0; return out;
    } catch (e) { clearTimeout(timer); throw e; }
  });
  const topicQ = strict ? `${q} "Provided to YouTube"` : `${q} official audio`;
  const inv = INV_ENDPOINTS.map(async base => {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 3800);
    try {
      const res = await fetch(base + encodeURIComponent(topicQ), { signal: ctrl.signal }); clearTimeout(timer);
      if (!res.ok) throw 0; const items = await res.json(); if (!Array.isArray(items)) throw 0; const out = [];
      for (const item of items) {
        const vid = item.videoId || '', dur = Number(item.lengthSeconds || 0);
        if (!/^[a-zA-Z0-9_-]{11}$/.test(vid) || (dur > 0 && dur < 55)) continue;
        if (strict && !isStudio(item.title, item.author, q)) continue;
        const c = cleanTitleArtist(item.title || '', item.author || '');
        out.push(makeTrack({ ytId: vid, title: c.title, artist: c.artist, isOfficial: c.isTopic || /\bofficial\s*audio\b/i.test(item.title || ''), artwork: ytThumb(vid), durationHint: dur }));
        if (out.length >= 20) break;
      }
      if (!out.length) throw 0; return out;
    } catch (e) { clearTimeout(timer); throw e; }
  });
  try { return await Promise.any([...ytm, ...inv]); } catch (e) { return []; }
}

function parseYtId(raw) {
  const txt = (raw || '').trim(); if (!txt) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(txt)) return txt;
  try {
    const u = new URL(/^https?:\/\//i.test(txt) ? txt : `https://${txt}`);
    const h = u.hostname.toLowerCase();
    if (h.includes('youtu.be')) { const s = u.pathname.split('/').filter(Boolean)[0]; if (s && /^[a-zA-Z0-9_-]{11}$/.test(s)) return s; }
    else if (h.includes('youtube.com')) {
      const v = u.searchParams.get('v'); if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const segs = u.pathname.split('/').filter(Boolean);
      if (['shorts', 'embed', 'live'].includes(segs[0]) && segs[1] && /^[a-zA-Z0-9_-]{11}$/.test(segs[1])) return segs[1];
    }
  } catch (e) {}
  return '';
}
async function fetchNoembed(videoId) {
  const fb = { title: `Track (${videoId})`, artist: 'YouTube', isTopic: false };
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(`https://noembed.com/embed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, { signal: ctrl.signal });
    clearTimeout(t); if (!res.ok) return fb;
    const d = await res.json(); return cleanTitleArtist(d.title || '', d.author_name || '');
  } catch (e) { return fb; }
}


export {
  fetchItunesMeta, searchItunesCatalog, fetchAlbumTracklist, resolveAlbumRecord, digLiveScene,
  parseCoverArtArchiveSet, fetchReleaseCaa, fetchMusicBrainzVinyl, mbCacheKeyFor,
  enqueueRealVinylLookup, refreshTrackArchive, wikiSummary, fetchDeezerArtistJsonp,
  fetchArtistPortrait, detectFocalPoint, fetchStreamUrl,
  searchStudio, parseYtId, fetchNoembed, upgradeMeta,
};
