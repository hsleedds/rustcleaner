// 러스트 클리너 — 맨몸운동 영상 분석 (반복 세기 · 템포 · 플랭크 버티기 · 실시간 세기)
// 러프 클리너 analysis.js의 움직임 곡선(배경 중앙값 + 움직이는 픽셀 무게중심)을 고쳐 씀.
// 외부 라이브러리 없음. 갤럭시 크롬 / 아이폰 사파리 대상. 영상은 절대 자르지 않는다.

const SMALL_W = 96;           // 움직임 계산용 작은 화면 가로 픽셀
const MAX_FRAMES = 1500;      // 메모리 한도(작은 흑백 장면 수)
const GRID_DT = 0.02;         // 곡선을 고르게 다시 뽑는 간격(초)
const MIN_GAP = 0.6;          // 골짜기·봉우리 사이 최소 간격(초)
const AMP_FRAC = 0.3;         // 진폭 문턱 = 곡선 범위의 30%
const HOLD_FRAC = 0.12;       // 바닥 값에서 범위의 12% 안 = 바닥 근처
const VEL_FRAC = 0.15;        // 1회 최고 속도의 15% 이하 = 멈춰 있음
const DIFF_THR = 22;          // 배경과 「다르다」고 볼 밝기 차이(0..255)

// ───────── 공용 도구 ─────────
function toURL(src) {
  if (typeof src === 'string') return { url: src, revoke: () => {} };
  const url = URL.createObjectURL(src);
  return { url, revoke: () => URL.revokeObjectURL(url) };
}
function smooth(arr, n) {
  if (n <= 1) return arr.slice();
  const out = new Array(arr.length), h = Math.floor(n / 2);
  for (let i = 0; i < arr.length; i++) {
    let s = 0, c = 0;
    for (let k = i - h; k <= i + h; k++) if (k >= 0 && k < arr.length) { s += arr[k]; c++; }
    out[i] = s / c;
  }
  return out;
}
function percentile(arr, p) {
  const a = Array.from(arr).filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return 0;
  return a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))];
}
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// 비어 있는 값(NaN)을 앞뒤 값으로 직선 보간. 끝은 가장 가까운 값으로 채움. 전부 비면 null
function fillGaps(y) {
  const out = Array.from(y), n = out.length;
  const good = [];
  for (let i = 0; i < n; i++) if (Number.isFinite(out[i])) good.push(i);
  if (!good.length) return null;
  for (let i = 0; i < good[0]; i++) out[i] = out[good[0]];
  for (let i = good[good.length - 1] + 1; i < n; i++) out[i] = out[good[good.length - 1]];
  for (let k = 0; k < good.length - 1; k++) {
    const a = good[k], b = good[k + 1];
    for (let i = a + 1; i < b; i++) out[i] = out[a] + (out[b] - out[a]) * (i - a) / (b - a);
  }
  return out;
}

// 고르지 않은 시각(t)의 값을 dt 간격으로 다시 뽑음(직선 보간)
function resampleUniform(t, y, dt = GRID_DT) {
  const tu = [], yu = [];
  if (t.length < 2) return { t: tu, y: yu };
  let j = 0;
  for (let x = t[0]; x <= t[t.length - 1] + 1e-9; x += dt) {
    while (j < t.length - 2 && t[j + 1] < x) j++;
    const a = t[j], b = t[j + 1], f = b > a ? clamp01((x - a) / (b - a)) : 0;
    tu.push(x); yu.push(y[j] + (y[j + 1] - y[j]) * f);
  }
  return { t: tu, y: yu };
}

