/* ==========================================================================
   LUUP · js/audio.js — Dual-Engine Audio / YouTube Player & On-Demand YT Poll
   ========================================================================== */
import { $, clamp } from './utils.js';
import {
  state, getActiveShelfTracks, getCurrentTrack, saveSettings, saveLibrary, saveSession, saveAll,
} from './state.js';
import {
  fetchItunesMeta, enqueueRealVinylLookup, fetchStreamUrl, searchStudio, upgradeMeta,
} from './api.js';
import { GL, requestRender, applyVinylTextures } from './gl.js';

const _audioCbs = {
  paintPlayer: null,
  paintStatus: null,
  updateMiniDock: null,
  updateScrubber: null,
  gotoPlayer: null,
  toast: null,
};
export function registerAudioCallbacks(cbs = {}) { Object.assign(_audioCbs, cbs); }

function updateMediaMeta(track) { if (!('mediaSession' in navigator) || !track) return; try { navigator.mediaSession.metadata = new MediaMetadata({ title: track.title || 'Track', artist: track.artist || 'Artist', album: track.album || 'LUUP', artwork: track.artwork ? [{ src: track.artwork, sizes: '1000x1000', type: 'image/jpeg' }] : [] }); } catch (e) {} }
function syncMediaState() { if (!('mediaSession' in navigator)) return; try { navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused'; if (typeof navigator.mediaSession.setPositionState === 'function' && state.duration > 0) navigator.mediaSession.setPositionState({ duration: state.duration, playbackRate: 1, position: clamp(state.currentTime || 0, 0, state.duration) }); } catch (e) {} }
function setupMediaHandlers() { if (!('mediaSession' in navigator)) return; try { navigator.mediaSession.setActionHandler('play', () => { if (!state.isPlaying) togglePlayPause(); }); navigator.mediaSession.setActionHandler('pause', () => { if (state.isPlaying) togglePlayPause(); }); navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack()); navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack(false)); navigator.mediaSession.setActionHandler('seekto', d => { if (d && Number.isFinite(d.seekTime) && state.duration > 0) seekToRatio(d.seekTime / state.duration); }); } catch (e) {} }
function stopBgAudio() { const el = $('bgAudioPlayer'); if (el) { try { el.pause(); } catch (e) {} el.removeAttribute('src'); try { el.load(); } catch (e) {} } }
function clearAutoplayTimer() { if (state.autoplayPromptTimer) { clearTimeout(state.autoplayPromptTimer); state.autoplayPromptTimer = null; } }
function stopYouTube() { clearAutoplayTimer(); if (state.ytReady && state.ytPlayer && typeof state.ytPlayer.pauseVideo === 'function') { try { state.ytPlayer.pauseVideo(); } catch (e) {} } }

async function playUrlOnAudio(url, track, token, statusNote = '') {
  stopYouTube(); stopBgAudio();
  const el = $('bgAudioPlayer'); if (!el || !url) return false;
  state.activeEngine = 'AUDIO'; el.src = url; el.volume = state.settings.volume / 100;
  state.needsTapToStart = false; state.currentTime = 0;
  try {
    await el.play(); if (token !== state.playRequestToken) return true;
    state.isPlaying = true; state.playbackStatus = statusNote;
    if (Number.isFinite(el.duration) && el.duration > 0) state.duration = el.duration;
  } catch (e) { if (token !== state.playRequestToken) return true; state.isPlaying = false; state.needsTapToStart = true; state.playbackStatus = 'Tap Play to drop the needle'; }
  updateMediaMeta(track); syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); return true;
}

