/* ==========================================================================
   LUUP · js/state.js — App State, Starter/Dig Crates & LocalStorage Persistence
   ========================================================================== */
import { clamp, hashStr, ytThumb } from './utils.js';

const _stateHooks = { onLibraryUpsert: null };
export function registerStateHooks(hooks = {}) { Object.assign(_stateHooks, hooks); }

const KEYS = {
  settings:  'luup_settings_v8',
  library:   'luup_library_v8',
  liked:     'luup_liked_v8',
  session:   'luup_session_v8',
  pressings: 'luup_pressings_v8',
  versions:  'luup_versions_v8',
  captured:  'luup_captured_v8',
  cover:     'luup_cover_cache_v8',
  wiki:      'luup_wiki_cache_v8',
  mb:        'luup_mb_cache_v8',
  seeded:    'luup_seeded_v8',
};

const state = {
  settings: { officialOnly: true, shuffle: false, repeat: 'all', volume: 85, foleyEnabled: true, crackleEnabled: false, lightingPreset: 'gallery' },
  library: [], likedUids: [], pressings: {}, selectedVersions: {}, capturedSets: {},
  shelfIndex: 0, view: 'shelf', prevViewBeforePlayer: 'detail',
  inspectFullScreen: false, anatomyOpen: false, anatomyPin: -1, hydrated: false,
  insertIndex: 0, compareActive: false, compareBIdx: 0,
  digMode: false, digMood: 'classics', savedLibraryBackup: null, savedShelfIdxBackup: 0,
  sharedCrateActive: false,
  addMode: 'search', searchResults: [], searchQuery: '',
  queue: [], queueIndex: 0,
  activeEngine: 'AUDIO', isPlaying: false, hasLoadedTrack: false,
  currentTime: 0, duration: 0, playbackStatus: '', needsTapToStart: false, playRequestToken: 0,
  ytReady: false, ytPlayer: null, loadedYtId: '', pendingYtId: null, autoplayPromptTimer: null,
  coverCache: {}, wikiCache: {}, mbCache: {}, wikiToken: 0,
};

// Curated starter crate featuring authentic real-life pressings (including Post Malone Hollywood's Bleeding,
// Bon Jovi Water-Filled, Taylor Swift Sweat & Vanilla Perfume Orange Glitter, Billie Eilish, Tyler IGOR, etc.)
const STARTER_CRATE = [
  { query: 'Fleetwood Mac Dreams Rumours',                  title: 'Dreams',                     artist: 'Fleetwood Mac',      album: 'Rumours' },
  { query: 'Daft Punk Instant Crush Random Access',         title: 'Instant Crush',              artist: 'Daft Punk',          album: 'Random Access Memories' },
  { query: 'Bon Jovi Livin on a Prayer Slippery When Wet',  title: "Livin' On A Prayer",         artist: 'Bon Jovi',           album: 'Slippery When Wet' },
  { query: "Post Malone Circles Hollywood's Bleeding",      title: 'Circles',                    artist: 'Post Malone',        album: "Hollywood's Bleeding" },
  { query: 'Taylor Swift The Fate of Ophelia Showgirl',     title: 'The Fate of Ophelia',        artist: 'Taylor Swift',       album: 'The Life of a Showgirl' },
  { query: 'Billie Eilish BIRDS OF A FEATHER',              title: 'BIRDS OF A FEATHER',         artist: 'Billie Eilish',      album: 'HIT ME HARD AND SOFT' },
  { query: 'Tyler The Creator EARFQUAKE IGOR',              title: 'EARFQUAKE',                  artist: 'Tyler, The Creator', album: 'IGOR' },
  { query: 'Fred again ten days places to be',              title: 'places to be',               artist: 'Fred again..',       album: 'ten days' },
  { query: 'Tame Impala The Less I Know The Better',        title: 'The Less I Know The Better', artist: 'Tame Impala',        album: 'Currents' },
  { query: 'Frank Ocean Nights Blonde',                     title: 'Nights',                     artist: 'Frank Ocean',        album: 'Blonde' },
  { query: 'Pink Floyd Time Dark Side of the Moon',         title: 'Time',                       artist: 'Pink Floyd',         album: 'The Dark Side of the Moon' },
];

