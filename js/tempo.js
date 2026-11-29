// 러스트 클리너 · 템포 코치 (맨몸운동 내려가기·멈춤·올라가기·위에서 멈춤)
// 형제 앱 러프 클리너 「짜장면 박자」 구조: AudioContext 시각으로 미리 예약 → 정확한 박자,
// 화면 글자·색이 같은 시계(now())에 맞춰 바뀜. 소리는 sound.js의 cue 이름 단위로만 부른다
// (나중에 목소리로 바꿔 끼울 때 cue 쪽만 고치면 됨).
import { cue, flash, vibrate, canVibrate, keepAwake, now, unlockAudio, isUnlocked } from './sound.js';

const KEY = 'rc.tempo.v1';
const PRESETS = {
  '3-1-1': [3, 1, 1, 0],
  '2-0-1': [2, 0, 1, 0],
  '4-2-1': [4, 2, 1, 0],
  '3-1-1-1': [3, 1, 1, 1],
};
const DEF = {
  preset: '3-1-1', custom: [3, 1, 1, 0], reps: 10, sets: 3, rest: 60,
  exercise: 'squat', flash: !canVibrate, vib: false,
};
const PH = {
  down: { word: '내려가기', color: 'var(--ph-down,#d0642a)', hex: '#d0642a', cue: 'down' },
  hold: { word: '멈춤', color: 'var(--ph-hold,#f2c14e)', hex: '#f2c14e', cue: 'hold' },
  up: { word: '올라가기', color: 'var(--ph-up,#4cc38a)', hex: '#4cc38a', cue: 'up' },
  top: { word: '위에서 멈춤', color: 'var(--ph-hold,#f2c14e)', hex: '#f2c14e', cue: 'hold' },
  count: { word: '', color: 'var(--panel2,#2a2a2a)', hex: '#ffffff' },
  rest: { word: '쉬는 시간', color: 'var(--rest,#4f8fe8)', hex: '#4f8fe8' },
};
const EPS = 1e-6;

// ─────────────────────────────────────────────────────────────
// 순수 함수: 박자 계획 만들기 (화면·소리 없이 시험 가능)
// 입력: tempo=[내려가기, 멈춤, 올라가기, 위에서 멈춤] 초, reps 회, sets 세트, rest 초, countIn 초
// 출력: { segs:[{kind,t0,t1,rep,set}], events:[{t,cue,kind,rep,set}], total }
//  - 시각 t는 시작 순간(0) 기준 초.
//  - 시작 전 countIn(기본 3)초: 3·2·1 → cue('count')
//  - 구간 시작: cue('down'|'hold'|'up') (위에서 멈춤도 'hold'), 0초 구간은 건너뜀
//  - 구간 안 1초마다 cue('tick') (구간 시작 순간 제외)
//  - 회차 끝 cue('count'), 세트 마지막 회차 끝은 cue('done')
//  - 세트 사이 쉬는 시간: 마지막 3초는 3·2·1 cue('count')
// ─────────────────────────────────────────────────────────────
export function buildPlan({ tempo, reps = 10, sets = 1, rest = 60, countIn = 3 }) {
  const names = ['down', 'hold', 'up', 'top'];
  const segs = [], events = [];
  let t = 0;
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const countdown = (start, len, rep, set) => {
    // len초 구간의 마지막 3초(또는 전부)에 1초 간격 count
    const n = Math.min(3, Math.floor(len + EPS));
    for (let k = n; k >= 1; k--) events.push({ t: r3(start + len - k), cue: 'count', kind: 'countdown', rep, set });
  };
  if (countIn > 0) {
    segs.push({ kind: 'count', t0: 0, t1: countIn, rep: 1, set: 1 });
    countdown(0, countIn, 1, 1);
    t = countIn;
  }
  for (let s = 1; s <= sets; s++) {
    for (let r = 1; r <= reps; r++) {
      names.forEach((kind, i) => {
        const d = Number(tempo[i]) || 0;
        if (d <= 0) return;
        segs.push({ kind, t0: r3(t), t1: r3(t + d), rep: r, set: s });
        events.push({ t: r3(t), cue: PH[kind].cue, kind, rep: r, set: s });
        for (let k = 1; k < d - EPS; k++) events.push({ t: r3(t + k), cue: 'tick', kind: 'tick', rep: r, set: s });
        t += d;
      });
      const last = r === reps;
      events.push({ t: r3(t), cue: last ? 'done' : 'count', kind: last ? 'setEnd' : 'repEnd', rep: r, set: s });
    }
    if (s < sets && rest > 0) {
      segs.push({ kind: 'rest', t0: r3(t), t1: r3(t + rest), rep: 1, set: s + 1 });
      for (let k = 1; k < rest - 3 - EPS; k++) {
        if (k % 10 === 0) events.push({ t: r3(t + k), cue: 'tick', kind: 'tick', rep: 1, set: s + 1 });
      }
      countdown(t, rest, 1, s + 1);
      t += rest;
    }
  }
  // 같은 시각이면 구간 시작보다 회차 끝 신호가 먼저 오도록 안정 정렬
  const order = { repEnd: 0, setEnd: 0, countdown: 1 };
  events.sort((a, b) => a.t - b.t || (order[a.kind] ?? 2) - (order[b.kind] ?? 2));
  return { segs, events, total: r3(t) };
}