function loadYouTubeApi() { const t = document.createElement('script'); t.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(t); }
window.onYouTubeIframeAPIReady = function () {
  const vars = { autoplay: 1, controls: 0, disablekb: 1, fs: 0, playsinline: 1, enablejsapi: 1, rel: 0, modestbranding: 1 };
  if (window.location.origin && window.location.origin.startsWith('http') && window.location.origin !== 'null') { vars.origin = window.location.origin; vars.widget_referrer = window.location.href; }
  state.ytPlayer = new YT.Player('ytPlayerMount', {
    host: 'https://www.youtube-nocookie.com', width: '200', height: '200', playerVars: vars,
    events: {
      onReady: () => {
        state.ytReady = true;
        try { const ifr = state.ytPlayer.getIframe(); if (ifr) { ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin'); ifr.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture'); } state.ytPlayer.unMute(); state.ytPlayer.setVolume(state.settings.volume); } catch (e) {}
        if (state.pendingYtId && state.activeEngine === 'YT') { const v = state.pendingYtId; state.pendingYtId = null; playViaYT(v); }
      },
      onStateChange: onYtStateChange, onError: onYtError
    }
  });
};
function playViaYT(videoId) {
  if (!videoId) return; stopBgAudio(); clearAutoplayTimer(); state.activeEngine = 'YT'; state.needsTapToStart = false; state.currentTime = 0;
  if (!state.ytReady || !state.ytPlayer || typeof state.ytPlayer.loadVideoById !== 'function') { state.pendingYtId = videoId; state.playbackStatus = 'Connecting turntable…'; (_audioCbs.paintStatus && _audioCbs.paintStatus)(); return; }
  state.loadedYtId = videoId; state.isPlaying = true; state.playbackStatus = 'Cueing record…';
  try { state.ytPlayer.unMute(); state.ytPlayer.setVolume(state.settings.volume); state.ytPlayer.loadVideoById({ videoId, startSeconds: 0 }); if (typeof state.ytPlayer.playVideo === 'function') state.ytPlayer.playVideo(); } catch (e) {}
  state.autoplayPromptTimer = setTimeout(() => {
    if (state.activeEngine !== 'YT' || !state.ytReady || !state.ytPlayer) return;
    let st = -1; try { st = state.ytPlayer.getPlayerState(); } catch (e) {}
    if (st === -1 || st === 5) { state.needsTapToStart = true; state.isPlaying = false; state.playbackStatus = 'Tap Play to drop the needle'; (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); }
  }, 2400);
  (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)();
}
function onYtStateChange(ev) {
  if (state.activeEngine !== 'YT') return;
  if (ev.data === YT.PlayerState.PLAYING) { clearAutoplayTimer(); state.isPlaying = true; state.needsTapToStart = false; state.playbackStatus = ''; try { state.ytPlayer.unMute(); state.ytPlayer.setVolume(state.settings.volume); const d = state.ytPlayer.getDuration(); if (d > 0) state.duration = d; } catch (e) {} syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); }
  else if (ev.data === YT.PlayerState.BUFFERING) { state.needsTapToStart = false; state.playbackStatus = 'Buffering…'; (_audioCbs.paintStatus && _audioCbs.paintStatus)(); }
  else if (ev.data === YT.PlayerState.PAUSED) { clearAutoplayTimer(); state.isPlaying = false; state.playbackStatus = ''; syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); }
  else if (ev.data === YT.PlayerState.CUED) { state.needsTapToStart = true; state.isPlaying = false; state.playbackStatus = 'Tap Play to drop the needle'; (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); }
  else if (ev.data === YT.PlayerState.ENDED) onTrackEnded();
}
function onYtError() {
  if (state.activeEngine !== 'YT') return; clearAutoplayTimer();
  const cur = getCurrentTrack();
  if (cur && cur.previewUrl) { playUrlOnAudio(cur.previewUrl, cur, state.playRequestToken, 'Studio preview'); return; }
  state.isPlaying = false; state.playbackStatus = 'Stream unavailable'; (_audioCbs.toast && _audioCbs.toast)('Track unavailable — skipping');
  syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)();
  setTimeout(() => { if (!state.isPlaying && state.queue.length > 1) nextTrack(true); }, 1300);
}

async function playQueue(tracks, startIndex = 0) {
  if (!tracks || !tracks.length) return;
  state.queue = tracks; state.queueIndex = ((startIndex % tracks.length) + tracks.length) % tracks.length;
  const track = getCurrentTrack(); if (!track) return;
  const token = ++state.playRequestToken; state.hasLoadedTrack = true;
  const shelf = getActiveShelfTracks();
  const li = shelf.findIndex(t => t.uid === track.uid);
  if (li >= 0) { state.shelfIndex = li; GL.shelfTarget = li; GL.shelfPos = li; }
  state.duration = track.durationHint || 0; state.currentTime = 0; state.playbackStatus = 'Cueing record…';
  saveSession(); updateMediaMeta(track); upgradeMeta(track, false); enqueueRealVinylLookup(track, true); applyVinylTextures(track);
  requestRender(800); (_audioCbs.gotoPlayer && _audioCbs.gotoPlayer)(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)();

  if (!track.ytId) {
    const res = await searchStudio(`${track.artist} ${track.title}`, true);
    if (token !== state.playRequestToken) return;
    if (res && res[0] && res[0].ytId) { track.ytId = res[0].ytId; saveLibrary(); }
  }
  if (track.ytId) {
    const streamUrl = await fetchStreamUrl(track.ytId);
    if (token !== state.playRequestToken) return;
    if (streamUrl) { const ok = await playUrlOnAudio(streamUrl, track, token, ''); if (ok) return; }
    if (track.previewUrl && !state.ytReady) { await playUrlOnAudio(track.previewUrl, track, token, 'Studio preview'); return; }
    playViaYT(track.ytId); return;
  }
  if (track.previewUrl) await playUrlOnAudio(track.previewUrl, track, token, 'Studio preview');
  else {
    const meta = await fetchItunesMeta(track.title, track.artist, '', track.album || '', track.country || 'US');
    if (token !== state.playRequestToken) return;
    if (meta && meta.previewUrl) { track.previewUrl = meta.previewUrl; saveLibrary(); await playUrlOnAudio(track.previewUrl, track, token, 'Studio preview'); }
    else { state.isPlaying = false; state.playbackStatus = 'Audio stream unavailable'; (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); }
  }
}

