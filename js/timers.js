// 러스트 클리너 — 운동 타이머 (js/timers.js)
// 방식: 20·10 인터벌, EMOM, AMRAP, 기록 재기, 내 맘대로 인터벌, 스테이션 순환,
//       사다리·피라미드, 매분 하나씩 더, 스톱워치, 카운트다운
// 소리·신호는 sound.js만 사용. 시간은 performance.now() 기준으로 계산(지연 누적 없음).
import { cue, flash, vibrate, canVibrate, keepAwake, unlockAudio, isUnlocked } from './sound.js';

const KEY = 'rc.timers.v1';

// ───────────────────────── 방식 정의 ─────────────────────────
export const ORDER = ['i2010', 'emom', 'amrap', 'fortime', 'custom', 'circuit', 'ladder', 'climb', 'stopwatch', 'countdown'];

export const MODES = {
  i2010: { title: '20·10 인터벌', desc: '타바타 방식 짧은 고강도 인터벌' },
  emom: { title: 'EMOM', desc: '정한 간격마다 시작 신호, 남는 시간은 쉬기' },
  amrap: { title: 'AMRAP', desc: '정한 시간 안에 최대한 많은 라운드' },
  fortime: { title: '기록 재기', desc: '정한 운동을 끝내는 데 걸린 시간' },
  custom: { title: '내 맘대로 인터벌', desc: '준비·운동·휴식·세트를 직접 정하기' },
  circuit: { title: '스테이션 순환', desc: '여러 동작을 차례로 돌아가며' },
  ladder: { title: '사다리·피라미드', desc: '21-15-9처럼 횟수를 바꿔 가며' },
  climb: { title: '매분 하나씩 더', desc: '1분째 1회, 2분째 2회… 못 할 때까지' },
  stopwatch: { title: '스톱워치', desc: '올라가는 시계와 랩 기록' },
  countdown: { title: '카운트다운', desc: '정한 시간에서 0까지' },
};

export const DEFAULTS = {
  i2010: { prep: 10, work: 20, rest: 10, rounds: 8 },
  emom: { prep: 10, every: 60, rounds: 10 },
  amrap: { prep: 10, total: 720 },
  fortime: { prep: 10, cap: 0 },
  custom: { prep: 10, work: 40, rest: 20, rounds: 6, sets: 1, setRest: 60, cool: 0, names: [] },
  circuit: { prep: 10, names: ['스쿼트', '푸시업', '런지', '플랭크'], work: 45, move: 15, laps: 2 },
  ladder: { prep: 10, kind: '21-15-9', custom: '5-10-15-10-5' },
  climb: { prep: 10, maxMin: 20 },
  stopwatch: {},
  countdown: { total: 300 },
};

export const LADDERS = [
  { id: '21-15-9', label: '21-15-9', seq: [21, 15, 9] },
  { id: 'up10', label: '1-2-3-…-10', seq: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  { id: 'down10', label: '10-9-…-1', seq: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] },
  { id: 'custom', label: '직접 입력', seq: null },
];

export const PRESETS = {
  warmup: {
    title: '준비운동', mode: 'custom',
    cfg: { prep: 10, work: 40, rest: 20, rounds: 6, sets: 1, setRest: 60, cool: 0,
      names: ['제자리 걷기', '팔 돌리기', '엉덩이 돌리기', '맨몸 스쿼트', '런지 자세 유지', '가벼운 플랭크'] },
  },
  cooldown: {
    title: '정리운동', mode: 'custom',
    cfg: { prep: 10, work: 40, rest: 10, rounds: 6, sets: 1, setRest: 60, cool: 0,
      names: ['천천히 걷기', '허벅지 앞 늘이기', '허벅지 뒤 늘이기', '엉덩이 늘이기', '가슴·어깨 펴기', '천천히 숨 고르기'] },
  },
  // 기준 운동(기록 탭)에서 바로 시작
  burpee1: { title: '1분 버피 테스트', mode: 'amrap', cfg: { prep: 10, total: 60 } },
  'sq-pu-21159': { title: '21-15-9 스쿼트·푸시업', mode: 'ladder', cfg: { prep: 10, kind: '21-15-9', custom: '5-10-15-10-5' } },
  lunge5: { title: '5분 최대 런지', mode: 'amrap', cfg: { prep: 10, total: 300 } },
  plankmax: { title: '플랭크 최대 버티기', mode: 'stopwatch', cfg: {} },
  ladder100: { title: '100회 맨몸 사다리', mode: 'ladder', cfg: { prep: 10, kind: 'custom', custom: '10-20-30-40' } },
};

// 숫자 고르기 칸 정의
const FD = {
  prep: { label: '준비', type: 'sec', min: 0, max: 60, step: 5 },
  work: { label: '운동', type: 'sec', min: 5, max: 600, step: 5 },
  rest: { label: '휴식', type: 'sec', min: 0, max: 600, step: 5 },
  rounds: { label: '라운드', type: 'num', min: 1, max: 50, step: 1, unit: '라운드' },
  every: { label: '간격', type: 'sec', min: 30, max: 300, step: 15 },
  total: { label: '총 시간', type: 'sec', min: 60, max: 3600, step: 'auto' },
  cap: { label: '제한 시간', type: 'sec', min: 0, max: 3600, step: 60, zero: '없음' },
  sets: { label: '세트', type: 'num', min: 1, max: 10, step: 1, unit: '세트' },
  setRest: { label: '세트 사이 휴식', type: 'sec', min: 0, max: 600, step: 15 },
  cool: { label: '마무리', type: 'sec', min: 0, max: 600, step: 15, zero: '없음' },
  move: { label: '이동 시간', type: 'sec', min: 0, max: 120, step: 5 },
  laps: { label: '바퀴 수', type: 'num', min: 1, max: 10, step: 1, unit: '바퀴' },
  maxMin: { label: '최대', type: 'num', min: 5, max: 60, step: 1, unit: '분' },
};
const FIELDS = {
  i2010: ['prep', 'work', 'rest', 'rounds'],
  emom: ['prep', 'every', 'rounds'],
  amrap: ['prep', 'total'],
  fortime: ['prep', 'cap'],
  custom: ['prep', 'work', 'rest', 'rounds', 'sets', 'setRest', 'cool'],
  circuit: ['prep', ['work', { label: '스테이션당 운동' }], 'move', 'laps'],
  ladder: ['prep'],
  climb: ['prep', 'maxMin'],
  stopwatch: [],
  countdown: [['total', { label: '시간', min: 5, max: 5999 }]],
};
function fieldsOf(mode) {
  return FIELDS[mode].map((f) => (Array.isArray(f) ? { k: f[0], ...FD[f[0]], ...f[1] } : { k: f, ...FD[f] }));
}

// ───────────────────────── 순수 함수(시험 가능) ─────────────────────────
export const WORKISH = (k) => k === 'work' || k === 'station' || k === 'step' || k === 'open';
export const RESTISH = (k) => k === 'rest' || k === 'move' || k === 'setrest' || k === 'cool';

export function parseSeq(str) {
  return String(str || '').split(/[^0-9]+/).map(Number).filter((n) => n > 0 && n < 1000).slice(0, 40);
}
export function ladderSeq(c) {
  const p = LADDERS.find((l) => l.id === c.kind);
  const seq = p && p.seq ? p.seq : parseSeq(c.custom);
  return seq.length ? seq : [21, 15, 9];
}
function cleanNames(a) { return (Array.isArray(a) ? a : []).map((s) => String(s || '').trim()).filter(Boolean); }