// Curated Blind Crate-Digging Discovery Crates by mood / era
const DIG_CRATES = {
  classics: [
    { query: 'Marvin Gaye Whats Going On',                  title: "What's Going On",          artist: 'Marvin Gaye',          album: "What's Going On" },
    { query: 'Stevie Wonder Sir Duke Songs in the Key',     title: 'Sir Duke',                 artist: 'Stevie Wonder',        album: 'Songs in the Key of Life' },
    { query: 'Talking Heads This Must Be The Place',        title: 'This Must Be the Place',   artist: 'Talking Heads',        album: 'Speaking in Tongues' },
    { query: 'Prince Purple Rain',                          title: 'Purple Rain',              artist: 'Prince',               album: 'Purple Rain' },
    { query: 'Kate Bush Running Up That Hill Hounds',       title: 'Running Up That Hill',     artist: 'Kate Bush',            album: 'Hounds of Love' },
    { query: 'Sade Smooth Operator Diamond Life',           title: 'Smooth Operator',          artist: 'Sade',                 album: 'Diamond Life' },
    { query: 'David Bowie Starman Ziggy Stardust',          title: 'Starman',                  artist: 'David Bowie',          album: 'The Rise and Fall of Ziggy Stardust' },
  ],
  nineties: [
    { query: 'Radiohead Weird Fishes In Rainbows',          title: 'Weird Fishes/Arpeggi',     artist: 'Radiohead',            album: 'In Rainbows' },
    { query: 'Lauryn Hill Doo Wop Miseducation',            title: 'Doo Wop (That Thing)',     artist: 'Ms. Lauryn Hill',      album: 'The Miseducation of Lauryn Hill' },
    { query: 'MF DOOM Rapp Snitch Knishes MM FOOD',         title: 'Rapp Snitch Knishes',      artist: 'MF DOOM',              album: 'MM..FOOD' },
    { query: 'Portishead Glory Box Dummy',                  title: 'Glory Box',                artist: 'Portishead',           album: 'Dummy' },
    { query: 'The Strokes Someday Is This It',              title: 'Someday',                  artist: 'The Strokes',          album: 'Is This It' },
    { query: 'Massive Attack Teardrop Mezzanine',           title: 'Teardrop',                 artist: 'Massive Attack',       album: 'Mezzanine' },
    { query: 'Nujabes Luv sic Modal Soul',                  title: 'Feather',                  artist: 'Nujabes',              album: 'Modal Soul' },
  ],
  colored: [
    { query: 'Charli XCX 360 BRAT',                         title: '360',                      artist: 'Charli xcx',           album: 'BRAT' },
    { query: 'SZA Snooze SOS',                              title: 'Snooze',                   artist: 'SZA',                  album: 'SOS' },
    { query: 'Chappell Roan Good Luck Babe Midwest',        title: 'Pink Pony Club',           artist: 'Chappell Roan',        album: 'The Rise and Fall of a Midwest Princess' },
    { query: 'Olivia Rodrigo vampire GUTS',                 title: 'vampire',                  artist: 'Olivia Rodrigo',       album: 'GUTS' },
    { query: 'The Weeknd Blinding Lights After Hours',      title: 'Blinding Lights',          artist: 'The Weeknd',           album: 'After Hours' },
    { query: 'Sabrina Carpenter Espresso Short n Sweet',    title: 'Espresso',                 artist: 'Sabrina Carpenter',    album: "Short n' Sweet" },
    { query: 'Kendrick Lamar PRIDE DAMN',                   title: 'PRIDE.',                   artist: 'Kendrick Lamar',       album: 'DAMN.' },
  ],
};

function upgradeArtUrl1000(url = '') {
  return String(url || '').replace(/\/600x600bb\./, '/1000x1000bb.');
}