export function togglePlayPause() {
  const track = getCurrentTrack(); if (!track) return;
  if (state.activeEngine === 'AUDIO') {
    const el = $('bgAudioPlayer');
    if (!el || !el.src) { playQueue(state.queue.length ? state.queue : getActiveShelfTracks(), state.queueIndex); return; }
    if (el.paused) el.play().then(() => { state.isPlaying = true; state.needsTapToStart = false; syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); }).catch(() => {});
    else { el.pause(); state.isPlaying = false; syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); }
    return;
  }
  if (!state.ytReady || !state.ytPlayer) { playViaYT(track.ytId); return; }
  let st = -1; try { st = state.ytPlayer.getPlayerState(); } catch (e) {}
  if (st === YT.PlayerState.PLAYING) { state.ytPlayer.pauseVideo(); state.isPlaying = false; }
  else if (state.loadedYtId === track.ytId && (st === YT.PlayerState.PAUSED || st === YT.PlayerState.CUED || st === -1)) { state.needsTapToStart = false; state.ytPlayer.unMute(); state.ytPlayer.setVolume(state.settings.volume); state.ytPlayer.playVideo(); state.isPlaying = true; }
  else { playViaYT(track.ytId); return; }
  syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)();
};
export function nextTrack(fromAutoEnd = false) {
  if (!state.queue.length) return;
  if (state.settings.shuffle && state.queue.length > 1) { let r = state.queueIndex; while (r === state.queueIndex) r = Math.floor(Math.random() * state.queue.length); playQueue(state.queue, r); return; }
  const nxt = state.queueIndex + 1;
  if (nxt >= state.queue.length && state.settings.repeat === 'off' && fromAutoEnd) { state.isPlaying = false; syncYtPollTimer(); requestRender(700); syncMediaState(); (_audioCbs.paintPlayer && _audioCbs.paintPlayer)(); (_audioCbs.updateMiniDock && _audioCbs.updateMiniDock)(); return; }
  playQueue(state.queue, nxt);
};
export function prevTrack() { if (state.currentTime > 4) { seekToRatio(0); return; } if (!state.queue.length) return; playQueue(state.queue, state.queueIndex - 1); };
function onTrackEnded() {
  if (state.settings.repeat === 'one') {
    seekToRatio(0);
    if (state.activeEngine === 'AUDIO') { const el = $('bgAudioPlayer'); if (el) el.play().catch(() => {}); }
    else if (state.ytReady && state.ytPlayer) { try { state.ytPlayer.playVideo(); } catch (e) {} }
  } else nextTrack(true);
}
function seekToRatio(ratio) {
  const r = clamp(ratio, 0, 1);
  if (GL.tonearmState) GL.tonearmState.scrubCueTimer = 0.36;
  if (state.activeEngine === 'AUDIO') {
    const el = $('bgAudioPlayer');
    if (el && Number.isFinite(el.duration) && el.duration > 0) {
      el.currentTime = r * el.duration; state.currentTime = el.currentTime; state.duration = el.duration;
    } else {
      const d = state.duration > 0 ? state.duration : ((getCurrentTrack()?.durationHint) || 180);
      state.duration = d; state.currentTime = r * d;
    }
  } else if (state.ytReady && state.ytPlayer && state.duration > 0) {
    const t = r * state.duration; try { state.ytPlayer.seekTo(t, true); } catch (e) {} state.currentTime = t;
  } else {
    const d = state.duration > 0 ? state.duration : ((getCurrentTrack()?.durationHint) || 180);
    state.duration = d; state.currentTime = r * d;
  }
  requestRender(650); syncMediaState(); (_audioCbs.updateScrubber && _audioCbs.updateScrubber)();
}
export function adjustVolume(val) {
  state.settings.volume = clamp(Math.round(Number(val)), 0, 100);
  const el = $('bgAudioPlayer'); if (el) el.volume = state.settings.volume / 100;
  if (state.ytReady && state.ytPlayer && typeof state.ytPlayer.setVolume === 'function') { try { state.ytPlayer.setVolume(state.settings.volume); } catch (e) {} }
  saveSettings(); const s = $('volSlider'); if (s && Number(s.value) !== state.settings.volume) s.value = state.settings.volume;
};



