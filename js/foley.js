/* ==========================================================================
   LUUP · js/foley.js — Synthesized Tactile Web Audio Foley (Zero External Files)
   ========================================================================== */
import { clamp } from './utils.js';
import { state } from './state.js';

const Foley = (() => {
  let ctx = null, noiseBuf = null, crackleBuf = null, crackleSrc = null, crackleGain = null, crackleActive = false;

  const ensureCtx = () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      return ctx;
    } catch (e) { return null; }
  };

  const getNoise = ac => {
    if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
    const len = Math.floor(ac.sampleRate * 0.5);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  };

  const getCrackleBuf = ac => {
    if (crackleBuf && crackleBuf.sampleRate === ac.sampleRate) return crackleBuf;
    const len = Math.floor(ac.sampleRate * 3.0);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      let v = (b0 + b1 + b2) * 0.14;
      // Occasional soft vinyl micro-dust ticks
      if (Math.random() < 0.00055) v += (Math.random() * 2 - 1) * (0.28 + Math.random() * 0.35);
      data[i] = clamp(v, -0.85, 0.85);
    }
    crackleBuf = buf;
    return buf;
  };

  const canPlay = () => Boolean(state && state.settings && state.settings.foleyEnabled && ctx && ctx.state === 'running');

  return {
    unlock() {
      if (ctx && ctx.state === 'running') return;
      try {
        const ac = ensureCtx();
        if (ac && ac.state === 'running') this.syncCrackle();
      } catch (e) {}
    },
    shelfTick() {
      try {
        if (!canPlay()) return;
        const now = ctx.currentTime;
        const src = ctx.createBufferSource(); src.buffer = getNoise(ctx);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1680 + Math.random() * 260, now); bp.Q.value = 2.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.042, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
        src.connect(bp); bp.connect(g); g.connect(ctx.destination);
        src.start(now, Math.random() * 0.2, 0.03);
      } catch (e) {}
    },
    sleeveSlide() {
      try {
        if (!canPlay()) return;
        const now = ctx.currentTime;
        const src = ctx.createBufferSource(); src.buffer = getNoise(ctx);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
        lp.frequency.setValueAtTime(420, now);
        lp.frequency.exponentialRampToValueAtTime(1180, now + 0.075);
        lp.frequency.exponentialRampToValueAtTime(340, now + 0.19);
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 130;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.052, now + 0.045);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.195);
        src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(ctx.destination);
        src.start(now, Math.random() * 0.15, 0.21);
      } catch (e) {}
    },
    needleDrop() {
      try {
        if (!canPlay()) return;
        const now = ctx.currentTime;
        // Warm stylus-on-vinyl low-frequency thump
        const osc = ctx.createOscillator(); osc.type = 'triangle';
        osc.frequency.setValueAtTime(94, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, now);
        og.gain.linearRampToValueAtTime(0.11, now + 0.008);
        og.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        osc.connect(og); og.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.15);
        // 3 tiny lead-in dust crackles over ~160ms
        [0.018, 0.068, 0.122].forEach((offset, idx) => {
          const src = ctx.createBufferSource(); src.buffer = getNoise(ctx);
          const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400 + idx * 500;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now + offset);
          g.gain.linearRampToValueAtTime(0.032 - idx * 0.006, now + offset + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.018);
          src.connect(hp); hp.connect(g); g.connect(ctx.destination);
          src.start(now + offset, Math.random() * 0.2, 0.022);
        });
      } catch (e) {}
    },
    syncCrackle() {
      try {
        const want = Boolean(canPlay() && state.settings.crackleEnabled && state.view === 'player' && state.isPlaying);
        if (want) {
          if (!crackleActive) {
            const src = ctx.createBufferSource();
            src.buffer = getCrackleBuf(ctx);
            src.loop = true;
            const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, ctx.currentTime);
            g.gain.setTargetAtTime(0.032, ctx.currentTime, 0.22);
            src.connect(lp); lp.connect(g); g.connect(ctx.destination);
            src.start();
            crackleSrc = src; crackleGain = g; crackleActive = true;
          }
        } else if (crackleActive) {
          const g = crackleGain, s = crackleSrc;
          crackleActive = false; crackleGain = null; crackleSrc = null;
          if (g && ctx) {
            g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
            setTimeout(() => { try { if (s) s.stop(); } catch (e) {} }, 320);
          }
        }
      } catch (e) {}
    },
  };
})();


export { Foley };