function makeTrack(raw) {
  const uid = raw.uid || (raw.ytId ? 'yt-' + raw.ytId : 'it-' + hashStr(`${raw.artist}|${raw.title}`));
  const art = upgradeArtUrl1000(raw.artwork || (raw.ytId ? ytThumb(raw.ytId) : ''));
  return {
    uid, ytId: raw.ytId || '', title: raw.title || 'Untitled', artist: raw.artist || 'Unknown',
    album: raw.album || '', isOfficial: Boolean(raw.isOfficial),
    artwork: art,
    previewUrl: raw.previewUrl || '', releaseYear: raw.releaseYear || '',
    releaseDate: raw.releaseDate || '', genre: raw.genre || '',
    trackCount: raw.trackCount || 0, durationHint: raw.durationHint || 0,
    collectionId: raw.collectionId || 0,
    tracklist: Array.isArray(raw.tracklist) ? raw.tracklist : [],
    mbChecked: Boolean(raw.mbChecked), mbReleaseId: raw.mbReleaseId || '', mbBarcode: raw.mbBarcode || '',
    mbCatno: raw.mbCatno || '', mbLabel: raw.mbLabel || '',
    mbMediumUrl: raw.mbMediumUrl || '', mbDiscUrl: raw.mbDiscUrl || '',
    mbLabelAUrl: raw.mbLabelAUrl || '', mbLabelBUrl: raw.mbLabelBUrl || '',
    mbBackUrl: raw.mbBackUrl || '', mbSpineUrl: raw.mbSpineUrl || '',
    mbInsertUrl: raw.mbInsertUrl || '', mbInsertFrontUrl: raw.mbInsertFrontUrl || '', mbInsertBackUrl: raw.mbInsertBackUrl || '',
    mbInserts: Array.isArray(raw.mbInserts) ? raw.mbInserts : [],
    mbMediumUrls: Array.isArray(raw.mbMediumUrls) ? raw.mbMediumUrls : [],
    mbVariant: raw.mbVariant || null,
    versions: Array.isArray(raw.versions) ? raw.versions : [],
    capturedSet: raw.capturedSet || (state.capturedSets && state.capturedSets[uid]) || null,
  };
}

function saveSettings() { try { localStorage.setItem(KEYS.settings, JSON.stringify(state.settings)); } catch (e) {} }
function saveLiked() { try { localStorage.setItem(KEYS.liked, JSON.stringify(state.likedUids)); } catch (e) {} }
function savePressings() { try { localStorage.setItem(KEYS.pressings, JSON.stringify(state.pressings)); } catch (e) {} }
function saveSelectedVersions() { try { localStorage.setItem(KEYS.versions, JSON.stringify(state.selectedVersions)); } catch (e) {} }
function saveCapturedSets() { try { localStorage.setItem(KEYS.captured, JSON.stringify(state.capturedSets)); } catch (e) {} }
function saveLibrary() {
  if (state.digMode || state.sharedCrateActive) return; // Never overwrite user's personal crate while digging or viewing a shared crate!
  try { localStorage.setItem(KEYS.library, JSON.stringify(state.library.filter(Boolean).slice(0, 200))); } catch (e) {}
}
function saveSession() {
  if (state.digMode || state.sharedCrateActive) return;
  try { const cur = getCurrentTrack(); localStorage.setItem(KEYS.session, JSON.stringify({ currentUid: cur ? cur.uid : null, shelfIndex: state.shelfIndex || 0 })); } catch (e) {}
}
function saveCoverCache() { try { const e = Object.entries(state.coverCache); if (e.length > 250) state.coverCache = Object.fromEntries(e.slice(-200)); localStorage.setItem(KEYS.cover, JSON.stringify(state.coverCache)); } catch (e) {} }
function saveWikiCache() { try { const e = Object.entries(state.wikiCache); if (e.length > 180) state.wikiCache = Object.fromEntries(e.slice(-140)); localStorage.setItem(KEYS.wiki, JSON.stringify(state.wikiCache)); } catch (e) {} }
function saveMbCache() { try { const e = Object.entries(state.mbCache); if (e.length > 180) state.mbCache = Object.fromEntries(e.slice(-140)); localStorage.setItem(KEYS.mb, JSON.stringify(state.mbCache)); } catch (e) {} }
function saveAll() { saveSettings(); saveLibrary(); saveLiked(); savePressings(); saveSelectedVersions(); saveCapturedSets(); saveSession(); }