let _ytPollId = null;
let _ytPollTick = 0;
let _audioSaveTick = 0;

export function syncYtPollTimer() {
  const need = Boolean(!document.hidden && state.isPlaying && state.activeEngine === 'YT' && state.ytReady && state.ytPlayer);
  if (need && !_ytPollId) {
    _ytPollId = setInterval(() => {
      if (document.hidden || !state.isPlaying || state.activeEngine !== 'YT' || !state.ytReady || !state.ytPlayer) {
        syncYtPollTimer();
        return;
      }
      try {
        const ct = state.ytPlayer.getCurrentTime();
        const d = state.ytPlayer.getDuration();
        if (Number.isFinite(ct)) state.currentTime = ct;
        if (Number.isFinite(d) && d > 0) state.duration = d;
        if (_audioCbs.updateScrubber) _audioCbs.updateScrubber();
        if (++_ytPollTick % 16 === 0) saveSession();
      } catch (e) {}
    }, 280);
  } else if (!need && _ytPollId) {
    clearInterval(_ytPollId);
    _ytPollId = null;
  }
}

export function setupAudioEvents() {
  const bg = $('bgAudioPlayer');
  if (bg) {
    bg.addEventListener('timeupdate', () => {
      if (state.activeEngine !== 'AUDIO') return;
      state.currentTime = bg.currentTime || 0;
      if (Number.isFinite(bg.duration) && bg.duration > 0) state.duration = bg.duration;
      if (_audioCbs.updateScrubber) _audioCbs.updateScrubber();
      if (++_audioSaveTick % 16 === 0) { saveSession(); syncMediaState(); }
    });
    bg.addEventListener('loadedmetadata', () => {
      if (state.activeEngine !== 'AUDIO') return;
      if (Number.isFinite(bg.duration) && bg.duration > 0) state.duration = bg.duration;
      syncMediaState();
    });
    bg.addEventListener('ended', () => { if (state.activeEngine === 'AUDIO') onTrackEnded(); });
    bg.addEventListener('pause', () => {
      if (state.activeEngine === 'AUDIO') {
        state.isPlaying = false;
        syncYtPollTimer(); requestRender(700);
        syncMediaState();
        if (_audioCbs.paintPlayer) _audioCbs.paintPlayer();
        if (_audioCbs.updateMiniDock) _audioCbs.updateMiniDock();
      }
    });
    bg.addEventListener('play', () => {
      if (state.activeEngine === 'AUDIO') {
        state.isPlaying = true; state.needsTapToStart = false;
        syncYtPollTimer(); requestRender(800);
        syncMediaState();
        if (_audioCbs.paintPlayer) _audioCbs.paintPlayer();
        if (_audioCbs.updateMiniDock) _audioCbs.updateMiniDock();
      }
    });
    bg.addEventListener('error', () => {
      if (state.activeEngine !== 'AUDIO') return;
      const cur = getCurrentTrack();
      if (cur && cur.ytId && bg.src !== cur.previewUrl) playViaYT(cur.ytId);
    });
  }
  window.addEventListener('pagehide', saveAll);
  window.addEventListener('beforeunload', saveAll);
  document.addEventListener('visibilitychange', () => {
    syncYtPollTimer();
    if (document.visibilityState === 'hidden') {
      saveAll(); syncMediaState();
    } else {
      requestRender(600);
    }
  });
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(evt => document.addEventListener(evt, e => e.preventDefault(), { passive: false }));
  window.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) e.preventDefault(); }, { passive: false });
}


export {
  updateMediaMeta, syncMediaState, setupMediaHandlers,
  loadYouTubeApi, playQueue, seekToRatio,
};