export function tempoOf(st) {
  return st.preset === 'custom' ? st.custom.map((x) => clamp(Number(x) || 0, 0, 10)) : PRESETS[st.preset] || PRESETS['3-1-1'];
}
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function fmt(x) { return Number.isInteger(x) ? String(x) : x.toFixed(1); }

// ─────────────────────────────────────────────────────────────
const CSS = `
.tq-root{display:grid;gap:12px;color:var(--text,#f3eee8);font-family:var(--font,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif);font-size:16px;
  grid-template-columns:minmax(0,1fr);grid-template-areas:"stage" "opts" "go" "note"}
.tq-stage{grid-area:stage;border-radius:var(--r,14px);border:1px solid var(--line,#3a3a3a);background:var(--panel,#202020);padding:14px;display:grid;gap:10px;
  transition:background-color .12s;min-height:300px;align-content:space-between}
.tq-stage.on{color:#14110e}
.tq-top{display:flex;justify-content:space-between;gap:8px;font-weight:800;font-size:18px}
.tq-top span{background:rgba(0,0,0,.18);border-radius:10px;padding:6px 10px}
.tq-word{text-align:center;font-weight:900;letter-spacing:-1px;font-size:clamp(44px,13vw,88px);line-height:1.05;min-height:1.1em;word-break:keep-all}
.tq-sub{text-align:center;font-size:18px;font-weight:700;opacity:.85;min-height:24px}
.tq-sec{text-align:center;font-size:clamp(36px,10vw,64px);font-weight:900;font-variant-numeric:tabular-nums;min-height:1.1em}
.tq-bar{height:14px;border-radius:7px;background:rgba(0,0,0,.25);overflow:hidden}
.tq-bar i{display:block;height:100%;width:0;background:var(--text,#f3eee8)}
.tq-stage.on .tq-bar i{background:#14110e}
.tq-plan{display:flex;height:12px;gap:3px;border-radius:6px;overflow:hidden}
.tq-plan b{display:block;height:100%;opacity:.45}
.tq-plan b.cur{opacity:1}
.tq-opts{grid-area:opts;display:grid;gap:12px;background:var(--panel,#202020);border:1px solid var(--line,#3a3a3a);border-radius:var(--r,14px);padding:12px}
.tq-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.tq-label{font-size:15px;color:var(--dim,#a8a19a);min-width:64px}
.tq-chips{display:flex;gap:6px;flex-wrap:wrap}
.tq-chips button{min-height:44px;padding:8px 12px;border-radius:22px;border:1px solid var(--line,#3a3a3a);background:var(--panel2,#2a2a2a);color:var(--text,#f3eee8);font:inherit;font-size:16px;font-weight:700}
.tq-chips button[aria-pressed=true]{background:var(--accent,#d0642a);border-color:var(--accent,#d0642a);color:var(--accent-ink,#1a0e06)}
.tq-chips button:disabled{opacity:.5}
.tq-step{display:inline-flex;align-items:center;gap:4px;background:var(--panel2,#2a2a2a);border:1px solid var(--line,#3a3a3a);border-radius:12px;padding:2px}
.tq-step button{min-width:44px;min-height:44px;border:0;border-radius:10px;background:transparent;color:var(--text,#f3eee8);font:inherit;font-size:22px;font-weight:800}
.tq-step button:disabled{opacity:.35}
.tq-step b{min-width:64px;text-align:center;font-size:17px;font-variant-numeric:tabular-nums}
.tq-custom{display:grid;gap:8px;grid-template-columns:1fr;padding:8px;border-radius:10px;background:var(--panel2,#2a2a2a)}
.tq-custom .tq-row{justify-content:space-between}
.tq-custom .tq-step{background:var(--panel,#202020)}
.tq-chk{display:inline-flex;align-items:center;gap:10px;min-height:44px;font-size:16px}
.tq-chk input{width:24px;height:24px;accent-color:var(--accent,#d0642a)}
.tq-info{font-size:15px;line-height:1.5;color:var(--text,#f3eee8);background:var(--panel2,#2a2a2a);border-left:4px solid var(--rest,#4f8fe8);border-radius:8px;padding:8px 10px}
.tq-sum{font-size:15px;color:var(--dim,#a8a19a)}
.tq-gowrap{grid-area:go;position:sticky;bottom:calc(var(--tabbar-h,72px) + env(safe-area-inset-bottom,0px) + 8px);z-index:5}
.tq-go{width:100%;min-height:64px;border:0;border-radius:16px;font:inherit;font-size:22px;font-weight:900;background:var(--go,#4cc38a);color:#0c1f15;box-shadow:0 6px 18px rgba(0,0,0,.35)}
.tq-go.stop{background:var(--bad,#ef6f5e);color:#fff}
.tq-go:disabled{opacity:.45}
.tq-status{min-height:20px;font-size:15px;color:var(--last,#f0a030);text-align:center;margin-top:6px}
.tq-note{grid-area:note;font-size:13px;color:var(--dim,#a8a19a);text-align:center;padding:4px 0 8px}
@media (min-width:760px){
  .tq-root{grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);grid-template-areas:"stage opts" "go opts" "note note";align-items:start}
  .tq-stage{min-height:62vh}
  .tq-word{font-size:clamp(64px,9vw,112px)}
  .tq-gowrap{position:static}
}
`;
function injectCSS() {
  if (document.getElementById('tq-style')) return;
  const s = document.createElement('style'); s.id = 'tq-style'; s.textContent = CSS; document.head.appendChild(s);
}
function load() {
  try {
    const o = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    if (!Array.isArray(o.custom) || o.custom.length !== 4) o.custom = DEF.custom.slice();
    if (!canVibrate) o.vib = false;
    return o;
  } catch (e) { return { ...DEF, custom: DEF.custom.slice() }; }
}
function save(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

const EX = [['squat', '스쿼트'], ['pushup', '푸시업'], ['lunge', '런지'], ['plank', '플랭크']];
const CUSTOM_NAMES = ['내려가기', '멈춤', '올라가기', '위에서 멈춤'];

export function mountTempo(root, opts = {}) {
  injectCSS();
  const st = load();
  let playing = false, plan = null, t0 = 0, nextEv = 0, pumpTimer = null, raf = 0, timers = [], lastSegIdx = -1;

  const el = document.createElement('div'); el.className = 'tq-root';
  el.innerHTML = `
  <div class="tq-stage" aria-live="polite">
    <div class="tq-top"><span class="tq-rep">– / –회</span><span class="tq-set">– / –세트</span></div>
    <div>
      <div class="tq-word">준비</div>
      <div class="tq-sec"></div>
      <div class="tq-sub"></div>
    </div>
    <div style="display:grid;gap:8px"><div class="tq-plan"></div><div class="tq-bar"><i></i></div></div>
  </div>
  <div class="tq-opts">
    <div class="tq-row"><span class="tq-label">종목</span><div class="tq-chips" data-k="exercise">
      ${EX.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</div></div>
    <div class="tq-info tq-plankinfo" hidden>플랭크는 타이머 탭의 카운트다운을 쓰세요.</div>
    <div class="tq-info tq-lungeinfo" hidden>런지는 한 번 할 때마다 다리를 번갈아 바꿔도 좋아요.</div>
    <div class="tq-row"><span class="tq-label">박자</span><div class="tq-chips" data-k="preset">
      ${Object.keys(PRESETS).map((k) => `<button data-v="${k}">${k}</button>`).join('')}<button data-v="custom">직접</button></div></div>
    <div class="tq-custom" hidden>
      ${CUSTOM_NAMES.map((n, i) => `<div class="tq-row"><span>${n}</span>
        <span class="tq-step" data-c="${i}"><button data-d="-0.5" aria-label="${n} 줄이기">−</button><b></b><button data-d="0.5" aria-label="${n} 늘리기">+</button></span></div>`).join('')}
    </div>
    <div class="tq-sum"></div>
    <div class="tq-row"><span class="tq-label">횟수</span>
      <span class="tq-step" data-n="reps"><button data-d="-1" aria-label="횟수 줄이기">−</button><b></b><button data-d="1" aria-label="횟수 늘리기">+</button></span></div>
    <div class="tq-row"><span class="tq-label">세트</span>
      <span class="tq-step" data-n="sets"><button data-d="-1" aria-label="세트 줄이기">−</button><b></b><button data-d="1" aria-label="세트 늘리기">+</button></span></div>
    <div class="tq-row"><span class="tq-label">쉬는 시간</span>
      <span class="tq-step" data-n="rest"><button data-d="-10" aria-label="쉬는 시간 줄이기">−</button><b></b><button data-d="10" aria-label="쉬는 시간 늘리기">+</button></span></div>
    <label class="tq-chk"><input type="checkbox" class="tq-flashchk"> 화면 색 신호 (구간 바뀔 때 번쩍)</label>
    ${canVibrate ? '<label class="tq-chk"><input type="checkbox" class="tq-vibchk"> 진동도 함께</label>' : ''}
  </div>
  <div class="tq-gowrap"><button class="tq-go">시작</button><div class="tq-status"></div></div>
  <div class="tq-note">통증이 있으면 멈추고 전문가와 상담하세요</div>`;
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const LIM = { reps: [1, 50], sets: [1, 10], rest: [0, 300] };

  // ── 설정 화면
  function render() {
    el.querySelectorAll('.tq-chips').forEach((g) => {
      const k = g.dataset.k;
      g.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-pressed', String(st[k] === b.dataset.v));
        b.disabled = playing;
      });
    });
    const plank = st.exercise === 'plank';
    $('.tq-plankinfo').hidden = !plank;
    $('.tq-lungeinfo').hidden = st.exercise !== 'lunge';
    $('.tq-custom').hidden = st.preset !== 'custom';
    el.querySelectorAll('[data-c]').forEach((s) => {
      const i = Number(s.dataset.c), v = st.custom[i];
      s.querySelector('b').textContent = `${fmt(v)}초`;
      s.querySelector('[data-d="-0.5"]').disabled = playing || v <= 0;
      s.querySelector('[data-d="0.5"]').disabled = playing || v >= 10;
    });
    el.querySelectorAll('[data-n]').forEach((s) => {
      const k = s.dataset.n, v = st[k], [a, b] = LIM[k];
      s.querySelector('b').textContent = k === 'reps' ? `${v}회` : k === 'sets' ? `${v}세트` : `${v}초`;
      s.querySelectorAll('button')[0].disabled = playing || v <= a;
      s.querySelectorAll('button')[1].disabled = playing || v >= b;
    });
    const tp = tempoOf(st), one = tp.reduce((a, b) => a + b, 0);
    const parts = tp.map((x, i) => (x > 0 ? `${CUSTOM_NAMES[i]} ${fmt(x)}초` : '')).filter(Boolean).join(' · ');
    $('.tq-sum').textContent = one > 0
      ? `${parts} → 1회 ${fmt(one)}초 · 1세트 약 ${Math.round(one * st.reps)}초`
      : '시간을 하나 이상 정해 주세요';
    $('.tq-flashchk').checked = !!st.flash;
    const vc = $('.tq-vibchk'); if (vc) vc.checked = !!st.vib;
    const go = $('.tq-go');
    go.textContent = playing ? '멈추기' : '시작';
    go.classList.toggle('stop', playing);
    go.disabled = !playing && (plank || one <= 0);
    if (!playing) drawPlanStrip(tp, -1);
  }
  function drawPlanStrip(tp, curKind) {
    const ks = ['down', 'hold', 'up', 'top'];
    $('.tq-plan').innerHTML = tp.map((x, i) => (x > 0
      ? `<b class="${ks[i] === curKind ? 'cur' : ''}" style="flex:${x};background:${PH[ks[i]].color}"></b>` : '')).join('');
  }

  el.addEventListener('click', (e) => {
    if (playing && !e.target.closest('.tq-go')) return;
    const chip = e.target.closest('.tq-chips button');
    if (chip) { st[chip.parentElement.dataset.k] = chip.dataset.v; save(st); render(); return; }
    const sb = e.target.closest('.tq-step button');
    if (sb) {
      const box = sb.parentElement, d = Number(sb.dataset.d);
      if (box.dataset.c != null) {
        const i = Number(box.dataset.c);
        st.custom[i] = clamp(Math.round((st.custom[i] + d) * 2) / 2, 0, 10);
      } else {
        const k = box.dataset.n, [a, b] = LIM[k]; st[k] = clamp(st[k] + d, a, b);
      }
      save(st); render();
    }
  });
  $('.tq-flashchk').addEventListener('change', (e) => { st.flash = e.target.checked; save(st); });
  if ($('.tq-vibchk')) $('.tq-vibchk').addEventListener('change', (e) => { st.vib = e.target.checked; save(st); });
  $('.tq-go').addEventListener('click', () => (playing ? stop('멈췄어요') : start()));

  // ── 재생 (미리 예약)
  const AHEAD = 0.3; // 멈췄을 때 남는 소리를 줄이려고 짧게 예약
  function pump() {
    if (!playing) return;
    const n = now();
    while (nextEv < plan.events.length && t0 + plan.events[nextEv].t <= n + AHEAD) {
      const ev = plan.events[nextEv++];
      const at = t0 + ev.t - n;
      if (at > -0.05) cue(ev.cue, Math.max(0, at));
      if (st.vib && canVibrate && ev.kind in PH) {
        timers.push(setTimeout(() => vibrate(ev.kind === 'hold' || ev.kind === 'top' ? 40 : 80), Math.max(0, at * 1000)));
      }
    }
    if (n > t0 + plan.total + 0.4) finish();
  }

  async function start() {
    if (st.exercise === 'plank') return;
    const tp = tempoOf(st);
    if (tp.reduce((a, b) => a + b, 0) <= 0) return;
    if (!isUnlocked()) await unlockAudio();
    plan = buildPlan({ tempo: tp, reps: st.reps, sets: st.sets, rest: st.rest, countIn: 3 });
    t0 = now() + 0.15; nextEv = 0; lastSegIdx = -1;
    playing = true;
    $('.tq-status').textContent = isUnlocked() ? '' : '소리가 안 켜졌어요 · 화면을 보고 따라 하세요';
    keepAwake(true);
    render();
    pump(); pumpTimer = setInterval(pump, 40);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  }
  function stop(msg = '') {
    if (!playing) return;
    playing = false;
    clearInterval(pumpTimer); pumpTimer = null;
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout); timers = [];
    if (canVibrate) vibrate(0);
    keepAwake(false);
    paintIdle();
    $('.tq-status').textContent = msg;
    render();
  }
  function finish() {
    stop('');
    $('.tq-word').textContent = '수고했어요!';
    $('.tq-sub').textContent = `${st.sets}세트 · 세트당 ${st.reps}회 끝`;
  }

  // ── 화면 그리기 (같은 시계 now() 기준)
  function paintIdle() {
    const stg = $('.tq-stage');
    stg.classList.remove('on'); stg.style.background = '';
    $('.tq-word').textContent = '준비';
    $('.tq-sec').textContent = ''; $('.tq-sub').textContent = '';
    $('.tq-rep').textContent = `– / ${st.reps}회`; $('.tq-set').textContent = `– / ${st.sets}세트`;
    $('.tq-bar i').style.width = '0';
  }
  function frame() {
    if (!playing || !plan) return;
    const u = now() - t0;
    const segs = plan.segs;
    let i = lastSegIdx < 0 ? 0 : lastSegIdx;
    while (i < segs.length - 1 && u >= segs[i].t1) i++;
    const sg = segs[i];
    const stg = $('.tq-stage');
    if (u < 0) { raf = requestAnimationFrame(frame); return; }
    if (i !== lastSegIdx) {
      lastSegIdx = i;
      const ph = PH[sg.kind];
      stg.style.background = ph.color;
      stg.classList.toggle('on', sg.kind !== 'count' && sg.kind !== 'rest');
      $('.tq-word').textContent = sg.kind === 'count' ? '' : ph.word;
      $('.tq-sub').textContent = sg.kind === 'count' ? '곧 시작해요' : sg.kind === 'rest' ? `다음은 ${sg.set}세트` : '';
      if (st.flash && sg.kind !== 'count') flash(ph.hex, 200);
      drawPlanStrip(tempoOf(st), sg.kind);
    }
    const left = Math.max(0, sg.t1 - u);
    if (sg.kind === 'count') $('.tq-word').textContent = String(Math.max(1, Math.ceil(left)));
    $('.tq-sec').textContent = sg.kind === 'count' ? '' : sg.kind === 'rest' ? `${Math.ceil(left)}초` : `${left.toFixed(1)}`;
    const inSet = sg.kind !== 'rest';
    $('.tq-rep').textContent = inSet ? `${sg.rep} / ${st.reps}회` : `– / ${st.reps}회`;
    $('.tq-set').textContent = `${sg.set} / ${st.sets}세트`;
    if (inSet && sg.kind !== 'count') {
      const remain = st.reps - sg.rep;
      $('.tq-sub').textContent = remain > 0 ? `남은 ${remain}회` : '마지막 1회';
    }
    const len = sg.t1 - sg.t0;
    $('.tq-bar i').style.width = `${len > 0 ? Math.min(100, ((u - sg.t0) / len) * 100) : 100}%`;
    raf = requestAnimationFrame(frame);
  }

  function onVis() { if (document.hidden && playing) stop('화면을 벗어나서 멈췄어요 · 다시 시작을 누르세요'); }
  document.addEventListener('visibilitychange', onVis);
  paintIdle(); render();

  return {
    destroy() { stop(); document.removeEventListener('visibilitychange', onVis); el.remove(); },
  };
}