/** 구간 목록 만들기 → [{kind, dur(초, null=끝없음), round, rounds, label, name?, up?, ...}] */
export function buildPlan(mode, cfg) {
  const c = { ...DEFAULTS[mode], ...(cfg || {}) };
  const P = [];
  const n = (v, d = 0) => Math.max(0, Math.round(+v || d));
  const prep = mode === 'stopwatch' ? 0 : n(c.prep);
  if (prep > 0) P.push({ kind: 'prep', dur: prep, round: 0, rounds: 0, label: '준비' });
  switch (mode) {
    case 'i2010': {
      const R = Math.max(1, n(c.rounds, 8)), w = Math.max(1, n(c.work, 20)), r = n(c.rest);
      for (let i = 1; i <= R; i++) {
        P.push({ kind: 'work', dur: w, round: i, rounds: R, label: '운동' });
        if (r > 0) P.push({ kind: 'rest', dur: r, round: i, rounds: R, label: '휴식' });
      }
      break;
    }
    case 'emom': {
      const R = Math.max(1, n(c.rounds, 10)), e = Math.max(1, n(c.every, 60));
      for (let i = 1; i <= R; i++) P.push({ kind: 'work', dur: e, round: i, rounds: R, label: '운동' });
      break;
    }
    case 'amrap':
      P.push({ kind: 'work', dur: Math.max(1, n(c.total, 720)), round: 1, rounds: 1, label: '운동' });
      break;
    case 'fortime':
      P.push({ kind: 'work', dur: n(c.cap) > 0 ? n(c.cap) : null, up: true, round: 1, rounds: 1, label: '운동' });
      break;
    case 'custom': {
      const R = Math.max(1, n(c.rounds, 6)), S = Math.max(1, n(c.sets, 1));
      const w = Math.max(1, n(c.work, 40)), r = n(c.rest), sr = n(c.setRest), cool = n(c.cool);
      const names = cleanNames(c.names);
      for (let s = 1; s <= S; s++) {
        for (let i = 1; i <= R; i++) {
          const seg = { kind: 'work', dur: w, round: i, rounds: R, set: s, sets: S, label: '운동' };
          if (names.length) seg.name = names[(i - 1) % names.length];
          P.push(seg);
          if (i < R) { if (r > 0) P.push({ kind: 'rest', dur: r, round: i, rounds: R, set: s, sets: S, label: '휴식' }); }
          else if (s < S && sr > 0) P.push({ kind: 'setrest', dur: sr, round: i, rounds: R, set: s, sets: S, label: '세트 사이 휴식' });
        }
      }
      if (cool > 0) P.push({ kind: 'cool', dur: cool, round: R, rounds: R, set: S, sets: S, label: '마무리' });
      break;
    }
    case 'circuit': {
      const names = cleanNames(c.names);
      const st = names.length ? names : ['스테이션 1'];
      const L = Math.max(1, n(c.laps, 2)), w = Math.max(1, n(c.work, 45)), mv = n(c.move);
      for (let l = 1; l <= L; l++) {
        st.forEach((name, i) => {
          P.push({ kind: 'station', dur: w, round: i + 1, rounds: st.length, lap: l, laps: L, label: '운동', name });
          const last = l === L && i === st.length - 1;
          if (!last && mv > 0) P.push({ kind: 'move', dur: mv, round: i + 1, rounds: st.length, lap: l, laps: L, label: '이동' });
        });
      }
      break;
    }
    case 'ladder': {
      const seq = ladderSeq(c);
      seq.forEach((reps, i) => P.push({ kind: 'step', dur: null, up: true, round: i + 1, rounds: seq.length, reps, label: '이번 단계', name: `${reps}회` }));
      break;
    }
    case 'climb': {
      const M = Math.max(1, n(c.maxMin, 20));
      for (let m = 1; m <= M; m++) P.push({ kind: 'work', dur: 60, round: m, rounds: M, reps: m, label: `${m}분째`, name: `${m}회` });
      break;
    }
    case 'stopwatch':
      P.push({ kind: 'open', dur: null, up: true, round: 1, rounds: 1, label: '스톱워치' });
      break;
    case 'countdown':
      P.push({ kind: 'work', dur: Math.max(1, n(c.total, 300)), round: 1, rounds: 1, label: '남은 시간' });
      break;
    default:
      throw new Error('알 수 없는 방식: ' + mode);
  }
  // 다음에 할 운동 이름 붙이기
  for (let i = 0; i < P.length; i++) {
    let j = i + 1;
    while (j < P.length && !WORKISH(P[j].kind)) j++;
    const nx = P[j];
    P[i].next = !nx ? (i < P.length - 1 ? '마무리' : '') : nx.name || (nx.rounds > 1 ? `라운드 ${nx.round}` : nx.label);
  }
  return P;
}

/** 준비를 뺀 전체 시간(초). 끝이 정해지지 않은 구간이 있으면 null */
export function planTotal(P) {
  let t = 0;
  for (const s of P) { if (s.kind === 'prep') continue; if (s.dur == null) return null; t += s.dur; }
  return t;
}

