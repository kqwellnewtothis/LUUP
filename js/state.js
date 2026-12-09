/* ==========================================================================
   LUUP · js/state.js — Normalized App State, Multi-Collections & Global Dig Crates
   ========================================================================== */
import { clamp, hashStr, ytThumb } from './utils.js';

const _stateHooks = { onLibraryUpsert: null };
export function registerStateHooks(hooks = {}) { Object.assign(_stateHooks, hooks); }

const KEYS = {
  settings:    'luup_settings_v8',
  library:     'luup_library_v8',
  liked:       'luup_liked_v8',
  collections: 'luup_collections_v9',
  session:     'luup_session_v8',
  pressings:   'luup_pressings_v8',
  versions:    'luup_versions_v8',
  captured:    'luup_captured_v8',
  cover:       'luup_cover_cache_v8',
  wiki:        'luup_wiki_cache_v8',
  mb:          'luup_mb_cache_v8',
  seeded:      'luup_seeded_v8',
};

const state = {
  settings: { officialOnly: true, shuffle: false, repeat: 'all', volume: 85, foleyEnabled: true, crackleEnabled: false, lightingPreset: 'gallery' },
  // Normalized master library store; collections reference track UIDs (zero duplicated track objects!)
  library: [], likedUids: [],
  collections: [],           // [{ id, name, trackUids: [] }]
  activeCollectionId: 'all', // 'all' | 'favorites' | custom collection id
  pressings: {}, selectedVersions: {}, capturedSets: {},
  shelfIndex: 0, view: 'shelf', prevViewBeforePlayer: 'detail',
  inspectFullScreen: false, anatomyOpen: false, anatomyPin: -1, hydrated: false,
  insertIndex: 0, compareActive: false, compareBIdx: 0,
  digMode: false, digMood: 'classics', digCustomQuery: '', digCountry: 'US',
  savedLibraryBackup: null, savedShelfIdxBackup: 0, savedCollectionBackup: 'all',
  sharedCrateActive: false,
  addMode: 'search', searchEntity: 'album', searchCountry: 'US', searchTargetCol: 'all',
  searchResults: [], searchQuery: '',
  queue: [], queueIndex: 0,
  activeEngine: 'AUDIO', isPlaying: false, hasLoadedTrack: false,
  currentTime: 0, duration: 0, playbackStatus: '', needsTapToStart: false, playRequestToken: 0,
  ytReady: false, ytPlayer: null, loadedYtId: '', pendingYtId: null, autoplayPromptTimer: null,
  coverCache: {}, wikiCache: {}, mbCache: {}, wikiToken: 0,
};

// Curated starter crate featuring authentic real-life pressings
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

// Global Scene Metadata for Worldwide Crate Digging
const DIG_SCENES = [
  { id: 'classics',  label: 'Global Classics',         country: 'US' },
  { id: 'mandopop',  label: 'Mandopop / C-Pop',        country: 'TW' },
  { id: 'citypop',   label: 'Japanese City Pop',       country: 'JP' },
  { id: 'euro',      label: 'Euro / French Touch',     country: 'FR' },
  { id: 'easteuro',  label: 'Eastern Euro / Post-Punk',country: 'RU' },
  { id: 'kindie',    label: 'K-Indie / R&B',           country: 'KR' },
  { id: 'latin',     label: 'Latin / Bossa',           country: 'BR' },
  { id: 'colored',   label: 'Modern Colored',          country: 'US' },
  { id: 'surprise',  label: 'Surprise Me',             country: 'US' },
];