// ───────── 순수 계산: 골짜기·봉우리 찾기 ─────────
// ys: 고른 간격의 부드러운 y(아래로 갈수록 큼). 지그재그 방식:
//  지금까지의 극값에서 문턱(thr) 이상 되돌아오면 그 극값을 확정.
// 반환 [{i, type:'top'|'bottom'}] (top = 화면 위 = y 작음, bottom = 가장 낮은 자세 = y 큼), 번갈아 나옴
function findExtrema(t, ys, { minGap = MIN_GAP, ampFrac = AMP_FRAC, minRange = 0.02 } = {}) {
  const n = ys.length;
  if (n < 3) return { ext: [], range: 0, thr: 0 };
  const range = percentile(ys, 0.97) - percentile(ys, 0.03);
  if (range < minRange) return { ext: [], range, thr: 0 };
  const thr = ampFrac * range;
  const ext = [];
  let mode = 0, minI = 0, maxI = 0;
  for (let i = 1; i < n; i++) {
    const y = ys[i];
    if (mode === 0) {
      if (y < ys[minI]) minI = i;
      if (y > ys[maxI]) maxI = i;
      if (y - ys[minI] >= thr && minI < i) { ext.push({ i: minI, type: 'top' }); mode = 1; maxI = i; }
      else if (ys[maxI] - y >= thr && maxI < i) { ext.push({ i: maxI, type: 'bottom' }); mode = -1; minI = i; }
    } else if (mode === 1) {           // 내려가는 중: 가장 낮은 자세(y 최대) 찾기
      if (y > ys[maxI]) maxI = i;
      else if (ys[maxI] - y >= thr) { ext.push({ i: maxI, type: 'bottom' }); mode = -1; minI = i; }
    } else {                           // 올라가는 중: 위(y 최소) 찾기
      if (y < ys[minI]) minI = i;
      else if (y - ys[minI] >= thr) { ext.push({ i: minI, type: 'top' }); mode = 1; maxI = i; }
    }
  }
  // 바닥 뒤 문턱 이상 올라온 상태로 끝나면 마지막 위를 넣음
  if (mode === -1) ext.push({ i: minI, type: 'top' });

  // 최소 간격: 너무 가까운 두 극값은 한 쌍으로 지우고, 같은 종류 중 더 뚜렷한 쪽을 남김
  let changed = true;
  while (changed) {
    changed = false;
    for (let k = 0; k < ext.length - 1; k++) {
      if (t[ext[k + 1].i] - t[ext[k].i] >= minGap) continue;
      changed = true;
      if (k + 2 < ext.length) {
        const a = ext[k], c = ext[k + 2];   // 같은 종류
        const better = a.type === 'bottom' ? (ys[a.i] > ys[c.i] ? a : c) : (ys[a.i] < ys[c.i] ? a : c);
        ext.splice(k, 3, better);
      } else ext.splice(k + 1, 1);           // 맨 끝의 짧은 꼬리 버림
      break;
    }
  }
  return { ext, range, thr };
}

// ───────── 순수 계산: 1회의 템포 ─────────
// i0 = 시작 위, ib = 가장 낮은 곳, i1 = 끝 위 (고른 간격 t, 부드러운 ys)
// hold = 바닥 값에서 범위의 12% 안 + 거의 멈춤, down = 움직이기 시작 → hold 시작, up = hold 끝 → 위에서 멈춤
function tempoForRep(t, ys, i0, ib, i1, range, { holdFrac = HOLD_FRAC, velFrac = VEL_FRAC } = {}) {
  const n = ys.length;
  const vel = (i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    return b > a ? (ys[b] - ys[a]) / (t[b] - t[a]) : 0;
  };
  let peak = 0;
  for (let i = i0; i <= i1; i++) peak = Math.max(peak, Math.abs(vel(i)));
  const vThr = velFrac * peak, gapTol = 0.15;
  const still = (i) => Math.abs(vel(i)) <= vThr;

  // 바닥 멈춤: ib에서 양쪽으로, 바닥 구역 안이고 멈춰 있는 곳까지(짧은 흔들림 0.15초는 봐 줌)
  const zone = ys[ib] - holdFrac * range;
  let j = ib, hs = ib;
  while (j - 1 > i0 && ys[j - 1] >= zone) { j--; if (still(j)) hs = j; else if (t[hs] - t[j] > gapTol) break; }
  j = ib; let he = ib;
  while (j + 1 < i1 && ys[j + 1] >= zone) { j++; if (still(j)) he = j; else if (t[j] - t[he] > gapTol) break; }

  // 시작: 위에 머물다 움직이기 시작한 곳 / 끝: 다시 위에서 멈춘 곳
  const topZone0 = ys[i0] + holdFrac * range, topZone1 = ys[i1] + holdFrac * range;
  j = i0; let s = i0;
  while (j + 1 < hs && ys[j + 1] <= topZone0) { j++; if (still(j)) s = j; else if (t[j] - t[s] > gapTol) break; }
  j = i1; let e = i1;
  while (j - 1 > he && ys[j - 1] <= topZone1) { j--; if (still(j)) e = j; else if (t[e] - t[j] > gapTol) break; }

  return {
    start: t[s], bottom: t[ib], end: t[e],
    down: t[hs] - t[s], hold: t[he] - t[hs], up: t[e] - t[he],
  };
}