export function fmt(sec) {
  sec = Math.max(0, Math.floor(sec + 1e-6));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
export function fmtKo(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return m ? `${h}시간 ${m}분` : `${h}시간`;
  if (m) return s ? `${m}분 ${s}초` : `${m}분`;
  return `${s}초`;
}

export function titleOf(mode, cfg, presetTitle) {
  const c = { ...DEFAULTS[mode], ...(cfg || {}) };
  if (presetTitle) return presetTitle;
  switch (mode) {
    case 'i2010': return `${c.work}·${c.rest} 인터벌 × ${c.rounds}`;
    case 'emom': return `EMOM ${fmtKo(c.every)} × ${c.rounds}`;
    case 'amrap': return `AMRAP ${fmtKo(c.total)}`;
    case 'fortime': return c.cap > 0 ? `기록 재기 (제한 ${fmtKo(c.cap)})` : '기록 재기';
    case 'circuit': return `스테이션 순환 ${cleanNames(c.names).length || 1}곳 × ${c.laps}바퀴`;
    case 'ladder': { const s = ladderSeq(c); return `사다리 ${s.length > 6 ? s.slice(0, 3).join('-') + '-…-' + s[s.length - 1] : s.join('-')}`; }
    case 'countdown': return `카운트다운 ${fmtKo(c.total)}`;
    default: return MODES[mode].title;
  }
}

/** 카드에 보일 짧은 설정 요약 */
export function cardSummary(mode, cfg) {
  const c = { ...DEFAULTS[mode], ...(cfg || {}) };
  const tot = planTotal(buildPlan(mode, c));
  const t = tot ? ` · 총 ${fmt(tot)}` : '';
  switch (mode) {
    case 'i2010': return `${c.work}초 / ${c.rest}초 × ${c.rounds}${t}`;
    case 'emom': return `${fmtKo(c.every)}마다 × ${c.rounds}`;
    case 'amrap': return fmtKo(c.total);
    case 'fortime': return c.cap > 0 ? `제한 ${fmtKo(c.cap)}` : '제한 없음';
    case 'custom': return `${c.work}초 / ${c.rest}초 × ${c.rounds}${c.sets > 1 ? ` × ${c.sets}세트` : ''}${t}`;
    case 'circuit': return `${cleanNames(c.names).length}곳 × ${c.laps}바퀴${t}`;
    case 'ladder': return titleOf('ladder', c).replace('사다리 ', '');
    case 'climb': return `최대 ${c.maxMin}분`;
    case 'stopwatch': return '랩 기록';
    case 'countdown': return fmt(c.total);
    default: return '';
  }
}

/**
 * 결과 요약 만들기
 * d = {completed, workSec, rounds(탭), reps, roundAt(지금 라운드), lapAt, stepAt, laps:[], auto, capped}
 * → {text, title, scoreType, score}
 */
export function summarize(mode, cfg, d, presetTitle) {
  const c = { ...DEFAULTS[mode], ...(cfg || {}) };
  const title = titleOf(mode, c, presetTitle);
  const T = fmtKo(d.workSec);
  let text = '', scoreType = 'time', score = { sec: Math.round(d.workSec) };
  switch (mode) {
    case 'amrap':
      scoreType = 'rounds'; score = { rounds: d.rounds, reps: d.reps };
      text = `${T} 동안 ${d.rounds}라운드${d.reps ? ` + ${d.reps}회` : ''}`;
      break;
    case 'fortime':
      if (d.capped) {
        scoreType = 'rounds'; score = { rounds: d.rounds, reps: d.reps, sec: Math.round(d.workSec) };
        text = `제한 시간 ${fmtKo(c.cap)} 동안 ${d.rounds}라운드${d.reps ? ` + ${d.reps}회` : ''}`;
      } else {
        text = `기록 ${fmt(d.workSec)}${d.rounds ? ` (${d.rounds}라운드)` : ''}`;
        if (d.rounds) score.rounds = d.rounds;
      }
      break;
    case 'ladder': {
      const seq = ladderSeq(c);
      if (d.completed) text = `${seq.join('-')} 기록 ${fmt(d.workSec)}`;
      else { const k = Math.max(0, (d.stepAt || 1) - 1); text = `${seq.length}단계 중 ${k}단계까지 ${fmt(d.workSec)}`; score.rounds = k; }
      break;
    }
    case 'climb': {
      const M = c.maxMin;
      const ok = d.completed ? M : Math.max(0, (d.roundAt || 1) - 1);
      scoreType = 'rounds'; score = { rounds: ok, reps: (ok * (ok + 1)) / 2 };
      text = ok ? `${ok}분째까지 성공 (모두 ${score.reps}회)` : '1분째부터 다시 도전해요';
      break;
    }
    case 'stopwatch':
      text = `${fmt(d.workSec)}${d.laps && d.laps.length ? ` · 랩 ${d.laps.length}개` : ''}`;
      break;
    case 'countdown':
      text = d.completed ? `${T} 카운트다운 끝` : `${T} 하고 멈췄어요`;
      break;
    case 'circuit': {
      const n = cleanNames(c.names).length || 1;
      scoreType = 'rounds';
      if (d.completed) { score = { rounds: c.laps }; text = `${T} 동안 ${n}곳 × ${c.laps}바퀴`; }
      else {
        const done = Math.max(0, ((d.lapAt || 1) - 1) * n + (d.roundAt || 1) - 1);
        score = { rounds: Math.floor(done / n), reps: done % n };
        text = `${T} 동안 스테이션 ${done}곳`;
      }
      break;
    }
    default: { // i2010, emom, custom
      const R = mode === 'custom' ? c.rounds * c.sets : c.rounds;
      let done = R;
      if (!d.completed) done = mode === 'custom' ? ((d.setAt || 1) - 1) * c.rounds + Math.max(0, (d.roundAt || 1) - 1) : Math.max(0, (d.roundAt || 1) - 1);
      scoreType = 'rounds'; score = { rounds: done };
      text = d.completed ? `${T} 동안 ${R}라운드` : `${T} 동안 ${done}라운드 (중간에 끝냄)`;
    }
  }
  if (d.auto) text += ` · 자동으로 센 횟수 ${d.auto}회`;
  return { text: `수고했어요! ${text}`, title, scoreType, score };
}

// ───────────────────────── 화면 ─────────────────────────
const CSS = `
.tm-wrap{font-family:var(--font);color:var(--text);max-width:1100px;margin:0 auto;padding:12px;display:grid;grid-template-columns:minmax(0,1fr);box-sizing:border-box;gap:12px;font-size:16px}
.tm-h{font-size:22px;font-weight:800;margin:2px 0 0}
.tm-sub{color:var(--dim);font-size:16px;margin:0}
.tm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media (min-width:640px){.tm-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.tm-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:14px 12px;text-align:left;color:var(--text);font:inherit;min-height:120px;display:flex;flex-direction:column;gap:6px;cursor:pointer;-webkit-tap-highlight-color:transparent}
.tm-card:active{background:var(--panel2)}
.tm-card b{font-size:19px;font-weight:800}
.tm-card span{font-size:16px;color:var(--dim);line-height:1.35;flex:1}
.tm-card i{font-style:normal;font-size:16px;color:var(--accent);font-weight:700;font-variant-numeric:tabular-nums}
.tm-set{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:14px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.tm-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px}
.tm-lab{font-size:17px}
.tm-pick{display:flex;align-items:center;gap:6px;flex:none}
.tm-pm{width:44px;height:44px;border-radius:12px;border:1px solid var(--line);background:var(--panel2);color:var(--text);font:inherit;font-size:24px;line-height:1;padding:0;touch-action:manipulation}
.tm-val{min-width:92px;height:44px;padding:0 6px;display:grid;place-items:center;background:var(--bg);border:1px solid var(--line);border-radius:10px;font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;touch-action:none;cursor:ns-resize;user-select:none;-webkit-user-select:none}
.tm-btn{min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--line);background:var(--panel2);color:var(--text);font:inherit;font-size:16px;font-weight:600}
.tm-btn.pri{background:var(--accent);color:var(--accent-ink);border-color:transparent;font-weight:800}
.tm-btn[aria-pressed=true]{background:var(--accent);color:var(--accent-ink);border-color:transparent}
.tm-start{width:100%;min-height:58px;font-size:21px}
.tm-back{justify-self:start}
.tm-chips{display:flex;flex-wrap:wrap;gap:8px}
.tm-inp{width:100%;box-sizing:border-box;min-height:44px;font:inherit;font-size:16px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--text);min-width:0;flex:1}
.tm-names{display:grid;gap:6px}
.tm-nrow{display:flex;gap:6px;align-items:center}
.tm-nrow .tm-pm{font-size:18px}
.tm-nidx{width:24px;color:var(--dim);text-align:right;font-variant-numeric:tabular-nums}
.tm-tot{color:var(--dim);font-size:16px;text-align:center}
.tm-note{font-size:13px;color:var(--dim);text-align:center;line-height:1.4;margin:4px 0 0}
.tm-lock{overflow:hidden!important}
.tm-run{position:fixed;inset:0;z-index:900;display:flex;flex-direction:column;gap:6px;background:#4a4a4a;color:#fff;font-family:var(--font);font-size:16px;
  padding:calc(env(safe-area-inset-top,0px) + 10px) calc(env(safe-area-inset-right,0px) + 12px) calc(env(safe-area-inset-bottom,0px) + 8px) calc(env(safe-area-inset-left,0px) + 12px);
  user-select:none;-webkit-user-select:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background-color .25s,color .25s;overflow:hidden}
.tm-run.ph-work{background:var(--go);color:#06150d}
.tm-run.ph-rest{background:var(--rest);color:#04101f}
.tm-run.ph-last{background:var(--last);color:#1a0e06}
.tm-run.ph-prep{background:#4a4a4a;color:#fff}
.tm-run.ph-done{background:var(--bg);color:var(--text)}
.tm-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
.tm-info{min-width:0;display:grid;gap:2px}
.tm-ttl{font-size:16px;font-weight:700;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tm-round{font-size:clamp(20px,5.6vw,34px);font-weight:800;font-variant-numeric:tabular-nums}
.tm-totl{font-size:16px;opacity:.85;font-variant-numeric:tabular-nums}
.tm-tr{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;flex:none;max-width:62%}
.tm-rb{min-height:44px;padding:0 14px;border-radius:12px;border:0;background:rgba(0,0,0,.62);color:#fff;font:inherit;font-size:16px;font-weight:700}
.tm-rb:disabled{opacity:.4}
.tm-rb.on{background:#fff;color:#111}
.tm-main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px;min-height:0}
.tm-a,.tm-b{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;max-width:100%}
.tm-phase{font-size:clamp(28px,8vw,56px);font-weight:900;line-height:1.1}
.tm-time{font-size:clamp(72px,28vw,220px);font-weight:900;font-variant-numeric:tabular-nums;line-height:1;letter-spacing:-.02em;white-space:nowrap}
.tm-time.long{font-size:clamp(56px,19vw,170px)}
.tm-name{font-size:clamp(26px,7.5vw,52px);font-weight:800;line-height:1.15;word-break:keep-all}
.tm-next{font-size:18px;font-weight:600;opacity:.85}
.tm-count{font-size:clamp(20px,5.6vw,32px);font-weight:800;font-variant-numeric:tabular-nums}
.tm-hint{font-size:15px;opacity:.75}
.tm-extra{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:4px}
.tm-extra .tm-rb{min-height:52px;font-size:18px;padding:0 20px}
.tm-bot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.tm-bot .tm-rb{min-height:58px;font-size:18px}
.tm-run .tm-note{color:inherit;opacity:.8}
.tm-run.paused .tm-time{opacity:.45}
.tm-cam{position:absolute;right:12px;top:calc(env(safe-area-inset-top,0px) + 120px);width:min(32vw,170px);border-radius:12px;overflow:hidden;background:#000;color:#fff;z-index:3;box-shadow:0 4px 18px rgba(0,0,0,.35)}
.tm-cam video{display:block;width:100%;aspect-ratio:3/4;object-fit:cover;background:#111}
.tm-cam.mirror video{transform:scaleX(-1)}
.tm-camtx{font-size:14px;padding:4px 6px;line-height:1.3}
.tm-camn{font-size:22px;font-weight:900;padding:0 6px 6px;font-variant-numeric:tabular-nums}
.tm-sheet{position:absolute;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);z-index:5;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:var(--r);padding:14px;display:grid;gap:10px;max-width:520px;margin:0 auto;box-shadow:0 8px 30px rgba(0,0,0,.5)}
.tm-sheet[hidden],.tm-cam[hidden]{display:none!important}
.tm-sheet h3{margin:0;font-size:19px}
.tm-res{flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:14px;max-width:560px;width:100%;margin:0 auto}
.tm-res h2{margin:0;font-size:26px;line-height:1.35;word-break:keep-all}
.tm-res .tm-ttl{white-space:normal}
.tm-resb{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%}
.tm-resb .tm-btn{min-height:52px}
.tm-laps{max-height:28vh;overflow:auto;width:100%;font-variant-numeric:tabular-nums;color:var(--dim);display:grid;gap:2px}
.tm-toast{min-height:22px;color:var(--accent);font-weight:700}
.tm-run.cls .tm-main{flex-direction:row;align-items:center;justify-content:space-around;gap:3vw}
.tm-run.cls .tm-a{flex:1.35}
.tm-run.cls .tm-b{flex:1;align-items:flex-start;text-align:left}
.tm-run.cls .tm-time{font-size:clamp(96px,21vw,400px)}
.tm-run.cls .tm-time.long{font-size:clamp(72px,14vw,300px)}
.tm-run.cls .tm-name{font-size:clamp(34px,6.5vw,110px)}
.tm-run.cls .tm-next{font-size:clamp(20px,3vw,44px)}
.tm-run.cls .tm-phase{font-size:clamp(30px,5vw,80px)}
@media (max-height:640px){.tm-time{font-size:clamp(64px,22vw,180px)}.tm-run .tm-note{display:none}}
`;

function injectCSS() {
  if (document.getElementById('tm-style')) return;
  const s = document.createElement('style'); s.id = 'tm-style'; s.textContent = CSS; document.head.appendChild(s);
}
function loadStore() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return { cfg: o.cfg || {} }; } catch (e) { return { cfg: {} }; }
}
function saveStore(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
function cfgFor(st, mode) {
  const d = DEFAULTS[mode], s = st.cfg[mode] || {};
  const c = { ...d, ...s };
  if (d.names) c.names = Array.isArray(s.names) ? s.names.slice() : d.names.slice();
  return c;
}
function readPreset() {
  try {
    const q = (location.hash || '').split('?')[1] || '';
    const p = new URLSearchParams(q).get('preset');
    return p && PRESETS[p] ? JSON.parse(JSON.stringify(PRESETS[p])) : null;
  } catch (e) { return null; }
}
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function cssVar(name, def) {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || def; } catch (e) { return def; }
}
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function fmtField(f, v) {
  if (f.zero && v === 0) return f.zero;
  if (f.type === 'sec') return fmt(v);
  return `${v}${f.unit ? ' ' + f.unit : ''}`;
}
function stepVal(f, v, dir) {
  let st = f.step;
  if (st === 'auto') { const b = dir > 0 ? v : v - 1; st = b < 60 ? 5 : b < 600 ? 15 : 60; }
  const nv = dir > 0 ? Math.floor(v / st) * st + st : Math.ceil(v / st) * st - st;
  return clamp(nv, f.min, f.max);
}