function loadPersisted() {
  try { const s = JSON.parse(localStorage.getItem(KEYS.settings) || 'null'); if (s) Object.assign(state.settings, s); } catch (e) {}
  try { const l = JSON.parse(localStorage.getItem(KEYS.liked) || '[]'); if (Array.isArray(l)) state.likedUids = l; } catch (e) {}
  try { const p = JSON.parse(localStorage.getItem(KEYS.pressings) || '{}'); if (p && typeof p === 'object') state.pressings = p; } catch (e) {}
  try { const v = JSON.parse(localStorage.getItem(KEYS.versions) || '{}'); if (v && typeof v === 'object') state.selectedVersions = v; } catch (e) {}
  try { const cp = JSON.parse(localStorage.getItem(KEYS.captured) || '{}'); if (cp && typeof cp === 'object') state.capturedSets = cp; } catch (e) {}
  try { const c = JSON.parse(localStorage.getItem(KEYS.cover) || '{}'); if (c && typeof c === 'object') state.coverCache = c; } catch (e) {}
  try { const w = JSON.parse(localStorage.getItem(KEYS.wiki) || '{}'); if (w && typeof w === 'object') state.wikiCache = w; } catch (e) {}
  try { const m = JSON.parse(localStorage.getItem(KEYS.mb) || '{}'); if (m && typeof m === 'object') state.mbCache = m; } catch (e) {}
}

function getCurrentTrack() {
  if (state.queue.length && state.queue[state.queueIndex]) return state.queue[state.queueIndex];
  return state.library[state.shelfIndex] || state.library[0] || null;
}
function selectedTrack() { return state.library[state.shelfIndex] || getCurrentTrack(); }
function findTrackByUid(uid) { return state.library.find(t => t.uid === uid) || state.queue.find(t => t.uid === uid) || state.searchResults.find(t => t.uid === uid) || null; }
function isLiked(uid) { return state.likedUids.includes(uid); }
function upsertLibrary(track) {
  if (!track) return track;
  const ex = state.library.find(t => t.uid === track.uid || (track.ytId && t.ytId === track.ytId));
  if (ex) {
    Object.assign(ex, {
      artwork: track.artwork || ex.artwork, ytId: track.ytId || ex.ytId, previewUrl: track.previewUrl || ex.previewUrl,
      album: track.album || ex.album, releaseDate: track.releaseDate || ex.releaseDate, releaseYear: track.releaseYear || ex.releaseYear,
      genre: track.genre || ex.genre, trackCount: track.trackCount || ex.trackCount,
      collectionId: track.collectionId || ex.collectionId || 0,
    });
    saveLibrary();
    if (_stateHooks.onLibraryUpsert) _stateHooks.onLibraryUpsert(ex, false);
    return ex;
  }
  state.library.unshift(track);
  state.shelfIndex = 0;
  saveLibrary();
  if (_stateHooks.onLibraryUpsert) _stateHooks.onLibraryUpsert(track, true);
  return track;
}


export {
  KEYS, state, STARTER_CRATE, DIG_CRATES, upgradeArtUrl1000, makeTrack,
  saveSettings, saveLiked, savePressings, saveSelectedVersions, saveCapturedSets,
  saveLibrary, saveSession, saveCoverCache, saveWikiCache, saveMbCache, saveAll,
  loadPersisted, getCurrentTrack, selectedTrack, findTrackByUid, isLiked, upsertLibrary,
};