// 곡선 전체 → 반복 목록 (초 단위, 둘째 자리)
function detectReps(t, y, { exercise = 'squat', firstSide = 'L', minGap = MIN_GAP, ampFrac = AMP_FRAC } = {}) {
  const filled = fillGaps(y);
  if (!filled || t.length < 5) return { reps: [], tu: [], ys: [], range: 0 };
  const { t: tu, y: yu } = resampleUniform(t, filled, GRID_DT);
  const w = Math.max(1, Math.round(0.16 / GRID_DT)) | 1;   // 약 0.16초 평활 두 번
  const ys = smooth(smooth(yu, w), w);
  const { ext, range } = findExtrema(tu, ys, { minGap, ampFrac });
  const reps = [];
  for (let k = 1; k < ext.length - 1; k++) {
    if (ext[k].type !== 'bottom' || ext[k - 1].type !== 'top' || ext[k + 1].type !== 'top') continue;
    const r = tempoForRep(tu, ys, ext[k - 1].i, ext[k].i, ext[k + 1].i, range);
    reps.push(r);
  }
  const other = firstSide === 'R' ? 'L' : 'R';
  const out = reps.map((r, i) => ({
    start: r2(r.start), bottom: r2(r.bottom), end: r2(r.end),
    down: r2(r.down), hold: r2(r.hold), up: r2(r.up),
    side: exercise === 'lunge' ? (i % 2 === 0 ? (firstSide === 'R' ? 'R' : 'L') : other) : null,
  }));
  return { reps: out, tu, ys, range };
}

// ───────── 순수 계산: 플랭크 버티기 ─────────
// e = 장면 간 차이. 낮게 유지된 가장 긴 구간(짧은 흔들림 0.5초까지는 이어 봄)
function plankHold(t, e) {
  if (t.length < 5) return { holdSec: 0, start: null, end: null, steadiness: 0 };
  const { t: tu, y: eu } = resampleUniform(t, e, GRID_DT);
  const se = smooth(eu, Math.max(1, Math.round(0.4 / GRID_DT)) | 1);
  const lo = percentile(se, 0.2), hi = percentile(se, 0.95);
  const thr = Math.max(lo + 0.25 * (hi - lo), lo * 1.6, lo + 0.8);
  const gapTol = 0.5;
  let best = null, curS = -1, lastLow = -1;
  for (let i = 0; i <= se.length; i++) {
    const low = i < se.length && se[i] <= thr;
    if (low) { if (curS < 0) curS = i; lastLow = i; continue; }
    if (curS >= 0 && (i >= se.length || tu[i] - tu[lastLow] > gapTol)) {
      if (!best || tu[lastLow] - tu[curS] > best.len) best = { s: curS, e: lastLow, len: tu[lastLow] - tu[curS] };
      curS = -1;
    }
  }
  if (!best) return { holdSec: 0, start: null, end: null, steadiness: 0 };
  let ex = 0, c = 0;
  for (let i = best.s; i <= best.e; i++) { ex += Math.max(0, se[i] - lo); c++; }
  const steadiness = clamp01(1 - (ex / Math.max(1, c)) / Math.max(1e-6, thr - lo));
  return { holdSec: r2(best.len), start: r2(tu[best.s]), end: r2(tu[best.e]), steadiness: r2(steadiness) };
}

// ───────── 영상 → 작은 흑백 장면들 ─────────
function makeHiddenVideo(url) {
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.playsInline = true;
  v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.setAttribute('muted', '');
  v.preload = 'auto'; v.crossOrigin = 'anonymous';
  v.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0.01;pointer-events:none';
  v.src = url;
  document.body.appendChild(v);
  return v;
}
function waitEvent(el, name, ms = 15000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { el.removeEventListener(name, on); rej(new Error('시간 초과: ' + name)); }, ms);
    const on = () => { clearTimeout(t); el.removeEventListener(name, on); res(); };
    el.addEventListener(name, on);
  });
}
async function seekTo(video, t, ms = 5000) {
  if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return;
  const p = waitEvent(video, 'seeked', ms).catch(() => {});
  video.currentTime = t;
  await p;
}
// 휴대폰 녹화(webm)는 길이가 Infinity로 나올 때가 있음 → 끝으로 한 번 이동해 길이를 알아냄
async function fixDuration(video) {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  const p = waitEvent(video, 'durationchange', 5000).catch(() => {});
  video.currentTime = 1e7;
  await p;
  await seekTo(video, 0);
  return Number.isFinite(video.duration) ? video.duration : 0;
}