/** 숫자 고르기: +/- 버튼(길게 누르면 반복), 값 위아래로 밀기, 휠, 화살표 키 */
function picker(f, val, onChange) {
  const box = el('div', 'tm-pick');
  box.innerHTML = `<button type="button" class="tm-pm" aria-label="${esc(f.label)} 줄이기">−</button>`
    + `<div class="tm-val" role="spinbutton" tabindex="0" aria-label="${esc(f.label)}"></div>`
    + `<button type="button" class="tm-pm" aria-label="${esc(f.label)} 늘리기">+</button>`;
  const out = box.children[1];
  let v = clamp(Math.round(+val || 0), f.min, f.max);
  const show = () => { out.textContent = fmtField(f, v); out.setAttribute('aria-valuenow', String(v)); out.setAttribute('aria-valuetext', fmtField(f, v)); };
  const set = (nv) => { nv = clamp(nv, f.min, f.max); if (nv !== v) { v = nv; show(); onChange(v); } };
  show();
  [[0, -1], [2, 1]].forEach(([i, dir]) => {
    const b = box.children[i]; let t = null, held = false;
    const stop = () => { clearTimeout(t); t = null; };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); held = true; set(stepVal(f, v, dir));
      let d = 420; const rep = () => { set(stepVal(f, v, dir)); d = Math.max(55, d * 0.78); t = setTimeout(rep, d); };
      stop(); t = setTimeout(rep, d);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => b.addEventListener(n, stop));
    b.addEventListener('click', (e) => { if (!held && e.detail === 0) set(stepVal(f, v, dir)); held = false; });
  });
  let y0 = null, v0 = 0;
  out.addEventListener('pointerdown', (e) => { y0 = e.clientY; v0 = v; try { out.setPointerCapture(e.pointerId); } catch (_) {} });
  out.addEventListener('pointermove', (e) => {
    if (y0 == null) return;
    const n = Math.trunc((y0 - e.clientY) / 16); let nv = v0;
    for (let k = 0; k < Math.abs(n); k++) nv = stepVal(f, nv, Math.sign(n));
    set(nv);
  });
  ['pointerup', 'pointercancel'].forEach((n) => out.addEventListener(n, () => { y0 = null; }));
  out.addEventListener('wheel', (e) => { e.preventDefault(); set(stepVal(f, v, e.deltaY < 0 ? 1 : -1)); }, { passive: false });
  out.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); set(stepVal(f, v, 1)); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); set(stepVal(f, v, -1)); }
  });
  return box;
}