// Curated International Blind Crate-Digging Crates (hydrated lazily as the user swipes!)
const DIG_CRATES = {
  classics: [
    { query: 'Marvin Gaye Whats Going On',                  title: "What's Going On",          artist: 'Marvin Gaye',          album: "What's Going On",                      country: 'US' },
    { query: 'Stevie Wonder Sir Duke Songs in the Key',     title: 'Sir Duke',                 artist: 'Stevie Wonder',        album: 'Songs in the Key of Life',             country: 'US' },
    { query: 'Talking Heads This Must Be The Place',        title: 'This Must Be the Place',   artist: 'Talking Heads',        album: 'Speaking in Tongues',                  country: 'US' },
    { query: 'Prince Purple Rain',                          title: 'Purple Rain',              artist: 'Prince',               album: 'Purple Rain',                          country: 'US' },
    { query: 'Kate Bush Running Up That Hill Hounds',       title: 'Running Up That Hill',     artist: 'Kate Bush',            album: 'Hounds of Love',                       country: 'GB' },
    { query: 'Sade Smooth Operator Diamond Life',           title: 'Smooth Operator',          artist: 'Sade',                 album: 'Diamond Life',                         country: 'GB' },
    { query: 'David Bowie Starman Ziggy Stardust',          title: 'Starman',                  artist: 'David Bowie',          album: 'The Rise and Fall of Ziggy Stardust',  country: 'GB' },
    { query: 'Radiohead Weird Fishes In Rainbows',          title: 'Weird Fishes/Arpeggi',     artist: 'Radiohead',            album: 'In Rainbows',                          country: 'GB' },
  ],
  mandopop: [
    { query: '周杰倫 范特西 愛在西元前',                       title: '愛在西元前',                 artist: '周杰倫',                album: '范特西',                                country: 'TW' },
    { query: '王菲 寓言 笑忘書',                              title: '笑忘書',                    artist: '王菲',                  album: '寓言',                                  country: 'HK' },
    { query: '陶喆 黑色柳丁',                                 title: '黑色柳丁',                   artist: '陶喆',                  album: '黑色柳丁',                              country: 'TW' },
    { query: '落日飛車 Jinji Kikko My Jinji',                 title: 'My Jinji',                 artist: 'Sunset Rollercoaster', album: 'Jinji Kikko',                          country: 'TW' },
    { query: '鄧麗君 淡淡幽情',                               title: '但願人長久',                 artist: '鄧麗君',                album: '淡淡幽情',                              country: 'TW' },
    { query: '方大同 橙月 Love Song',                         title: 'Love Song',                artist: '方大同',                album: '未來',                                  country: 'HK' },
    { query: '陳綺貞 華麗的冒險 旅行的意義',                   title: '旅行的意義',                 artist: '陳綺貞',                album: '華麗的冒險',                            country: 'TW' },
    { query: '草東沒有派對 醜奴兒 大風吹',                     title: '大風吹',                    artist: '草東沒有派對',           album: '醜奴兒',                                country: 'TW' },
  ],
  citypop: [
    { query: '竹内まりや VARIETY プラスティック・ラブ',        title: 'Plastic Love',             artist: 'Mariya Takeuchi',      album: 'VARIETY',                              country: 'JP' },
    { query: '杏里 TIMELY 悲しみがとまらない',                 title: "I Can't Stop The Loneliness", artist: 'Anri',              album: 'TIMELY!!',                             country: 'JP' },
    { query: '大貫妙子 SUNSHOWER 都会',                       title: '都会',                      artist: 'Taeko Onuki',          album: 'SUNSHOWER',                            country: 'JP' },
    { query: '松原みき 真夜中のドア Stay With Me',             title: 'Mayonaka no Door / Stay With Me', artist: 'Miki Matsubara', album: 'POCKET PARK',                        country: 'JP' },
    { query: '細野晴臣 PACIFIC',                              title: 'Cosmic Surfin',            artist: 'Haruomi Hosono',       album: 'PACIFIC',                              country: 'JP' },
    { query: 'Lamp 恋人へ',                                   title: '恋人へ',                    artist: 'Lamp',                 album: '恋人へ',                                country: 'JP' },
    { query: 'Nujabes Modal Soul Feather',                    title: 'Feather',                  artist: 'Nujabes',              album: 'Modal Soul',                           country: 'JP' },
    { query: '高中正義 SEYCHELLES',                           title: 'OH! TENGO SUERTE',         artist: 'Masayoshi Takanaka',   album: 'SEYCHELLES',                           country: 'JP' },
  ],
  euro: [
    { query: 'Air Moon Safari La Femme d Argent',             title: "La Femme d'Argent",        artist: 'Air',                  album: 'Moon Safari',                          country: 'FR' },
    { query: 'Phoenix Wolfgang Amadeus Phoenix 1901',         title: '1901',                     artist: 'Phoenix',              album: 'Wolfgang Amadeus Phoenix',             country: 'FR' },
    { query: 'Justice Cross D.A.N.C.E.',                      title: 'D.A.N.C.E.',               artist: 'Justice',              album: 'Cross',                                country: 'FR' },
    { query: 'Serge Gainsbourg Histoire de Melody Nelson',    title: 'Melody',                   artist: 'Serge Gainsbourg',     album: 'Histoire de Melody Nelson',            country: 'FR' },
    { query: 'Kraftwerk Trans Europe Express',                title: 'Trans-Europe Express',     artist: 'Kraftwerk',            album: 'Trans-Europe Express',                 country: 'DE' },
    { query: 'Parcels Day/Night Tieduprightnow',              title: 'Tieduprightnow',           artist: 'Parcels',              album: 'Parcels',                              country: 'FR' },
    { query: 'Portishead Glory Box Dummy',                    title: 'Glory Box',                artist: 'Portishead',           album: 'Dummy',                                country: 'GB' },
    { query: 'Massive Attack Teardrop Mezzanine',             title: 'Teardrop',                 artist: 'Massive Attack',       album: 'Mezzanine',                            country: 'GB' },
  ],
  easteuro: [
    { query: 'Кино Группа крови',                             title: 'Группа крови',              artist: 'Кино',                 album: 'Группа крови',                         country: 'RU' },
    { query: 'Молчат Дома Этажи Судно',                       title: 'Судно (Борис Рыжий)',       artist: 'Molchat Doma',         album: 'Этажи',                                country: 'US' },
    { query: 'Motorama Alps Ghost',                           title: 'Alps',                     artist: 'Motorama',             album: 'Alps',                                 country: 'US' },
    { query: 'Земфира Прости меня моя любовь',                title: 'Искала',                    artist: 'Земфира',              album: 'Прости меня моя любовь',               country: 'RU' },
    { query: 'Ploho Пыль',                                    title: 'Закладка',                  artist: 'Ploho',                album: 'Пыль',                                 country: 'US' },
    { query: 'Кино Звезда по имени Солнце',                    title: 'Звезда по имени Солнце',    artist: 'Кино',                 album: 'Звезда по имени Солнце',               country: 'RU' },
    { query: 'Буерак Танцы по расчету',                       title: 'Спортивные очки',           artist: 'Буерак',               album: 'Танцы по расчёту',                     country: 'RU' },
    { query: 'Nautilus Pompilius Разлука',                    title: 'Скованные одной цепью',     artist: 'Nautilus Pompilius',   album: 'Разлука',                              country: 'RU' },
  ],
  kindie: [
    { query: '혁오 HYUKOH 23 TOMBOY',                         title: 'TOMBOY',                   artist: 'HYUKOH',               album: '23',                                   country: 'KR' },
    { query: 'DEAN 130 mood TRBL D Half Moon',                title: 'D (Half Moon)',            artist: 'DEAN',                 album: '130 mood : TRBL',                      country: 'KR' },
    { query: '새소년 SE SO NEON 여름깃 긴 꿈',                 title: '긴 꿈',                     artist: 'SE SO NEON',           album: '여름깃',                                country: 'KR' },
    { query: '검정치마 The Black Skirts TEAM BABY',           title: 'EVERYTHING',               artist: 'The Black Skirts',     album: 'TEAM BABY',                            country: 'KR' },
    { query: '백예린 Yerin Baek Every letter I sent you',      title: 'Square (2017)',            artist: 'Yerin Baek',           album: 'Every letter I sent you.',             country: 'KR' },
    { query: 'wave to earth 0.1 flaws and all bad',           title: 'bad',                      artist: 'wave to earth',        album: '0.1 flaws and all.',                   country: 'KR' },
    { query: 'DPR IAN Moodswings in This Order',              title: 'So Beautiful',             artist: 'DPR IAN',              album: 'Moodswings in This Order',             country: 'KR' },
    { query: '아이유 IU Palette 밤편지',                       title: 'Through the Night',        artist: 'IU',                   album: 'Palette',                              country: 'KR' },
  ],
  latin: [
    { query: 'Stan Getz Joao Gilberto Getz/Gilberto',         title: 'The Girl from Ipanema',    artist: 'Stan Getz & João Gilberto', album: 'Getz/Gilberto',                   country: 'US' },
    { query: 'Jorge Ben Jor A Tabua de Esmeralda',            title: 'Oba, Lá Vem Ela',          artist: 'Jorge Ben Jor',        album: 'A Tábua de Esmeralda',                 country: 'BR' },
    { query: 'Caetano Veloso Transa',                         title: "You Don't Know Me",        artist: 'Caetano Veloso',       album: 'Transa',                               country: 'BR' },
    { query: 'Soda Stereo Cancion Animal De Musica Ligera',   title: 'De Música Ligera',         artist: 'Soda Stereo',          album: 'Canción Animal',                       country: 'US' },
    { query: 'Natalia Lafourcade Hasta la Raiz',              title: 'Hasta la Raíz',            artist: 'Natalia Lafourcade',   album: 'Hasta la Raíz',                        country: 'US' },
    { query: 'ROSALIA MOTOMAMI SAOKO',                        title: 'SAOKO',                    artist: 'ROSALÍA',              album: 'MOTOMAMI',                             country: 'ES' },
    { query: 'Antonio Carlos Jobim Wave',                     title: 'Wave',                     artist: 'Antônio Carlos Jobim', album: 'Wave',                                 country: 'BR' },
    { query: 'Tim Maia Racional',                             title: 'Que Beleza',               artist: 'Tim Maia',             album: 'Tim Maia Racional, Vol. 1',            country: 'BR' },
  ],
  colored: [
    { query: 'Charli XCX 360 BRAT',                           title: '360',                      artist: 'Charli xcx',           album: 'BRAT',                                 country: 'US' },
    { query: 'SZA Snooze SOS',                                title: 'Snooze',                   artist: 'SZA',                  album: 'SOS',                                  country: 'US' },
    { query: 'Chappell Roan Good Luck Babe Midwest',          title: 'Pink Pony Club',           artist: 'Chappell Roan',        album: 'The Rise and Fall of a Midwest Princess', country: 'US' },
    { query: 'Olivia Rodrigo vampire GUTS',                   title: 'vampire',                  artist: 'Olivia Rodrigo',       album: 'GUTS',                                 country: 'US' },
    { query: 'The Weeknd Blinding Lights After Hours',        title: 'Blinding Lights',          artist: 'The Weeknd',           album: 'After Hours',                          country: 'US' },
    { query: 'Sabrina Carpenter Espresso Short n Sweet',      title: 'Espresso',                 artist: 'Sabrina Carpenter',    album: "Short n' Sweet",                       country: 'US' },
    { query: 'Kendrick Lamar PRIDE DAMN',                     title: 'PRIDE.',                   artist: 'Kendrick Lamar',       album: 'DAMN.',                                country: 'US' },
    { query: 'Clairo Sexy to Someone Charm',                  title: 'Sexy to Someone',          artist: 'Clairo',               album: 'Charm',                                country: 'US' },
  ],
};

