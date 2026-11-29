// 러스트 클리너 — 공용 소리·신호 (아이폰: 소리 + 화면 색, 안드로이드: + 진동)
let ctx = null, master = null, wake = null, wantAwake = false;

export const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
  && !/iPhone|iPad|iPod/.test(navigator.userAgent);

export async function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    }
    if (ctx.state !== 'running') await ctx.resume();
    // 아이폰 무음 스위치·첫 재생 깨우기용 아주 짧은 무음
    const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
    s.buffer = b; s.connect(master); s.start(0);
  } catch (e) {}
}
export function isUnlocked() { return !!ctx && ctx.state === 'running'; }
export function now() { return ctx ? ctx.currentTime : performance.now() / 1000; }

export function beep({ freq = 880, dur = 0.12, vol = 0.5, type = 'sine', at = 0, slide = 0 } = {}) {
  if (!ctx) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  const t = ctx.currentTime + Math.max(0, at);
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.linearRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

const CUES = {
  tick: [{ freq: 1200, dur: 0.04, vol: 0.25, type: 'square' }],
  count: [{ freq: 660, dur: 0.12, vol: 0.55 }],
  go: [{ freq: 990, dur: 0.35, vol: 0.7, type: 'triangle' }],
  rest: [{ freq: 520, dur: 0.18, vol: 0.55 }, { freq: 390, dur: 0.28, vol: 0.55, at: 0.2 }],
  half: [{ freq: 880, dur: 0.1, vol: 0.5 }, { freq: 880, dur: 0.1, vol: 0.5, at: 0.16 }],
  last: [{ freq: 1320, dur: 0.08, vol: 0.5 }, { freq: 1320, dur: 0.08, vol: 0.5, at: 0.12 }, { freq: 1320, dur: 0.08, vol: 0.5, at: 0.24 }],
  done: [{ freq: 660, dur: 0.15, vol: 0.6 }, { freq: 880, dur: 0.15, vol: 0.6, at: 0.17 }, { freq: 1320, dur: 0.4, vol: 0.6, at: 0.34, type: 'triangle' }],
  down: [{ freq: 700, dur: 0.22, vol: 0.6, slide: -320, type: 'triangle' }],
  hold: [{ freq: 520, dur: 0.07, vol: 0.5, type: 'square' }],
  up: [{ freq: 520, dur: 0.18, vol: 0.6, slide: 420, type: 'triangle' }],
};
export function cue(name, at = 0) {
  (CUES[name] || CUES.tick).forEach(c => beep({ ...c, at: at + (c.at || 0) }));
}

let flashEl = null;
export function flash(color = '#ffffff', ms = 180) {
  if (!flashEl) {
    flashEl = document.createElement('div');
    flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:999;opacity:0;transition:opacity .12s';
    document.body.appendChild(flashEl);
  }
  flashEl.style.background = color; flashEl.style.opacity = '0.55';
  clearTimeout(flashEl._t); flashEl._t = setTimeout(() => { flashEl.style.opacity = '0'; }, ms);
}
export function vibrate(pattern) { if (canVibrate) try { navigator.vibrate(pattern); } catch (e) {} }

export async function keepAwake(on) {
  wantAwake = on;
  try {
    if (on && 'wakeLock' in navigator && !wake) {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => { wake = null; });
    } else if (!on && wake) { await wake.release(); wake = null; }
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wantAwake) keepAwake(true);
  if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
});