/** 이름 목록 편집(추가·삭제·순서) */
function nameEditor(names, onChange, placeholder) {
  const box = el('div', 'tm-names');
  const draw = () => {
    box.innerHTML = '';
    names.forEach((n, i) => {
      const r = el('div', 'tm-nrow');
      r.innerHTML = `<span class="tm-nidx">${i + 1}</span><input class="tm-inp" maxlength="30" aria-label="${i + 1}번 이름">`
        + `<button type="button" class="tm-pm" aria-label="위로">↑</button><button type="button" class="tm-pm" aria-label="아래로">↓</button><button type="button" class="tm-pm" aria-label="삭제">✕</button>`;
      const inp = r.querySelector('input'); inp.value = n;
      inp.addEventListener('input', () => { names[i] = inp.value; onChange(names); });
      const [up, dn, del] = r.querySelectorAll('button');
      up.disabled = i === 0; dn.disabled = i === names.length - 1;
      up.onclick = () => { [names[i - 1], names[i]] = [names[i], names[i - 1]]; onChange(names); draw(); };
      dn.onclick = () => { [names[i + 1], names[i]] = [names[i], names[i + 1]]; onChange(names); draw(); };
      del.onclick = () => { names.splice(i, 1); onChange(names); draw(); };
      box.appendChild(r);
    });
    const add = el('div', 'tm-nrow');
    add.innerHTML = `<input class="tm-inp" maxlength="30" placeholder="${esc(placeholder)}" aria-label="새 이름"><button type="button" class="tm-btn">추가</button>`;
    const inp = add.querySelector('input');
    const go = () => { const v = inp.value.trim(); if (!v || names.length >= 30) return; names.push(v); onChange(names); draw(); box.querySelector('.tm-nrow:last-child input').focus(); };
    add.querySelector('button').onclick = go;
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    box.appendChild(add);
  };
  draw();
  return box;
}

const NOTE = '무리하지 말고, 통증이 있으면 멈추고 전문가와 상담하세요';

export function mountTimers(root, opts = {}) {
  injectCSS();
  const store = loadStore();
  let run = null;

  function showGrid() {
    root.innerHTML = '';
    const w = el('div', 'tm-wrap');
    w.innerHTML = `<h2 class="tm-h">운동 타이머</h2><p class="tm-sub">방식을 고르면 시간을 정할 수 있어요.</p>`;
    const g = el('div', 'tm-grid');
    ORDER.forEach((m) => {
      const b = el('button', 'tm-card');
      b.type = 'button';
      b.innerHTML = `<b>${esc(MODES[m].title)}</b><span>${esc(MODES[m].desc)}</span><i>${esc(cardSummary(m, cfgFor(store, m)))}</i>`;
      b.onclick = () => showSet(m, cfgFor(store, m), null);
      g.appendChild(b);
    });
    w.appendChild(g);
    w.appendChild(el('p', 'tm-note', NOTE));
    root.appendChild(w);
  }

  // presetTitle 이 있으면 미리 정한 값(저장하지 않음)
  function showSet(mode, cfg, presetTitle) {
    root.innerHTML = '';
    const persist = () => { if (!presetTitle) { store.cfg[mode] = cfg; saveStore(store); } updTot(); };
    const w = el('div', 'tm-wrap');
    const back = el('button', 'tm-btn tm-back', '← 방식 고르기'); back.type = 'button'; back.onclick = showGrid;
    w.appendChild(back);
    w.appendChild(el('h2', 'tm-h', esc(presetTitle || MODES[mode].title)));
    w.appendChild(el('p', 'tm-sub', esc(presetTitle ? `${MODES[mode].title} · ${MODES[mode].desc}` : MODES[mode].desc)));
    const set = el('div', 'tm-set');

    if (mode === 'circuit') {
      set.appendChild(el('div', 'tm-lab', '스테이션 (순서대로)'));
      set.appendChild(nameEditor(cfg.names, (n) => { cfg.names = n; persist(); }, '예: 버피'));
    }
    if (mode === 'ladder') {
      set.appendChild(el('div', 'tm-lab', '횟수 순서'));
      const chips = el('div', 'tm-chips');
      const inpRow = el('div', 'tm-nrow');
      inpRow.innerHTML = `<input class="tm-inp" inputmode="numeric" placeholder="예: 5-10-15-10-5" aria-label="직접 입력">`;
      const inp = inpRow.firstChild; inp.value = cfg.custom || '';
      inp.addEventListener('input', () => { cfg.custom = inp.value; persist(); });
      const drawChips = () => {
        chips.innerHTML = '';
        LADDERS.forEach((l) => {
          const b = el('button', 'tm-btn', esc(l.label)); b.type = 'button';
          b.setAttribute('aria-pressed', String(cfg.kind === l.id));
          b.onclick = () => { cfg.kind = l.id; persist(); drawChips(); };
          chips.appendChild(b);
        });
        inpRow.style.display = cfg.kind === 'custom' ? '' : 'none';
      };
      drawChips();
      set.appendChild(chips); set.appendChild(inpRow);
    }
    fieldsOf(mode).forEach((f) => {
      const r = el('div', 'tm-row');
      r.appendChild(el('span', 'tm-lab', esc(f.label)));
      r.appendChild(picker(f, cfg[f.k], (v) => { cfg[f.k] = v; persist(); }));
      set.appendChild(r);
    });
    if (mode === 'custom') {
      set.appendChild(el('div', 'tm-lab', '동작 이름 (선택, 라운드마다 차례로)'));
      set.appendChild(nameEditor(cfg.names, (n) => { cfg.names = n; persist(); }, '예: 맨몸 스쿼트'));
    }
    if (mode === 'stopwatch') set.appendChild(el('p', 'tm-sub', '시작하면 화면을 탭할 때마다 랩이 기록돼요.'));
    if (mode === 'climb') set.appendChild(el('p', 'tm-sub', '1분째 1회, 2분째 2회… 그 분 안에 못 하면 「못 했어요」를 누르세요.'));
    if (mode === 'amrap' || mode === 'fortime') set.appendChild(el('p', 'tm-sub', '한 라운드 끝날 때마다 화면을 탭하세요.'));

    const tot = el('div', 'tm-tot');
    function updTot() {
      try { const t = planTotal(buildPlan(mode, cfg)); tot.textContent = t ? `총 ${fmt(t)} (준비 빼고)` : ''; } catch (e) { tot.textContent = ''; }
    }
    updTot();
    w.appendChild(set);
    w.appendChild(tot);
    const start = el('button', 'tm-btn pri tm-start', '시작'); start.type = 'button';
    start.onclick = () => begin(mode, cfg, presetTitle);
    w.appendChild(start);
    w.appendChild(el('p', 'tm-note', NOTE));
    root.appendChild(w);
  }

  function begin(mode, cfg, presetTitle) {
    if (run) run.destroy();
    const snap = JSON.parse(JSON.stringify(cfg));
    run = startRun(mode, snap, presetTitle, opts, {
      again: () => begin(mode, snap, presetTitle),
      close: () => { run = null; },
    });
  }

  function openPresetIfAny() {
    const p = readPreset();
    if (p) { showSet(p.mode, p.cfg, p.title); return true; }
    return false;
  }
  const onHash = () => { if (!run) openPresetIfAny(); };
  window.addEventListener('hashchange', onHash);
  if (!openPresetIfAny()) showGrid();

  return {
    destroy() { window.removeEventListener('hashchange', onHash); if (run) run.destroy(); run = null; root.innerHTML = ''; },
  };
}