function upgradeArtUrl1000(url = '') {
  return String(url || '').replace(/\/600x600bb\./, '/1000x1000bb.');
}

function makeTrack(raw) {
  const uid = raw.uid || (raw.ytId ? 'yt-' + raw.ytId : (raw.collectionId && raw.isAlbumResult ? 'alb-' + raw.collectionId : 'it-' + hashStr(`${raw.artist}|${raw.album || raw.title}|${raw.title}`)));
  const art = upgradeArtUrl1000(raw.artwork || (raw.ytId ? ytThumb(raw.ytId) : ''));
  return {
    uid, ytId: raw.ytId || '', title: raw.title || 'Untitled', artist: raw.artist || 'Unknown',
    album: raw.album || '', isOfficial: Boolean(raw.isOfficial),
    isAlbumResult: Boolean(raw.isAlbumResult),
    country: raw.country || '',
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
function saveCollections() {
  try {
    localStorage.setItem(KEYS.collections, JSON.stringify({
      collections: state.collections,
      activeCollectionId: state.digMode || state.sharedCrateActive ? (state.savedCollectionBackup || 'all') : state.activeCollectionId,
    }));
  } catch (e) {}
}
function savePressings() { try { localStorage.setItem(KEYS.pressings, JSON.stringify(state.pressings)); } catch (e) {} }
function saveSelectedVersions() { try { localStorage.setItem(KEYS.versions, JSON.stringify(state.selectedVersions)); } catch (e) {} }
function saveCapturedSets() { try { localStorage.setItem(KEYS.captured, JSON.stringify(state.capturedSets)); } catch (e) {} }
function saveLibrary() {
  if (state.digMode || state.sharedCrateActive) return; // Never overwrite user's personal crate while digging or viewing a shared crate!
  try { localStorage.setItem(KEYS.library, JSON.stringify(state.library.filter(Boolean).slice(0, 250))); } catch (e) {}
}
function saveSession() {
  if (state.digMode || state.sharedCrateActive) return;
  try { const cur = getCurrentTrack(); localStorage.setItem(KEYS.session, JSON.stringify({ currentUid: cur ? cur.uid : null, shelfIndex: state.shelfIndex || 0, activeCollectionId: state.activeCollectionId || 'all' })); } catch (e) {}
}
function saveCoverCache() { try { const e = Object.entries(state.coverCache); if (e.length > 250) state.coverCache = Object.fromEntries(e.slice(-200)); localStorage.setItem(KEYS.cover, JSON.stringify(state.coverCache)); } catch (e) {} }
function saveWikiCache() { try { const e = Object.entries(state.wikiCache); if (e.length > 180) state.wikiCache = Object.fromEntries(e.slice(-140)); localStorage.setItem(KEYS.wiki, JSON.stringify(state.wikiCache)); } catch (e) {} }
function saveMbCache() { try { const e = Object.entries(state.mbCache); if (e.length > 180) state.mbCache = Object.fromEntries(e.slice(-140)); localStorage.setItem(KEYS.mb, JSON.stringify(state.mbCache)); } catch (e) {} }
function saveAll() { saveSettings(); saveLibrary(); saveLiked(); saveCollections(); savePressings(); saveSelectedVersions(); saveCapturedSets(); saveSession(); }

function loadPersisted() {
  try { const s = JSON.parse(localStorage.getItem(KEYS.settings) || 'null'); if (s) Object.assign(state.settings, s); } catch (e) {}
  try { const l = JSON.parse(localStorage.getItem(KEYS.liked) || '[]'); if (Array.isArray(l)) state.likedUids = l; } catch (e) {}
  try {
    const colRaw = JSON.parse(localStorage.getItem(KEYS.collections) || 'null');
    if (colRaw && typeof colRaw === 'object') {
      if (Array.isArray(colRaw.collections)) {
        state.collections = colRaw.collections
          .filter(c => c && c.id && c.name)
          .map(c => ({ id: String(c.id), name: String(c.name), trackUids: Array.isArray(c.trackUids) ? [...new Set(c.trackUids)] : [] }));
      }
      if (typeof colRaw.activeCollectionId === 'string') {
        const valid = colRaw.activeCollectionId === 'all' || colRaw.activeCollectionId === 'favorites'
          || state.collections.some(c => c.id === colRaw.activeCollectionId);
        state.activeCollectionId = valid ? colRaw.activeCollectionId : 'all';
      }
    }
  } catch (e) {}
  try { const p = JSON.parse(localStorage.getItem(KEYS.pressings) || '{}'); if (p && typeof p === 'object') state.pressings = p; } catch (e) {}
  try { const v = JSON.parse(localStorage.getItem(KEYS.versions) || '{}'); if (v && typeof v === 'object') state.selectedVersions = v; } catch (e) {}
  try { const cp = JSON.parse(localStorage.getItem(KEYS.captured) || '{}'); if (cp && typeof cp === 'object') state.capturedSets = cp; } catch (e) {}
  try { const c = JSON.parse(localStorage.getItem(KEYS.cover) || '{}'); if (c && typeof c === 'object') state.coverCache = c; } catch (e) {}
  try { const w = JSON.parse(localStorage.getItem(KEYS.wiki) || '{}'); if (w && typeof w === 'object') state.wikiCache = w; } catch (e) {}
  try { const m = JSON.parse(localStorage.getItem(KEYS.mb) || '{}'); if (m && typeof m === 'object') state.mbCache = m; } catch (e) {}
}

/* ---------- Normalized Multi-Collection Selectors & CRUD ---------- */
function getCollectionById(id) {
  return state.collections.find(c => c.id === id) || null;
}

function getActiveShelfTracks() {
  if (state.digMode || state.sharedCrateActive || state.activeCollectionId === 'all') {
    return state.library;
  }
  if (state.activeCollectionId === 'favorites') {
    const likedSet = new Set(state.likedUids);
    return state.library.filter(t => t && likedSet.has(t.uid));
  }
  const col = getCollectionById(state.activeCollectionId);
  if (!col) return state.library;
  const byUid = new Map(state.library.map(t => [t.uid, t]));
  const list = [];
  for (const uid of col.trackUids) {
    const t = byUid.get(uid);
    if (t) list.push(t);
  }
  return list;
}

function getCollectionCount(id) {
  const lib = (state.digMode || state.sharedCrateActive) && Array.isArray(state.savedLibraryBackup)
    ? state.savedLibraryBackup : state.library;
  if (id === 'all') return lib.length;
  if (id === 'favorites') {
    const likedSet = new Set(state.likedUids);
    return lib.filter(t => t && likedSet.has(t.uid)).length;
  }
  const col = getCollectionById(id);
  if (!col) return 0;
  const uids = new Set(lib.map(t => t.uid));
  return col.trackUids.filter(u => uids.has(u)).length;
}

function getActiveCollectionName() {
  if (state.digMode) {
    if (state.digCustomQuery) return `Dig: ${state.digCustomQuery}`;
    const sc = DIG_SCENES.find(s => s.id === state.digMood);
    return sc ? sc.label : 'Crate Dig';
  }
  if (state.sharedCrateActive) return 'Shared Crate';
  if (state.activeCollectionId === 'all') return 'All Records';
  if (state.activeCollectionId === 'favorites') return 'Favorites';
  const col = getCollectionById(state.activeCollectionId);
  return col ? col.name : 'All Records';
}

function createCollection(name) {
  const clean = String(name || '').trim().slice(0, 36);
  if (!clean) return null;
  const col = { id: 'col-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6), name: clean, trackUids: [] };
  state.collections.push(col);
  saveCollections();
  return col;
}

function renameCollection(id, name) {
  const col = getCollectionById(id);
  const clean = String(name || '').trim().slice(0, 36);
  if (!col || !clean) return false;
  col.name = clean;
  saveCollections();
  return true;
}

function deleteCollection(id) {
  const idx = state.collections.findIndex(c => c.id === id);
  if (idx < 0) return false;
  state.collections.splice(idx, 1);
  if (state.activeCollectionId === id) state.activeCollectionId = 'all';
  if (state.searchTargetCol === id) state.searchTargetCol = 'all';
  saveCollections();
  return true;
}

function isTrackInCollection(uid, colId) {
  if (!uid) return false;
  if (colId === 'favorites') return state.likedUids.includes(uid);
  const col = getCollectionById(colId);
  return Boolean(col && col.trackUids.includes(uid));
}

function toggleTrackInCollection(uid, colId, forceState = null) {
  if (!uid) return false;
  if (colId === 'favorites') {
    const idx = state.likedUids.indexOf(uid);
    const shouldAdd = forceState !== null ? Boolean(forceState) : idx < 0;
    if (shouldAdd && idx < 0) state.likedUids.unshift(uid);
    else if (!shouldAdd && idx >= 0) state.likedUids.splice(idx, 1);
    saveLiked();
    return shouldAdd;
  }
  const col = getCollectionById(colId);
  if (!col) return false;
  const idx = col.trackUids.indexOf(uid);
  const shouldAdd = forceState !== null ? Boolean(forceState) : idx < 0;
  if (shouldAdd && idx < 0) col.trackUids.unshift(uid);
  else if (!shouldAdd && idx >= 0) col.trackUids.splice(idx, 1);
  saveCollections();
  return shouldAdd;
}

function getCollectionsForTrack(uid) {
  if (!uid) return [];
  return state.collections.filter(c => c.trackUids.includes(uid));
}

function getCurrentTrack() {
  if (state.queue.length && state.queue[state.queueIndex]) return state.queue[state.queueIndex];
  const shelf = getActiveShelfTracks();
  return shelf[state.shelfIndex] || shelf[0] || state.library[0] || null;
}
function selectedTrack() {
  const shelf = getActiveShelfTracks();
  return shelf[state.shelfIndex] || shelf[0] || getCurrentTrack();
}
function findTrackByUid(uid) {
  return state.library.find(t => t.uid === uid)
    || (Array.isArray(state.savedLibraryBackup) && state.savedLibraryBackup.find(t => t.uid === uid))
    || state.queue.find(t => t.uid === uid)
    || state.searchResults.find(t => t.uid === uid)
    || null;
}
function isLiked(uid) { return state.likedUids.includes(uid); }

function isTrackInMasterLibrary(track) {
  if (!track) return false;
  const lib = (state.digMode || state.sharedCrateActive) && Array.isArray(state.savedLibraryBackup)
    ? state.savedLibraryBackup : state.library;
  return lib.some(t => t && (
    t.uid === track.uid
    || (track.ytId && t.ytId === track.ytId)
    || (track.collectionId && t.collectionId === track.collectionId && track.isAlbumResult)
  ));
}

function upsertLibrary(track, targetColId = null) {
  if (!track) return track;
  const target = (state.digMode || state.sharedCrateActive) && Array.isArray(state.savedLibraryBackup)
    ? state.savedLibraryBackup : state.library;
  const ex = target.find(t => t && (
    t.uid === track.uid
    || (track.ytId && t.ytId === track.ytId)
    || (track.collectionId && t.collectionId === track.collectionId && track.isAlbumResult && t.album === track.album)
  ));

  const assignCol = saved => {
    const cid = targetColId || (state.activeCollectionId !== 'all' ? state.activeCollectionId : null);
    if (cid && cid !== 'all') toggleTrackInCollection(saved.uid, cid, true);
  };

  if (ex) {
    Object.assign(ex, {
      artwork: track.artwork || ex.artwork, ytId: track.ytId || ex.ytId, previewUrl: track.previewUrl || ex.previewUrl,
      album: track.album || ex.album, releaseDate: track.releaseDate || ex.releaseDate, releaseYear: track.releaseYear || ex.releaseYear,
      genre: track.genre || ex.genre, trackCount: track.trackCount || ex.trackCount,
      collectionId: track.collectionId || ex.collectionId || 0,
      country: track.country || ex.country || '',
      tracklist: (Array.isArray(track.tracklist) && track.tracklist.length) ? track.tracklist : ex.tracklist,
    });
    assignCol(ex);
    if (target === state.library) saveLibrary();
    else { try { localStorage.setItem(KEYS.library, JSON.stringify(target.slice(0, 250))); } catch (e) {} }
    if (_stateHooks.onLibraryUpsert) _stateHooks.onLibraryUpsert(ex, false);
    return ex;
  }

  target.unshift(track);
  assignCol(track);
  if (target === state.library) {
    state.shelfIndex = 0;
    saveLibrary();
  } else {
    try { localStorage.setItem(KEYS.library, JSON.stringify(target.slice(0, 250))); } catch (e) {}
  }
  if (_stateHooks.onLibraryUpsert) _stateHooks.onLibraryUpsert(track, true);
  return track;
}


export {
  KEYS, state, STARTER_CRATE, DIG_SCENES, DIG_CRATES, upgradeArtUrl1000, makeTrack,
  saveSettings, saveLiked, saveCollections, savePressings, saveSelectedVersions, saveCapturedSets,
  saveLibrary, saveSession, saveCoverCache, saveWikiCache, saveMbCache, saveAll,
  loadPersisted, getCollectionById, getActiveShelfTracks, getCollectionCount, getActiveCollectionName,
  createCollection, renameCollection, deleteCollection, isTrackInCollection, toggleTrackInCollection,
  getCollectionsForTrack, isTrackInMasterLibrary, getCurrentTrack, selectedTrack, findTrackByUid,
  isLiked, upsertLibrary,
};