// 짧게 재생하며 mediaTime 간격으로 원본 초당 장면 수 추정
async function probeFps(video, t0, t1) {
  const mts = [];
  await new Promise((resolve) => {
    let done = false;
    const fin = () => { if (done) return; done = true; video.pause(); resolve(); };
    const onFrame = (now, meta) => {
      mts.push(meta.mediaTime);
      if (mts.length >= 12 || meta.mediaTime >= t1 - 0.05) fin(); else video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
    video.playbackRate = 0.25;   // 천천히 → 장면 건너뜀 없이 간격 측정
    const p = video.play(); if (p && p.catch) p.catch(fin);
    setTimeout(fin, 3000);
  });
  video.playbackRate = 1;
  const d = [];
  for (let i = 1; i < mts.length; i++) { const x = mts[i] - mts[i - 1]; if (x > 1e-4) d.push(x); }
  if (!d.length) return 30;
  const fps = 1 / percentile(d, 0.25);
  const common = [24, 25, 30, 48, 50, 60, 90, 100, 120, 180, 240];
  let best = common[0];
  for (const c of common) if (Math.abs(c - fps) < Math.abs(best - fps)) best = c;
  return Math.abs(best - fps) / fps < 0.12 ? best : Math.round(fps);
}

// 반환 { t, y, top, bottom, mass, e, fpsGuess, duration }
async function motionCurve(src, { start = 0, end = null, onProgress } = {}) {
  const { url, revoke } = toURL(src);
  const video = makeHiddenVideo(url);
  const prog = (p) => { if (onProgress) try { onProgress(clamp01(p)); } catch (e) {} };
  try {
    if (video.readyState < 1) await waitEvent(video, 'loadedmetadata');
    const duration = await fixDuration(video);
    const t0 = Math.max(0, start || 0);
    const t1 = Math.min(duration || Infinity, end == null ? duration : end);
    const span = Math.max(0.001, t1 - t0);
    const vw = video.videoWidth || 640, vh = video.videoHeight || 360;
    const w = SMALL_W, h = Math.max(16, Math.round(SMALL_W * vh / vw));
    const P = w * h;
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const frames = [], times = [];
    const minDt = Math.max(1 / 20, span / MAX_FRAMES);   // 초당 최대 20장
    const grab = (mt) => {
      ctx.drawImage(video, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h).data;
      const g = new Uint8Array(P);
      for (let i = 0, j = 0; j < P; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      frames.push(g); times.push(mt);
    };

    const hasRVFC = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    let fpsGuess = null;
    if (hasRVFC) {
      try {
        await seekTo(video, t0);
        fpsGuess = await probeFps(video, t0, t1);
        const rate = span > 6 ? 2 : 1;      // 운동 영상은 촘촘할 필요 없음 → 2배속으로 빨리
        await seekTo(video, t0);
        let lastMt = null;
        await new Promise((resolve) => {
          let done = false;
          const finish = () => { if (done) return; done = true; video.pause(); resolve(); };
          const onFrame = (now, meta) => {
            if (done) return;
            const mt = meta.mediaTime;
            if (mt >= t0 - 0.02 && mt <= t1 + 0.02 && (lastMt === null || mt >= lastMt + minDt * 0.9)) { grab(mt); lastMt = mt; }
            prog(0.9 * (mt - t0) / span);
            if (mt >= t1 - 0.03 || video.ended) finish();
            else video.requestVideoFrameCallback(onFrame);
          };
          video.requestVideoFrameCallback(onFrame);
          video.addEventListener('ended', finish, { once: true });
          video.playbackRate = rate;
          const p = video.play(); if (p && p.catch) p.catch(() => finish());
          setTimeout(finish, (span / rate) * 3000 + 5000);
        });
      } catch (e) { /* 대안 경로로 */ }
    }
    if (!hasRVFC || frames.length < Math.max(8, span * 4)) {
      // 대안: 장면 단위 이동(seek) — 느리지만 확실(requestVideoFrameCallback 없는 옛 사파리 등)
      frames.length = 0; times.length = 0;
      video.pause();
      const step = Math.max(1 / 10, span / 600);
      for (let t = t0; t <= t1 + 1e-6; t += step) {
        await seekTo(video, Math.min(t, Math.max(t0, t1 - 0.01)));
        grab(video.currentTime);
        prog(0.9 * (t - t0) / span);
      }
    }
    prog(0.92);
    const cur = computeCurves(frames, times, w, h);
    return { ...cur, fpsGuess, duration };
  } finally {
    video.pause(); video.removeAttribute('src'); try { video.load(); } catch (e) {}
    video.remove(); revoke();
  }
}

// 배경(픽셀별 중앙값)과 다른 「움직이는 픽셀」로
//  y = 무게중심 높이(위=0, 아래=1), top/bottom = 그 영역의 위·아래 경계(비율), mass = 픽셀 수
//  e = 바로 앞 장면과의 평균 밝기 차이(움직임 에너지, 플랭크용)
// 몸이 멈춰 있어도 배경과 다르면 잡히므로 y는 위치 그 자체(속도 아님). 잡힌 픽셀이 너무 적으면 NaN
function computeCurves(frames, times, w, h) {
  const N = frames.length, P = w * h;
  if (N < 3) return { t: [], y: [], top: [], bottom: [], mass: [], e: [] };
  const stepS = Math.max(1, Math.floor(N / 200));
  const sample = []; for (let i = 0; i < N; i += stepS) sample.push(frames[i]);
  const M = sample.length, bg = new Uint8Array(P), col = new Uint8Array(M);
  for (let p = 0; p < P; p++) {
    for (let k = 0; k < M; k++) col[k] = sample[k][p];
    col.sort(); bg[p] = col[M >> 1];
  }
  const minMass = Math.max(8, Math.round(P * 0.003));
  const t = [], y = [], top = [], bottom = [], mass = [], e = [];
  const rows = new Int32Array(h);
  for (let i = 0; i < N; i++) {
    const f = frames[i];
    rows.fill(0);
    let m = 0, sy = 0;
    for (let yy = 0, p = 0; yy < h; yy++) for (let x = 0; x < w; x++, p++) {
      const d = f[p] - bg[p];
      if (d > DIFF_THR || d < -DIFF_THR) { m++; sy += yy; rows[yy]++; }
    }
    let es = 0;
    if (i > 0) { const prev = frames[i - 1]; for (let p = 0; p < P; p++) { const d = f[p] - prev[p]; es += d < 0 ? -d : d; } }
    t.push(times[i]); mass.push(m); e.push(es / P);
    if (m >= minMass) {
      // 위·아래 경계: 잡음에 덜 흔들리게 누적 2%·98% 지점
      const lo = m * 0.02, hi = m * 0.98;
      let c = 0, a = -1, b = h - 1;
      for (let yy = 0; yy < h; yy++) { c += rows[yy]; if (a < 0 && c >= lo) a = yy; if (c >= hi) { b = yy; break; } }
      y.push((sy / m + 0.5) / h); top.push(a / h); bottom.push((b + 1) / h);
    } else { y.push(NaN); top.push(NaN); bottom.push(NaN); }
  }
  if (e.length > 1) e[0] = e[1];
  return { t, y, top, bottom, mass, e };
}

// ───────── 공개: 영상 분석 ─────────
export async function analyzeReps(src, { exercise = 'squat', view = 'side', start = null, end = null, firstSide = 'L', onProgress } = {}) {
  const prog = (p) => { if (onProgress) try { onProgress(clamp01(p)); } catch (e) {} };
  prog(0);
  const notes = [];
  const m = await motionCurve(src, { start: start || 0, end, onProgress: prog });
  const result = { reps: [], holdSec: null, plank: null, curve: { t: [], y: [] }, notes, fpsGuess: m.fpsGuess, duration: m.duration };
  if (m.t.length < 10) {
    notes.push('영상이 너무 짧거나 읽지 못했어요 — 다른 영상으로 다시 해 보세요');
    prog(1); return result;
  }
  const found = m.y.filter(Number.isFinite).length / m.y.length;
  const filled = fillGaps(m.y);
  if (filled) {
    const { t: tu, y: yu } = resampleUniform(m.t, filled, 0.05);
    const ys = smooth(yu, 3);
    result.curve = { t: tu.map((x) => Math.round(x * 1000) / 1000), y: ys.map((x) => Math.round(x * 1000) / 1000) };
  }

  if (exercise === 'plank') {
    const pk = plankHold(m.t, m.e);
    result.holdSec = pk.holdSec;
    result.plank = { holdSec: pk.holdSec, steadiness: pk.steadiness, start: pk.start, end: pk.end };
    if (pk.holdSec > 0) {
      notes.push(`큰 움직임 없이 ${pk.holdSec.toFixed(1)}초 버텼어요`);
      notes.push('버틴 시간은 자세를 유지한 가장 긴 구간이에요');
      if (pk.steadiness < 0.5) notes.push('버티는 동안 몸이 조금 흔들렸어요');
    } else notes.push('버틴 구간을 찾지 못했어요 — 카메라를 바닥에 고정하고 옆에서 찍어 보세요');
  } else {
    const d = detectReps(m.t, m.y, { exercise, firstSide });
    result.reps = d.reps;
    if (d.reps.length) {
      notes.push(`${d.reps.length}회를 찾았어요`);
      notes.push('횟수가 다르면 구간 고르기로 범위를 줄여 보세요');
      if (exercise === 'lunge') notes.push(`${firstSide === 'R' ? '오른발' : '왼발'}부터 번갈아 표시했어요 — 다르면 첫 발을 바꿔 보세요`);
    } else {
      notes.push('반복 동작을 찾지 못했어요 — 몸 전체가 보이게 옆에서 다시 찍어 보세요');
    }
  }
  if (view === 'front') notes.push('옆에서 찍은 영상이 가장 정확해요');
  else if (!result.reps.length && exercise !== 'plank') notes.push('옆에서 찍은 영상이 가장 정확해요');
  if (found < 0.5) notes.push('몸이 배경과 잘 구분되지 않아요 — 밝고 단순한 배경에서 찍어 보세요');
  prog(1);
  return result;
}

// ───────── 실시간 반복 세기(순수 상태 기계) ─────────
// push(t, y) 마다 반복이 끝났으면 rep 객체, 아니면 null
function makeRepTracker({ exercise = 'squat', firstSide = 'L', minGap = 0.5 } = {}) {
  const T = [], Y = [];
  let mode = 0, minV = Infinity, minT = 0, maxV = -Infinity, maxT = 0;
  let top = null, bot = null, pending = false, zoneSince = null, count = 0;
  const finalize = (tEnd) => {
    pending = false; zoneSince = null;
    const i0 = T.findIndex((x) => x >= top.t - 0.3);
    const ts = T.slice(Math.max(0, i0)), yv = Y.slice(Math.max(0, i0));
    const keep = ts.map((x) => x <= tEnd + 1e-6);
    const tt = ts.filter((_, i) => keep[i]), yy = yv.filter((_, i) => keep[i]);
    if (tt.length < 4) return null;
    const { t: tu, y: yu } = resampleUniform(tt, yy, GRID_DT);
    const ys = smooth(smooth(yu, 9), 9);   // 약 0.18초 평활 두 번
    const near = (x) => { let b = 0; for (let i = 0; i < tu.length; i++) if (Math.abs(tu[i] - x) < Math.abs(tu[b] - x)) b = i; return b; };
    let i0u = near(top.t), ib = near(bot.t);
    for (let i = Math.max(0, ib - 10); i < Math.min(ys.length, ib + 10); i++) if (ys[i] > ys[ib]) ib = i;
    const i1 = ys.length - 1;
    if (!(i0u < ib && ib < i1)) return null;
    const r = tempoForRep(tu, ys, i0u, ib, i1, Math.max(1e-6, bot.v - top.v));
    const other = firstSide === 'R' ? 'L' : 'R';
    const side = exercise === 'lunge' ? (count % 2 === 0 ? (firstSide === 'R' ? 'R' : 'L') : other) : null;
    count++;
    return { start: r2(r.start), bottom: r2(r.bottom), end: r2(r.end), down: r2(r.down), hold: r2(r.hold), up: r2(r.up), side };
  };
  return {
    get count() { return count; },
    push(t, y) {
      if (!Number.isFinite(y)) return null;
      T.push(t); Y.push(y);
      while (T.length && T[0] < t - 20) { T.shift(); Y.shift(); }
      const n = Y.length, k = Math.min(3, n);
      let ys = 0; for (let i = n - k; i < n; i++) ys += Y[i]; ys /= k;
      const recent = [];
      for (let i = n - 1; i >= 0 && T[i] >= t - 12; i--) recent.push(Y[i]);
      const range = percentile(recent, 0.97) - percentile(recent, 0.03);
      const thr = Math.max(AMP_FRAC * range, 0.025);
      let out = null;
      if (mode === 0) {
        if (ys < minV) { minV = ys; minT = t; }
        if (ys > maxV) { maxV = ys; maxT = t; }
        if (ys - minV >= thr && minT < t) { top = { v: minV, t: minT }; mode = 1; maxV = ys; maxT = t; }
        else if (maxV - ys >= thr && maxT < t) { mode = -1; minV = ys; minT = t; top = null; }
      } else if (mode === 1) {
        if (ys > maxV) { maxV = ys; maxT = t; }
        else if (maxV - ys >= thr) {
          bot = { v: maxV, t: maxT }; mode = -1; minV = ys; minT = t;
          pending = !!top && bot.t - top.t >= minGap;
        }
      } else {
        if (ys < minV) { minV = ys; minT = t; }
        if (pending) {
          // 위 근처(깊이의 25% 안)에 돌아와 멈추면(또는 0.8초 지나면) 1회 확정
          const amp = Math.max(1e-6, bot.v - top.v);
          if (ys <= top.v + 0.25 * amp) {
            if (zoneSince == null) zoneSince = t;
            let back = n - 1; while (back > 0 && T[back] > t - 0.25) back--;
            const stillNow = Math.abs(ys - Y[back]) < 0.06 * amp;
            if ((stillNow && t - zoneSince >= 0.1) || t - zoneSince >= 0.8) out = finalize(t);
          }
        }
        if (ys - minV >= thr && t - minT >= 0) {
          if (pending) out = finalize(minT);          // 위에서 멈추지 않고 바로 다시 내려감
          top = { v: minV, t: minT }; mode = 1; maxV = ys; maxT = t;
        }
      }
      return out;
    },
  };
}

// 준비 판정(순수): box = {top,bottom,left,right} 비율, 없으면 null
function judgeReady(box, exercise) {
  if (!box) return { ok: false, msg: '화면 앞에서 몸 전체가 보이게 서 주세요' };
  const E = 0.03;
  const lying = exercise === 'pushup' || exercise === 'plank';
  if (box.top < E || box.bottom > 1 - E) return { ok: false, msg: '몸 전체가 화면에 들어오게 조금 뒤로 가 주세요' };
  if (lying && (box.left < E || box.right > 1 - E)) return { ok: false, msg: '머리부터 발끝까지 들어오게 조금 뒤로 가 주세요' };
  const hgt = box.bottom - box.top, wid = box.right - box.left;
  const big = lying ? Math.max(hgt, wid) >= 0.3 : hgt >= 0.3;
  if (!big) return { ok: false, msg: '조금 더 가까이 와 주세요' };
  return { ok: true, msg: '준비됐어요' };
}

// ───────── 공개: 카메라 실시간 감시 ─────────
export function createLiveWatcher(videoEl, { exercise = 'squat', firstSide = 'L', onReady, onRep } = {}) {
  const HZ = 12, W = 96;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let w = 0, h = 0, bg = null, learn = [], timer = null, stopped = false;
  let lastMsg = null, cand = null, candN = 0, wasReady = false;
  const tracker = makeRepTracker({ exercise, firstSide });
  const t0 = performance.now();
  const say = (ok, msg) => {
    if (msg === lastMsg) return;
    lastMsg = msg;
    if (onReady) try { onReady(ok, msg); } catch (e) {}
  };
  say(false, '배경을 익히는 중이에요 — 잠시만요');

  const reset = () => { bg = null; learn = []; };
  const tick = () => {
    if (stopped) return;
    const vw = videoEl.videoWidth, vh = videoEl.videoHeight;
    if (!vw || !vh || videoEl.readyState < 2) return;
    const nh = Math.max(16, Math.round(W * vh / vw));
    if (w !== W || h !== nh) { w = W; h = nh; canvas.width = w; canvas.height = h; reset(); }   // 화면 회전
    const P = w * h;
    let d;
    try { ctx.drawImage(videoEl, 0, 0, w, h); d = ctx.getImageData(0, 0, w, h).data; } catch (e) { return; }
    const g = new Uint8Array(P);
    for (let i = 0, j = 0; j < P; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    const t = (performance.now() - t0) / 1000;

    // 처음 약 1초: 배경 = 픽셀별 중앙값
    if (!bg) {
      learn.push(g);
      if (learn.length >= HZ) {
        bg = new Float32Array(P); const col = new Uint8Array(learn.length);
        for (let p = 0; p < P; p++) { for (let k = 0; k < learn.length; k++) col[k] = learn[k][p]; col.sort(); bg[p] = col[learn.length >> 1]; }
        learn = [];
      }
      return;
    }
    // 움직이는 픽셀 + 배경 천천히 갱신(움직이는 곳은 아주 천천히)
    const rows = new Int32Array(h), cols = new Int32Array(w);
    let m = 0, sy = 0;
    for (let yy = 0, p = 0; yy < h; yy++) for (let x = 0; x < w; x++, p++) {
      const diff = g[p] - bg[p];
      if (diff > DIFF_THR + 3 || diff < -DIFF_THR - 3) { m++; sy += yy; rows[yy]++; cols[x]++; bg[p] += diff * 0.005; }
      else bg[p] += diff * 0.05;
    }
    if (m > P * 0.6) {   // 화면 대부분이 바뀜 = 카메라가 움직였거나 밝기가 바뀜 → 배경 다시
      for (let p = 0; p < P; p++) bg[p] += (g[p] - bg[p]) * 0.3;
      wasReady = false; cand = null; candN = 0;
      say(false, '휴대폰을 움직이지 않게 세워 주세요');
      return;
    }
    const minMass = Math.max(8, Math.round(P * 0.003));
    let box = null, y = NaN;
    if (m >= minMass) {
      const edge = (arr, n, frac) => { let c = 0; for (let i = 0; i < n; i++) { c += arr[i]; if (c >= frac) return i; } return n - 1; };
      box = {
        top: edge(rows, h, m * 0.02) / h, bottom: (edge(rows, h, m * 0.98) + 1) / h,
        left: edge(cols, w, m * 0.02) / w, right: (edge(cols, w, m * 0.98) + 1) / w,
      };
      y = (sy / m + 0.5) / h;
    }
    // 준비 판정: 몸이 멈춰 배경에 섞이면(잡힌 게 거의 없으면) 이전 상태 유지
    if (box || !wasReady) {
      const j = judgeReady(box, exercise);
      if (cand && cand.msg === j.msg) candN++; else { cand = j; candN = 1; }
      if (candN >= 4 || lastMsg === null) { wasReady = j.ok; say(j.ok, j.msg); }
    }
    const rep = tracker.push(t, y);
    if (rep && onRep) try { onRep(rep, tracker.count); } catch (e) {}
  };
  timer = setInterval(tick, Math.round(1000 / HZ));
  return {
    stop() { stopped = true; if (timer) clearInterval(timer); timer = null; bg = null; learn = []; canvas.width = canvas.height = 0; },
  };
}

// ───────── 공개: 글자·요약 ─────────
export function formatRep(rep) {
  const f = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-');
  if (!rep) return '';
  return `내려가기 ${f(rep.down)}초 · 멈춤 ${f(rep.hold)}초 · 올라가기 ${f(rep.up)}초`;
}

function avgOf(reps) {
  const a = (k) => { const v = reps.map((r) => r[k]).filter(Number.isFinite); return v.length ? r2(v.reduce((s, x) => s + x, 0) / v.length) : null; };
  return { down: a('down'), hold: a('hold'), up: a('up') };
}
// left/right = 런지일 때 {count, avg}, 옆 구분이 없으면 null
export function summarize(reps) {
  const list = Array.isArray(reps) ? reps : [];
  const L = list.filter((r) => r && r.side === 'L'), R = list.filter((r) => r && r.side === 'R');
  return {
    count: list.length,
    avg: avgOf(list),
    left: L.length ? { count: L.length, avg: avgOf(L) } : null,
    right: R.length ? { count: R.length, avg: avgOf(R) } : null,
  };
}