// ───────────────────────── 실행 화면 ─────────────────────────
const TAP = { amrap: 'round', fortime: 'round', ladder: 'step', stopwatch: 'lap' };
const HINT = { round: '탭하면 라운드 +1', step: '탭하면 다음 단계', lap: '탭하면 랩 기록' };

function startRun(mode, cfg, presetTitle, opts, cb) {
  if (!isUnlocked()) unlockAudio();
  keepAwake(true);
  const plan = buildPlan(mode, cfg);
  const total = planTotal(plan);
  const title = titleOf(mode, cfg, presetTitle);
  const tapKind = TAP[mode] || null;
  const C = { go: cssVar('--go', '#4cc38a'), rest: cssVar('--rest', '#4f8fe8'), last: cssVar('--last', '#f0a030') };
  const canAuto = typeof opts.getLiveWatcher === 'function' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  document.documentElement.classList.add('tm-lock');
  const ov = el('div', 'tm-run ph-prep');
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', `${title} 타이머`);
  ov.innerHTML = `
  <div class="tm-top">
    <div class="tm-info"><div class="tm-ttl"></div><div class="tm-round" aria-live="polite"></div><div class="tm-totl"></div></div>
    <div class="tm-tr"><button type="button" class="tm-rb tm-clsb">수업 화면</button>${canAuto ? '<button type="button" class="tm-rb tm-autob">자동 세기 켜기</button>' : ''}</div>
  </div>
  <div class="tm-cam" hidden><video playsinline muted autoplay></video><div class="tm-camtx">카메라 켜는 중…</div><div class="tm-camn">자동 0회</div></div>
  <div class="tm-main">
    <div class="tm-a"><div class="tm-phase"></div><div class="tm-time"></div></div>
    <div class="tm-b"><div class="tm-name"></div><div class="tm-next"></div><div class="tm-count"></div><div class="tm-hint"></div><div class="tm-extra"></div></div>
  </div>
  <div class="tm-bot"><button type="button" class="tm-rb tm-pause">일시정지</button><button type="button" class="tm-rb tm-skip">건너뛰기</button><button type="button" class="tm-rb tm-end">끝내기</button></div>
  <div class="tm-note">${NOTE}</div>
  <div class="tm-sheet" hidden></div>`;
  document.body.appendChild(ov);
  const $ = (s) => ov.querySelector(s);
  const E = { ttl: $('.tm-ttl'), round: $('.tm-round'), totl: $('.tm-totl'), phase: $('.tm-phase'), time: $('.tm-time'), name: $('.tm-name'),
    next: $('.tm-next'), count: $('.tm-count'), hint: $('.tm-hint'), extra: $('.tm-extra'), pause: $('.tm-pause'), skip: $('.tm-skip'),
    end: $('.tm-end'), sheet: $('.tm-sheet'), cam: $('.tm-cam'), video: $('video'), camtx: $('.tm-camtx'), camn: $('.tm-camn'), autob: $('.tm-autob'), clsb: $('.tm-clsb') };
  E.ttl.textContent = title;
  E.hint.textContent = tapKind ? HINT[tapKind] : '';

  const S = { idx: 0, segStart: 0, t0: performance.now(), pausedAt: null, pausedTot: 0, lastEl: 0, lastCeil: null, half: false, last: false,
    workStart: null, rounds: 0, reps: 0, laps: [], lapPrev: 0, auto: 0, done: false, endArm: 0, endTimer: null, capped: false };
  let timer = null, stream = null, watcher = null;

  const elapsed = () => ((S.pausedAt != null ? S.pausedAt : performance.now()) - S.t0 - S.pausedTot) / 1000;
  const sig = (name, color, vib, ms) => { cue(name); if (color) flash(color, ms || 200); if (vib && canVibrate) vibrate(vib); };

  // 추가 버튼
  if (mode === 'amrap' || mode === 'fortime') addExtra('+횟수', openRepsSheet);
  if (mode === 'climb') addExtra('못 했어요', () => finish(false));
  if (mode === 'stopwatch') addExtra('랩', () => onTap());
  function addExtra(txt, fn) { const b = el('button', 'tm-rb', esc(txt)); b.type = 'button'; b.onclick = fn; E.extra.appendChild(b); }

  function enter(fire) {
    const seg = plan[S.idx];
    S.lastCeil = null; S.half = false; S.last = false;
    if (seg.kind !== 'prep' && S.workStart == null) S.workStart = S.segStart;
    if (!fire) return;
    if (WORKISH(seg.kind)) sig('go', '#ffffff', [220], 240);
    else if (RESTISH(seg.kind)) sig('rest', '#ffffff', [120, 80, 120], 240);
  }

  function advance(t, fire) { // 지금 구간 끝내고 다음으로
    S.segStart = t; S.idx++;
    if (S.idx >= plan.length) { finish(true); return; }
    enter(fire);
  }

  function tick() {
    if (S.done) return;
    const t = elapsed();
    const fire = S.pausedAt == null && t - S.lastEl < 1.5; // 탭을 오래 떠났다 오면 밀린 신호는 울리지 않음
    S.lastEl = t;
    // 지난 구간 따라잡기(정확한 경계 시각으로)
    let guard = 0;
    while (!S.done && plan[S.idx].dur != null && t - S.segStart >= plan[S.idx].dur && guard++ < 5000) {
      const seg = plan[S.idx];
      if (mode === 'fortime') { S.capped = true; S.segStart += seg.dur; finish(true, fire); return; }
      S.segStart += seg.dur; S.idx++;
      if (S.idx >= plan.length) { finish(true, fire); return; }
      enter(fire && t - S.segStart < 1);
    }
    if (S.done) return;
    const seg = plan[S.idx];
    if (seg.dur != null && S.pausedAt == null) {
      const rem = seg.dur - (t - S.segStart);
      const c = Math.ceil(rem - 1e-6);
      if (c !== S.lastCeil) {
        if (S.lastCeil != null && fire && c >= 1 && c <= 3 && seg.dur >= 5) sig('count', '#ffffff', [60], 90);
        S.lastCeil = c;
      }
      const big = seg.dur >= 30;
      if (!S.half && big && WORKISH(seg.kind) && seg.kind !== 'prep' && t - S.segStart >= seg.dur / 2) {
        S.half = true; if (fire && rem > 10.5) sig('half', '#ffffff', [80, 60, 80], 140);
      }
      if (!S.last && big && seg.kind !== 'prep' && rem <= 10) {
        S.last = true; if (fire && rem > 9) sig('last', C.last, [80, 60, 80, 60, 80], 260);
      }
    }
    render(t);
  }

  function render(t) {
    const seg = plan[S.idx];
    const timed = seg.dur != null;
    const rem = timed ? Math.max(0, seg.dur - (t - S.segStart)) : 0;
    // 바탕색
    let ph = 'ph-prep';
    if (seg.kind !== 'prep') ph = RESTISH(seg.kind) ? 'ph-rest' : 'ph-work';
    if (timed && seg.dur >= 30 && rem <= 10 && WORKISH(seg.kind)) ph = 'ph-last';
    ['ph-prep', 'ph-work', 'ph-rest', 'ph-last'].forEach((k) => ov.classList.toggle(k, k === ph));
    ov.classList.toggle('paused', S.pausedAt != null);
    // 큰 숫자
    let txt;
    if (seg.kind === 'prep') txt = String(Math.ceil(rem - 1e-6));
    else if (seg.up) txt = fmt(t - (S.workStart ?? t));
    else { const c = Math.ceil(rem - 1e-6); txt = seg.dur <= 60 && c < 60 ? String(c) : fmt(c); }
    setText(E.time, txt);
    E.time.classList.toggle('long', txt.length > 5);
    setText(E.phase, S.pausedAt != null ? '일시정지' : seg.label);
    // 위쪽 줄
    let top = '';
    const cur = seg.kind === 'prep' ? plan[S.idx + 1] || seg : seg;
    switch (mode) {
      case 'i2010': case 'emom': case 'custom':
        top = `라운드 ${Math.max(1, cur.round)} / ${cur.rounds}` + (cur.sets > 1 ? ` · 세트 ${cur.set} / ${cur.sets}` : '');
        break;
      case 'circuit': top = `바퀴 ${cur.lap} / ${cur.laps} · ${cur.round} / ${cur.rounds}곳`; break;
      case 'amrap': case 'fortime': top = `라운드 ${S.rounds}`; break;
      case 'ladder': top = `단계 ${cur.round} / ${cur.rounds}`; break;
      case 'climb': top = `${cur.round}분째`; break;
      case 'stopwatch': top = S.laps.length ? `랩 ${S.laps.length}` : ''; break;
    }
    setText(E.round, top);
    let tl = '';
    if (total && seg.kind !== 'prep' && !(mode === 'amrap' || mode === 'countdown')) tl = `전체 ${fmt(t - (S.workStart ?? t))} / ${fmt(total)}`;
    if (mode === 'fortime' && cfg.cap > 0) tl = `제한 ${fmt(cfg.cap)}`;
    setText(E.totl, tl);
    // 이름·다음
    setText(E.name, seg.kind === 'prep' ? '' : cur.name || '');
    setText(E.next, seg.next && !(mode === 'amrap' || mode === 'fortime' || mode === 'stopwatch' || mode === 'countdown') ? `다음: ${seg.next}` : '');
    // 횟수 표시
    let cnt = '';
    if (mode === 'amrap' || mode === 'fortime') cnt = S.reps ? `+ ${S.reps}회` : '';
    if (mode === 'climb') { const done = Math.max(0, cur.round - 1); cnt = `지금까지 ${(done * (done + 1)) / 2}회`; }
    if (mode === 'stopwatch' && S.laps.length) cnt = `지난 랩 ${fmt(S.laps[S.laps.length - 1])}`;
    setText(E.count, cnt);
    E.hint.style.visibility = seg.kind === 'prep' ? 'hidden' : 'visible';
    E.skip.disabled = !(seg.kind === 'prep' || S.idx < plan.length - 1 || seg.kind === 'step');
    E.skip.textContent = seg.kind === 'step' ? '다음 단계' : '건너뛰기';
  }
  function setText(n, s) { if (n.textContent !== s) n.textContent = s; }

  function onTap() {
    if (S.done || S.pausedAt != null) return;
    const seg = plan[S.idx];
    if (!tapKind || seg.kind === 'prep') return;
    const t = elapsed();
    if (tapKind === 'round') { S.rounds++; cue('tick'); if (canVibrate) vibrate(30); }
    else if (tapKind === 'step') { advance(t, true); }
    else if (tapKind === 'lap') { const at = t - (S.workStart ?? t); S.laps.push(at - S.lapPrev); S.lapPrev = at; cue('tick'); }
    if (!S.done) render(elapsed());
  }

  ov.addEventListener('click', (e) => {
    if (e.target.closest('button,input,select,a,.tm-sheet,.tm-cam')) return;
    onTap();
  });

  E.pause.onclick = () => {
    if (S.done) return;
    if (S.pausedAt == null) { S.pausedAt = performance.now(); E.pause.textContent = '다시'; E.pause.classList.add('on'); }
    else { S.pausedTot += performance.now() - S.pausedAt; S.pausedAt = null; S.lastEl = elapsed(); E.pause.textContent = '일시정지'; E.pause.classList.remove('on'); }
    render(elapsed());
  };
  E.skip.onclick = () => {
    if (S.done || E.skip.disabled) return;
    if (S.pausedAt != null) E.pause.onclick();
    advance(elapsed(), true);
    if (!S.done) render(elapsed());
  };
  const NORMAL_END = mode === 'fortime' || mode === 'stopwatch' || mode === 'ladder';
  E.end.onclick = () => {
    if (S.done) return;
    if (NORMAL_END) { finish(mode !== 'ladder'); return; }
    if (S.endArm) { finish(false); return; }
    S.endArm = 1; E.end.textContent = '한 번 더 누르면 끝'; E.end.classList.add('on');
    clearTimeout(S.endTimer);
    S.endTimer = setTimeout(() => { S.endArm = 0; E.end.textContent = '끝내기'; E.end.classList.remove('on'); }, 3000);
  };
  if (NORMAL_END) E.end.textContent = mode === 'stopwatch' ? '멈추기' : '끝 (기록)';

  E.clsb.onclick = () => { const on = ov.classList.toggle('cls'); E.clsb.classList.toggle('on', on); E.clsb.textContent = on ? '보통 화면' : '수업 화면'; };

  // ── +횟수 입력 ──
  function openRepsSheet() {
    E.sheet.innerHTML = '';
    E.sheet.appendChild(el('h3', '', '마지막 라운드에서 더 한 횟수'));
    let v = S.reps;
    const r = el('div', 'tm-row'); r.appendChild(el('span', 'tm-lab', '횟수'));
    r.appendChild(picker({ label: '횟수', type: 'num', min: 0, max: 500, step: 1, unit: '회' }, v, (nv) => { v = nv; }));
    E.sheet.appendChild(r);
    const row = el('div', 'tm-resb');
    const ok = el('button', 'tm-btn pri', '확인'); ok.type = 'button';
    const no = el('button', 'tm-btn', '닫기'); no.type = 'button';
    ok.onclick = () => { S.reps = v; E.sheet.hidden = true; render(elapsed()); };
    no.onclick = () => { E.sheet.hidden = true; };
    row.append(ok, no); E.sheet.appendChild(row);
    E.sheet.hidden = false;
  }

  // ── 자동 세기(카메라) ──
  function openCamSheet() {
    let ex = 'squat';
    E.sheet.innerHTML = '';
    E.sheet.appendChild(el('h3', '', '자동 세기'));
    E.sheet.appendChild(el('div', 'tm-sub', '몸 전체가 화면에 들어오게 폰을 세워 두세요. 영상은 저장하지 않아요.'));
    const chips = el('div', 'tm-chips');
    [['squat', '스쿼트'], ['pushup', '푸시업'], ['lunge', '런지']].forEach(([id, nm]) => {
      const b = el('button', 'tm-btn', nm); b.type = 'button'; b.setAttribute('aria-pressed', String(id === ex));
      b.onclick = () => { ex = id; chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
      chips.appendChild(b);
    });
    E.sheet.appendChild(chips);
    const row = el('div', 'tm-resb');
    const f = el('button', 'tm-btn pri', '앞 카메라'); f.type = 'button'; f.onclick = () => startCam('user', ex);
    const b = el('button', 'tm-btn pri', '뒤 카메라'); b.type = 'button'; b.onclick = () => startCam('environment', ex);
    row.append(f, b); E.sheet.appendChild(row);
    const no = el('button', 'tm-btn', '닫기'); no.type = 'button'; no.onclick = () => { E.sheet.hidden = true; };
    E.sheet.appendChild(no);
    E.sheet.hidden = false;
  }
  async function startCam(facing, exercise) {
    E.sheet.hidden = true;
    E.cam.hidden = false; E.cam.classList.toggle('mirror', facing === 'user');
    E.camtx.textContent = '카메라 켜는 중…'; E.camn.textContent = `자동 ${S.auto}회`;
    if (E.autob) { E.autob.textContent = '자동 세기 끄기'; E.autob.classList.add('on'); }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      if (S.done || !ov.isConnected) { stopCam(); return; }
      const v = E.video; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.srcObject = stream;
      await v.play().catch(() => {});
      const w = await opts.getLiveWatcher();
      if (!stream) return;
      watcher = w(v, {
        exercise,
        onReady: (ok, msg) => { E.camtx.textContent = msg || (ok ? '준비됐어요' : '몸 전체가 보이게 해 주세요'); },
        onRep: () => { S.auto++; E.camn.textContent = `자동 ${S.auto}회`; },
      });
    } catch (e) {
      E.camtx.textContent = '카메라를 쓸 수 없어요';
      stopCam(true);
    }
  }
  function stopCam(keepMsg) {
    try { watcher && watcher.stop && watcher.stop(); } catch (e) {}
    watcher = null;
    if (stream) { stream.getTracks().forEach((tr) => tr.stop()); stream = null; }
    try { E.video.srcObject = null; } catch (e) {}
    if (!keepMsg) E.cam.hidden = true;
    else setTimeout(() => { if (!stream) E.cam.hidden = true; }, 2500);
    if (E.autob) { E.autob.textContent = '자동 세기 켜기'; E.autob.classList.remove('on'); }
  }
  if (E.autob) E.autob.onclick = () => { if (stream || watcher) stopCam(); else openCamSheet(); };

  // ── 끝 ──
  function finish(completed, fire = true) {
    if (S.done) return;
    const t = mode === 'fortime' && S.capped ? S.segStart : elapsed();
    S.done = true;
    clearInterval(timer); timer = null;
    clearTimeout(S.endTimer);
    document.removeEventListener('visibilitychange', onVis);
    keepAwake(false);
    stopCam();
    if (fire) sig('done', C.go, [300, 100, 300], 400);
    const seg = plan[Math.min(S.idx, plan.length - 1)];
    const cur = seg.kind === 'prep' ? plan[S.idx + 1] || seg : seg;
    const d = {
      completed, capped: S.capped, workSec: S.workStart == null ? 0 : t - S.workStart,
      rounds: S.rounds, reps: S.reps, laps: S.laps, auto: S.auto,
      roundAt: seg.kind === 'prep' ? 1 : cur.round, setAt: cur.set, lapAt: cur.lap, stepAt: cur.round,
    };
    if (mode === 'stopwatch' && d.workSec - S.lapPrev > 0.5 && S.laps.length) S.laps.push(d.workSec - S.lapPrev);
    showResult(summarize(mode, cfg, d, presetTitle));
  }

  function showResult(sum) {
    ['ph-prep', 'ph-work', 'ph-rest', 'ph-last', 'cls', 'paused'].forEach((k) => ov.classList.remove(k));
    ov.classList.add('ph-done');
    ov.innerHTML = '';
    const r = el('div', 'tm-res');
    r.appendChild(el('div', 'tm-ttl', esc(sum.title)));
    r.appendChild(el('h2', '', esc(sum.text)));
    if (mode === 'stopwatch' && S.laps.length) {
      const l = el('div', 'tm-laps');
      l.innerHTML = S.laps.map((x, i) => `<div>랩 ${i + 1} · ${fmt(x)}</div>`).join('');
      r.appendChild(l);
    }
    const toast = el('div', 'tm-toast'); toast.setAttribute('aria-live', 'polite');
    const btns = el('div', 'tm-resb');
    if (typeof opts.onSaveLog === 'function') {
      const sv = el('button', 'tm-btn pri', '일지에 저장'); sv.type = 'button';
      sv.onclick = async () => {
        sv.disabled = true;
        try {
          await opts.onSaveLog({ title: sum.title, mode, scoreType: sum.scoreType, score: sum.score, movements: [], note: '' });
          sv.textContent = '저장했어요'; toast.textContent = '일지에 저장했어요';
        } catch (e) { sv.disabled = false; toast.textContent = '저장하지 못했어요. 다시 눌러 주세요'; }
      };
      btns.appendChild(sv);
    }
    const sh = el('button', 'tm-btn', '보내기'); sh.type = 'button';
    sh.onclick = async () => {
      const text = `러스트 클리너 · ${sum.title}\n${sum.text}`;
      try {
        if (navigator.share) { await navigator.share({ text }); return; }
      } catch (e) { if (e && e.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(text); toast.textContent = '복사했어요. 붙여 넣어 보내세요'; }
      catch (e) { toast.textContent = '보내기를 쓸 수 없어요'; }
    };
    btns.appendChild(sh);
    const ag = el('button', 'tm-btn', '다시'); ag.type = 'button'; ag.onclick = () => { destroy(); cb.again(); };
    const cl = el('button', 'tm-btn', '닫기'); cl.type = 'button'; cl.onclick = () => { destroy(); cb.close(); };
    btns.append(ag, cl);
    r.append(btns, toast);
    ov.appendChild(r);
    ov.appendChild(el('div', 'tm-note', NOTE));
  }

  function onVis() { if (document.visibilityState === 'visible') tick(); }
  function destroy() {
    S.done = true;
    clearInterval(timer); timer = null; clearTimeout(S.endTimer);
    document.removeEventListener('visibilitychange', onVis);
    stopCam(); keepAwake(false);
    ov.remove();
    document.documentElement.classList.remove('tm-lock');
  }

  document.addEventListener('visibilitychange', onVis);
  enter(plan[0].kind !== 'prep');
  timer = setInterval(tick, 100);
  tick();
  return { destroy };
}
