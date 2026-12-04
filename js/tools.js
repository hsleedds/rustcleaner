// 러스트 클리너 — 기록·도구 화면 (#/records)
// 탭: 일지 · 최고 기록 · 계산기 · 무게 사진 · 기준 운동 · 리더보드 · 준비·정리
// 저장은 store.js 의 putLog/listLogs/deleteLog/getKV/setKV 만 사용. 서버로 아무것도 보내지 않음.
import { putLog, listLogs, deleteLog, getKV, setKV, newId, today } from './store.js';
import {
  oneRM, percentTable, platesPerSide, plateColorVar, guessPlate, kgToLb, lbToKg, r1, fmtNum,
  KG_PLATES, LB_PLATES, mountWeigh,
} from './weigh.js';

// 순수 함수는 weigh.js(노드 시험 가능)에 있고 여기서 다시 내보냄
export { guessPlate, oneRM, platesPerSide, percentTable };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TAB_KEY = 'rc.records.tab';

const TABS = [
  ['log', '일지'], ['pr', '최고 기록'], ['calc', '계산기'], ['weigh', '무게 사진'],
  ['bench', '기준 운동'], ['board', '리더보드'], ['warm', '준비·정리'],
];

// 우리가 지은 기준 운동(남의 상표·고유 이름 쓰지 않음)
export const BENCH = [
  { id: 'burpee1', name: '1분 버피 테스트', scoreType: 'reps', better: 'high',
    desc: '1분 동안 버피를 최대한 많이 해요. 가슴이 바닥에 닿았다가 일어서서 머리 위로 손뼉을 치면 1회예요.' },
  { id: 'sq-pu-21159', name: '21-15-9 스쿼트·푸시업', scoreType: 'time', better: 'low',
    desc: '맨몸 스쿼트 21회 → 푸시업 21회, 15회씩, 9회씩. 모두 끝날 때까지 걸린 시간을 재요.' },
  { id: 'lunge5', name: '5분 최대 런지', scoreType: 'reps', better: 'high',
    desc: '5분 동안 양발을 번갈아 런지해요. 한 발 = 1회. 뒷무릎이 바닥 가까이 내려가야 1회로 세요.' },
  { id: 'plankmax', name: '플랭크 최대 버티기', scoreType: 'time', better: 'high',
    desc: '팔꿈치 플랭크로 어깨·엉덩이·발목을 일직선으로 버텨요. 엉덩이가 처지거나 무릎이 닿으면 끝이에요.' },
  { id: 'ladder100', name: '100회 맨몸 사다리', scoreType: 'time', better: 'low',
    desc: '맨몸 스쿼트 10회 → 20회 → 30회 → 40회, 모두 100회. 사이사이 쉬어도 되고, 끝난 시간을 재요.' },
];

const WARMUP = [
  ['제자리 걷기 · 팔 흔들기', 60], ['팔 크게 돌리기(앞·뒤)', 40], ['엉덩이 돌리기', 40],
  ['천천히 맨몸 스쿼트', 45], ['런지 자세로 몸통 비틀기', 45], ['가볍게 제자리 뛰기', 60],
];
const COOLDOWN = [
  ['천천히 걸으며 숨 고르기', 60], ['허벅지 앞쪽 늘리기(좌우)', 60], ['허벅지 뒤쪽 늘리기', 45],
  ['종아리 늘리기(좌우)', 45], ['가슴 열기 · 어깨 늘리기', 45], ['누워서 천천히 숨쉬기', 60],
];

const SCORE_TYPES = [['time', '시간'], ['rounds', '라운드+횟수'], ['load', '무게'], ['reps', '횟수']];

// ───────────── 점수 도우미 ─────────────
export function fmtTime(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
export function fmtScore(type, sc = {}) {
  if (type === 'time') return sc.sec != null ? fmtTime(sc.sec) : '—';
  if (type === 'rounds') return `${sc.rounds || 0}라운드${sc.reps ? ` + ${sc.reps}회` : ''}`;
  if (type === 'load') return sc.kg != null ? `${fmtNum(sc.kg)}kg` : '—';
  if (type === 'reps') return sc.reps != null ? `${sc.reps}회` : '—';
  return '—';
}
export function scoreValue(type, sc = {}) {
  if (type === 'time') return Number(sc.sec);
  if (type === 'rounds') return (Number(sc.rounds) || 0) * 10000 + (Number(sc.reps) || 0);
  if (type === 'load') return Number(sc.kg);
  return Number(sc.reps);
}
const hasScore = (type, sc = {}) => Number.isFinite(scoreValue(type, sc)) && (type !== 'time' || sc.sec > 0);
// 점수 비교: better 'low'면 작을수록 좋음
export const isBetter = (a, b, better) => better === 'low' ? a < b : a > b;
export function rankRows(rows, scoreType, better) {
  return rows.slice().sort((x, y) => {
    const a = scoreValue(scoreType, x.score), b = scoreValue(scoreType, y.score);
    return better === 'low' ? a - b : b - a;
  });
}

// ───────────── CSS (한 번만 주입) ─────────────
function ensureCSS() {
  if (document.getElementById('rec-style')) return;
  const s = document.createElement('style');
  s.id = 'rec-style';
  s.textContent = `
.rec-root{color:var(--text);font-family:var(--font);font-size:16px;line-height:1.45;padding-bottom:24px}
.rec-root *, .rec-sheet *{box-sizing:border-box}
.rec-tabs{display:flex;gap:8px;overflow-x:auto;padding:10px 12px;position:sticky;top:calc(60px + env(safe-area-inset-top,0px));z-index:3;background:var(--bg);scrollbar-width:none;-webkit-overflow-scrolling:touch}
.rec-tabs::-webkit-scrollbar{display:none}
.rec-tab{flex:none;min-height:44px;padding:0 16px;border-radius:22px;border:1px solid var(--line);background:var(--panel);color:var(--text);font:inherit;font-size:16px;display:flex;align-items:center;gap:6px;cursor:pointer}
.rec-tab.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);font-weight:700}
.rec-badge{font-size:11px;line-height:1;padding:3px 6px;border-radius:8px;background:var(--panel2);color:var(--last);border:1px solid var(--line);font-weight:600}
.rec-tab.on .rec-badge{background:var(--accent-ink);color:var(--accent)}
.rec-body{padding:4px 12px 12px}
.rec-h{font-size:20px;font-weight:700;margin:12px 0 8px;display:flex;align-items:center;gap:8px}
.rec-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:14px;margin:0 0 12px}
.rec-card h3{margin:0 0 10px;font-size:18px}
.rec-chips{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
.rec-chip{min-height:44px;min-width:44px;padding:0 14px;border-radius:22px;border:1px solid var(--line);background:var(--panel2);color:var(--text);font:inherit;font-size:16px;cursor:pointer}
.rec-chip.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);font-weight:700}
.rec-chip.off{opacity:.45;text-decoration:line-through}
.rec-btn{min-height:44px;padding:0 18px;border-radius:12px;border:0;background:var(--accent);color:var(--accent-ink);font:inherit;font-size:16px;font-weight:700;cursor:pointer}
.rec-btn.ghost{background:var(--panel2);color:var(--text);border:1px solid var(--line);font-weight:500}
.rec-btn.danger{background:transparent;color:var(--bad);border:1px solid var(--bad)}
.rec-btn.sm{min-height:44px;padding:0 12px;font-size:15px;background:var(--panel2);color:var(--text);border:1px solid var(--line);font-weight:500}
.rec-btn:disabled{opacity:.4}
.rec-in{width:100%;min-height:44px;padding:8px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--text);font:inherit;font-size:16px}
.rec-in.short{width:110px}
textarea.rec-in{min-height:80px;resize:vertical}
.rec-lab{display:block;color:var(--dim);font-size:14px;margin:10px 0 4px}
.rec-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rec-grid3{display:grid;grid-template-columns:2fr 1fr 1fr 44px;gap:6px;align-items:center;margin-bottom:6px}
.rec-dim{color:var(--dim)}
.rec-small{color:var(--dim);font-size:14px;margin:6px 0}
.rec-foot{color:var(--dim);font-size:13px;margin:18px 0 4px;opacity:.8}
.rec-hint{margin:8px 0;font-weight:600}
.rec-empty{color:var(--dim);text-align:center;padding:28px 12px;border:1px dashed var(--line);border-radius:var(--r)}
.rec-list{list-style:none;margin:0;padding:0}
.rec-list.plain li{padding:4px 0}
.rec-item{display:flex;gap:10px;align-items:center;padding:12px;margin-bottom:8px;background:var(--panel);border:1px solid var(--line);border-radius:var(--r);cursor:pointer;min-height:56px;width:100%;text-align:left;color:var(--text);font:inherit}
.rec-item.sel{border-color:var(--accent)}
.rec-item .grow{flex:1;min-width:0}
.rec-item .t{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rec-item .d{color:var(--dim);font-size:14px}
.rec-item .sc{font-weight:700;font-size:18px;white-space:nowrap}
.rec-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.rec-tag{display:inline-block;font-size:12px;padding:2px 7px;border-radius:8px;border:1px solid var(--line);color:var(--dim);margin-left:4px;vertical-align:middle}
.rec-tag.rx{color:var(--go);border-color:var(--go)}
.rec-tag.scl{color:var(--rest);border-color:var(--rest)}
.rec-result{background:var(--panel2);border-radius:var(--r);padding:14px;margin:12px 0}
.rec-big{font-size:28px;font-weight:800;line-height:1.2}
.rec-cheer{background:var(--accent);color:var(--accent-ink);font-weight:800;padding:12px 14px;border-radius:var(--r);margin:8px 0;text-align:center;font-size:18px}
.rec-table{width:100%;border-collapse:collapse}
.rec-table td,.rec-table th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:right}
.rec-table td:first-child,.rec-table th:first-child{text-align:left;color:var(--dim)}
.rec-table tr.hl td{color:var(--accent);font-weight:700}
.rec-bar{display:flex;align-items:center;height:120px;margin:12px 0;overflow-x:auto}
.rec-bar .shaft{height:10px;background:var(--dim);flex:none}
.rec-bar .sleeve{height:16px;background:var(--line);flex:none;width:18px}
.rec-bar .plate{flex:none;width:16px;margin-right:2px;border-radius:3px;border:1px solid var(--bg);display:flex;align-items:center;justify-content:center;font-size:10px;color:var(--bg);writing-mode:vertical-rl;font-weight:700}
.rec-bar .end{height:16px;width:24px;background:var(--line);flex:none;border-radius:0 3px 3px 0}
.rec-fab-wrap{position:sticky;bottom:calc(84px + env(safe-area-inset-bottom,0px));display:flex;justify-content:flex-end;pointer-events:none;margin-top:12px;z-index:2}
.rec-fab{pointer-events:auto;min-height:52px;padding:0 22px;border-radius:26px;box-shadow:0 6px 20px rgba(0,0,0,.45)}
.rec-back{margin-bottom:8px}
.rec-wphoto canvas{display:block;width:100%;height:auto;border-radius:var(--r);touch-action:manipulation;cursor:crosshair}
.rec-pick{border-color:var(--accent)}
.rec-steps li{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line)}
.rec-steps li span:last-child{color:var(--dim)}
.rec-rank{width:32px;height:32px;border-radius:16px;background:var(--panel2);display:flex;align-items:center;justify-content:center;font-weight:800;flex:none}
.rec-rank.r1{background:var(--accent);color:var(--accent-ink)}
.rec-x{min-width:44px;min-height:44px;border:0;background:transparent;color:var(--dim);font-size:20px;cursor:pointer}
/* 두 칸(목록|상세): 폴드 펼침·태블릿 */
.rec-split{display:block}
.rec-md:not(.sel) > .rec-detail{display:none}
.rec-md.sel > .rec-master{display:none}
@media (min-width:720px){
  .rec-split{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
  .rec-split.rec-md > .rec-detail, .rec-split.rec-md > .rec-master{display:block}
  .rec-md .rec-back{display:none}
  .rec-detail{position:sticky;top:120px}
  .rec-cols{columns:2;column-gap:16px}
  .rec-cols > .rec-card{break-inside:avoid}
}
/* 시트(아래에서 올라오는 창) */
.rec-sheet{position:fixed;inset:0;z-index:1000;background:rgba(28,28,28,.30);display:flex;align-items:flex-end;justify-content:center;font-family:var(--font);color:var(--text);font-size:16px}
.rec-sheet .pane{background:var(--panel);width:100%;max-width:640px;max-height:92vh;overflow:auto;border-radius:18px 18px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));-webkit-overflow-scrolling:touch}
.rec-sheet .bar{display:flex;gap:8px;justify-content:space-between;position:sticky;bottom:calc(-16px - env(safe-area-inset-bottom));background:var(--panel);padding:12px 0 4px;margin-top:12px;border-top:1px solid var(--line)}
.rec-sheet.center{align-items:center}
.rec-sheet.center .pane{border-radius:18px;max-width:360px;margin:16px}
@media (min-width:720px){.rec-sheet{align-items:center}.rec-sheet .pane{border-radius:18px}}
`;
  document.head.appendChild(s);
}

// ───────────── 확인 대화 ─────────────
function confirmBox(msg, okLabel = '삭제') {
  ensureCSS();
  return new Promise(res => {
    const w = document.createElement('div');
    w.className = 'rec-sheet center';
    w.innerHTML = `<div class="pane" role="dialog" aria-modal="true"><p style="margin:4px 0 16px;font-size:17px">${esc(msg)}</p>
      <div class="rec-chips" style="justify-content:flex-end"><button type="button" class="rec-btn ghost" data-v="0">취소</button>
      <button type="button" class="rec-btn danger" data-v="1">${esc(okLabel)}</button></div></div>`;
    w.addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (b || e.target === w) { w.remove(); res(!!(b && b.dataset.v === '1')); }
    });
    document.body.appendChild(w);
  });
}

// ───────────── 일지 시트 (밖에서도 씀) ─────────────
// draft: 일지 레코드 일부(id가 있으면 고치기). 저장하면 레코드, 취소하면 null.
export async function openLogSheet(root, draft = {}) {
  ensureCSS();
  const d = {
    id: draft.id || null, title: draft.title || '', date: draft.date || today(), mode: draft.mode || '',
    scoreType: draft.scoreType || 'time', score: { ...(draft.score || {}) }, rx: draft.rx !== false,
    rpe: draft.rpe ?? null, note: draft.note || '',
    movements: (draft.movements || []).map(m => ({ name: m.name || '', reps: m.reps ?? '', kg: m.kg ?? '' })),
    benchmark: draft.benchmark,
  };
  const existing = !!draft.id;
  return new Promise(resolve => {
    const w = document.createElement('div');
    w.className = 'rec-sheet';
    const scoreHTML = () => {
      const s = d.score, v = x => x == null ? '' : esc(x);
      if (d.scoreType === 'time') {
        const sec = Number(s.sec) || 0;
        return `<div class="rec-grid2"><label><span class="rec-lab">분</span><input class="rec-in" type="number" inputmode="numeric" min="0" name="min" value="${s.sec != null ? Math.floor(sec / 60) : ''}"></label>
          <label><span class="rec-lab">초</span><input class="rec-in" type="number" inputmode="numeric" min="0" max="59" name="sec" value="${s.sec != null ? sec % 60 : ''}"></label></div>`;
      }
      if (d.scoreType === 'rounds') return `<div class="rec-grid2"><label><span class="rec-lab">라운드</span><input class="rec-in" type="number" inputmode="numeric" min="0" name="rounds" value="${v(s.rounds)}"></label>
          <label><span class="rec-lab">+ 횟수</span><input class="rec-in" type="number" inputmode="numeric" min="0" name="reps" value="${v(s.reps)}"></label></div>`;
      if (d.scoreType === 'load') return `<label><span class="rec-lab">무게(kg)</span><input class="rec-in" type="number" inputmode="decimal" min="0" step="0.5" name="kg" value="${v(s.kg)}"></label>`;
      return `<label><span class="rec-lab">횟수</span><input class="rec-in" type="number" inputmode="numeric" min="0" name="reps" value="${v(s.reps)}"></label>`;
    };
    const movHTML = () => d.movements.map((m, i) => `<div class="rec-grid3" data-mi="${i}">
        <input class="rec-in" name="mname" placeholder="동작 이름" value="${esc(m.name)}">
        <input class="rec-in" name="mreps" type="number" inputmode="numeric" placeholder="횟수" value="${esc(m.reps)}">
        <input class="rec-in" name="mkg" type="number" inputmode="decimal" placeholder="kg" value="${esc(m.kg)}">
        <button type="button" class="rec-x" data-act="mdel" data-i="${i}" aria-label="동작 지우기">✕</button></div>`).join('');
    const draw = () => {
      w.innerHTML = `<div class="pane" role="dialog" aria-modal="true" aria-label="기록">
        <div class="rec-h" style="margin-top:0">${existing ? '기록 고치기' : '기록 추가'}</div>
        <label><span class="rec-lab">제목</span><input class="rec-in" name="title" placeholder="예: 아침 맨몸 순환" value="${esc(d.title)}"></label>
        <label><span class="rec-lab">날짜</span><input class="rec-in" type="date" name="date" value="${esc(d.date)}"></label>
        <span class="rec-lab">점수 형식</span>
        <div class="rec-chips">${SCORE_TYPES.map(([k, l]) => `<button type="button" class="rec-chip${d.scoreType === k ? ' on' : ''}" data-act="st" data-k="${k}">${l}</button>`).join('')}</div>
        <div class="sc-box">${scoreHTML()}</div>
        <span class="rec-lab">어떻게 했나요</span>
        <div class="rec-chips"><button type="button" class="rec-chip${d.rx ? ' on' : ''}" data-act="rx" data-v="1">원래 기준대로(Rx)</button>
          <button type="button" class="rec-chip${!d.rx ? ' on' : ''}" data-act="rx" data-v="0">줄여서 했어요</button></div>
        <span class="rec-lab">힘든 정도(RPE 1~10)</span>
        <div class="rec-chips">${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button type="button" class="rec-chip${d.rpe === n ? ' on' : ''}" data-act="rpe" data-n="${n}">${n}</button>`).join('')}</div>
        <span class="rec-lab">동작 목록</span>
        <div class="mov-box">${movHTML()}</div>
        <button type="button" class="rec-btn ghost" data-act="madd">＋ 동작 추가</button>
        <label><span class="rec-lab">메모</span><textarea class="rec-in" name="note" placeholder="느낌, 바꾼 점 등">${esc(d.note)}</textarea></label>
        <div class="bar">${existing ? '<button type="button" class="rec-btn danger" data-act="del">삭제</button>' : '<span></span>'}
          <span style="display:flex;gap:8px"><button type="button" class="rec-btn ghost" data-act="cancel">취소</button>
          <button type="button" class="rec-btn" data-act="save">저장</button></span></div></div>`;
    };
    // 입력칸 값을 d에 옮기기 (다시 그리기 전에 꼭 호출)
    const pull = () => {
      const q = n => w.querySelector(`[name="${n}"]`);
      d.title = q('title').value.trim(); d.date = q('date').value || today(); d.note = q('note').value;
      const num = n => { const el = q(n); return el && el.value !== '' ? Number(el.value) : null; };
      if (d.scoreType === 'time') {
        const m = num('min'), s = num('sec');
        d.score = (m == null && s == null) ? {} : { sec: (m || 0) * 60 + (s || 0) };
      } else if (d.scoreType === 'rounds') d.score = { rounds: num('rounds') ?? 0, reps: num('reps') ?? 0 };
      else if (d.scoreType === 'load') d.score = num('kg') == null ? {} : { kg: num('kg') };
      else d.score = num('reps') == null ? {} : { reps: num('reps') };
      d.movements = [...w.querySelectorAll('[data-mi]')].map(r => ({
        name: r.querySelector('[name=mname]').value, reps: r.querySelector('[name=mreps]').value, kg: r.querySelector('[name=mkg]').value,
      }));
    };
    const close = v => { w.remove(); resolve(v); };
    w.addEventListener('click', async e => {
      if (e.target === w) return close(null);
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'cancel') return close(null);
      pull();
      if (a === 'st') { if (d.scoreType !== b.dataset.k) { d.scoreType = b.dataset.k; d.score = {}; } }
      else if (a === 'rx') d.rx = b.dataset.v === '1';
      else if (a === 'rpe') { const n = Number(b.dataset.n); d.rpe = d.rpe === n ? null : n; }
      else if (a === 'madd') d.movements.push({ name: '', reps: '', kg: '' });
      else if (a === 'mdel') d.movements.splice(Number(b.dataset.i), 1);
      else if (a === 'del') {
        if (await confirmBox('이 기록을 지울까요? 되돌릴 수 없어요.')) { await deleteLog(d.id); refreshRoot(root); return close(null); }
        return;
      } else if (a === 'save') {
        const rec = {
          ...(existing ? draft : {}), id: d.id || undefined, date: d.date, title: d.title || '제목 없는 기록', mode: d.mode,
          scoreType: d.scoreType, score: d.score, rx: d.rx, rpe: d.rpe, note: d.note,
          movements: d.movements.filter(m => m.name.trim()).map(m => {
            const o = { name: m.name.trim() };
            if (m.reps !== '' && m.reps != null) o.reps = Number(m.reps);
            if (m.kg !== '' && m.kg != null) o.kg = Number(m.kg);
            return o;
          }),
        };
        if (!rec.id) delete rec.id;
        if (d.benchmark) rec.benchmark = d.benchmark; else delete rec.benchmark;
        const saved = await putLog(rec);
        refreshRoot(root);
        return close(saved);
      }
      const y = w.querySelector('.pane').scrollTop;
      draw(); w.querySelector('.pane').scrollTop = y;
    });
    draw();
    document.body.appendChild(w);
  });
}
function refreshRoot(root) { if (root && typeof root._recRefresh === 'function') root._recRefresh(); }

// ───────────── 메인 ─────────────
export function mountRecords(root, { plan = 'free' } = {}) {
  ensureCSS();
  let tab = localStorage.getItem(TAB_KEY);
  if (!TABS.some(t => t[0] === tab)) tab = 'log';
  const badge = id => {
    if (plan === 'free') return { pr: '플러스', weigh: '플러스', board: '코치' }[id] || '';
    if (plan === 'plus') return id === 'board' ? '코치' : '';
    return '';
  };
  const wide = () => matchMedia('(min-width:720px)').matches;
  const sel = { log: null, pr: null, bench: null, board: BENCH[0].id };
  let prPrefill = null, prCheer = '';
  let weighCtl = null;
  const calc = { w: '', r: '', orm: '', ormUnit: 'kg', tgt: '', unit: 'kg', bar: 20, barC: '', have: null, cKg: '', cLb: '' };

  root.innerHTML = `<div class="rec-root"><nav class="rec-tabs" role="tablist"></nav><div class="rec-body"></div></div>`;
  const tabsEl = root.querySelector('.rec-tabs'), body = root.querySelector('.rec-body');
  root._recRefresh = () => show(tab, true);

  function drawTabs() {
    tabsEl.innerHTML = TABS.map(([id, label]) => `<button type="button" role="tab" class="rec-tab${tab === id ? ' on' : ''}" data-tab="${id}" aria-selected="${tab === id}">${label}${badge(id) ? `<span class="rec-badge">${badge(id)}</span>` : ''}</button>`).join('');
    const on = tabsEl.querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  tabsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    show(b.dataset.tab);
  });

  async function show(id, keep = false) {
    if (weighCtl && id !== 'weigh') { weighCtl.destroy(); weighCtl = null; }
    if (id !== tab) {
      tab = id; prCheer = '';
      if (!wide()) sel.log = sel.pr = sel.bench = null; // 좁은 화면: 탭 바꾸면 목록부터
    }
    localStorage.setItem(TAB_KEY, tab);
    drawTabs();
    if (tab === 'weigh' && keep && weighCtl) return; // 사진 화면은 다시 그리지 않음
    body.onclick = null; body.oninput = null; body.onchange = null;
    const run = { log: tabLog, pr: tabPR, calc: tabCalc, weigh: tabWeigh, bench: tabBench, board: tabBoard, warm: tabWarm }[tab];
    await run();
  }

  // ── 1. 일지 ──
  async function tabLog() {
    const logs = await listLogs();
    const cur = logs.find(l => l.id === sel.log);
    const item = l => `<button type="button" class="rec-item${cur && cur.id === l.id ? ' sel' : ''}" data-id="${esc(l.id)}">
        <div class="grow"><div class="t">${esc(l.title || '제목 없는 기록')}</div>
        <div class="d">${esc(l.date)}${l.rpe ? ` · RPE ${l.rpe}` : ''}
          <span class="rec-tag ${l.rx === false ? 'scl' : 'rx'}">${l.rx === false ? '줄여서' : 'Rx'}</span></div></div>
        <div class="sc">${esc(fmtScore(l.scoreType, l.score))}</div></button>`;
    const detail = cur ? `<button type="button" class="rec-btn ghost rec-back" data-act="back">← 목록</button>
      <div class="rec-card"><h3>${esc(cur.title)}</h3>
        <div class="rec-dim">${esc(cur.date)} · ${SCORE_TYPES.find(s => s[0] === cur.scoreType)?.[1] || ''}</div>
        <div class="rec-big" style="margin:10px 0">${esc(fmtScore(cur.scoreType, cur.score))}</div>
        <div><span class="rec-tag ${cur.rx === false ? 'scl' : 'rx'}" style="margin:0">${cur.rx === false ? '줄여서 했어요' : '원래 기준대로(Rx)'}</span>
        ${cur.rpe ? `<span class="rec-tag">RPE ${cur.rpe}</span>` : ''}${cur.benchmark ? `<span class="rec-tag">${esc(BENCH.find(b => b.id === cur.benchmark)?.name || '')}</span>` : ''}</div>
        ${cur.movements?.length ? `<ul class="rec-list rec-steps" style="margin-top:10px">${cur.movements.map(m => `<li><span>${esc(m.name)}</span><span>${m.reps != null ? m.reps + '회' : ''}${m.kg != null ? ` · ${fmtNum(m.kg)}kg` : ''}</span></li>`).join('')}</ul>` : ''}
        ${cur.note ? `<p style="white-space:pre-wrap">${esc(cur.note)}</p>` : ''}
        <div class="rec-chips" style="margin-top:14px"><button type="button" class="rec-btn" data-act="edit">고치기</button>
          <button type="button" class="rec-btn danger" data-act="del">삭제</button></div></div>`
      : `<div class="rec-empty">왼쪽에서 기록을 고르면 자세히 보여요</div>`;
    body.innerHTML = `<div class="rec-split rec-md${cur ? ' sel' : ''}">
      <div class="rec-master">${logs.length ? logs.map(item).join('') : '<div class="rec-empty">아직 기록이 없어요.<br>오른쪽 아래 「＋ 기록 추가」를 눌러 보세요.</div>'}</div>
      <div class="rec-detail">${detail}</div></div>
      <div class="rec-fab-wrap"><button type="button" class="rec-btn rec-fab" data-act="add">＋ 기록 추가</button></div>`;
    body.onclick = async e => {
      const it = e.target.closest('.rec-item');
      if (it) { sel.log = it.dataset.id; return tabLog(); }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'add') { const r = await openLogSheet(root, {}); if (r) { sel.log = r.id; tabLog(); } }
      else if (a === 'back') { sel.log = null; tabLog(); }
      else if (a === 'edit' && cur) await openLogSheet(root, cur);
      else if (a === 'del' && cur && await confirmBox('이 기록을 지울까요? 되돌릴 수 없어요.')) { await deleteLog(cur.id); sel.log = null; tabLog(); }
    };
  }

  // ── 2. 최고 기록 ──
  async function tabPR() {
    const prs = await getKV('prs', []);
    const names = [...new Set(prs.map(p => p.name))];
    const best = names.map(n => {
      const rows = prs.filter(p => p.name === n);
      const better = rows[rows.length - 1].better || 'high';
      return rows.reduce((a, b) => isBetter(b.value, a.value, better) ? b : a);
    }).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const f = prPrefill || { name: '', value: '', unit: 'kg', better: 'high', date: today() };
    prPrefill = null;
    const fmtPR = p => p.unit === '초' ? fmtTime(p.value) : `${fmtNum(p.value)}${p.unit}`;
    const cur = sel.pr && prs.some(p => p.name === sel.pr) ? sel.pr : null;
    const hist = cur ? prs.filter(p => p.name === cur).sort((a, b) => b.date.localeCompare(a.date)) : [];
    body.innerHTML = `<div class="rec-split rec-md${cur ? ' sel' : ''}">
      <div class="rec-master">
        ${badge('pr') ? `<div class="rec-small"><span class="rec-badge">${badge('pr')}</span> 시험판에서는 모두 열려 있어요</div>` : ''}
        <div class="rec-card"><h3>최고 기록 넣기</h3>
          <label><span class="rec-lab">종목</span><input class="rec-in" name="name" list="rec-prnames" placeholder="예: 푸시업, 바벨 스쿼트" value="${esc(f.name)}"></label>
          <datalist id="rec-prnames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
          <div class="rec-grid2"><label><span class="rec-lab">값${f.unit === '초' ? '(초)' : ''}</span><input class="rec-in" name="value" type="number" inputmode="decimal" value="${esc(f.value)}"></label>
          <label><span class="rec-lab">날짜</span><input class="rec-in" name="date" type="date" value="${esc(f.date)}"></label></div>
          <div class="rec-chips">${['kg', '회', '초'].map(u => `<button type="button" class="rec-chip${f.unit === u ? ' on' : ''}" data-act="unit" data-u="${u}">${u}</button>`).join('')}</div>
          ${f.unit === '초' ? `<div class="rec-chips"><button type="button" class="rec-chip${f.better !== 'low' ? ' on' : ''}" data-act="better" data-b="high">길수록 좋아요(버티기)</button>
            <button type="button" class="rec-chip${f.better === 'low' ? ' on' : ''}" data-act="better" data-b="low">짧을수록 좋아요(기록 재기)</button></div>` : ''}
          <button type="button" class="rec-btn" data-act="add" style="width:100%;margin-top:6px">저장</button>
          ${prCheer ? `<div class="rec-cheer">${esc(prCheer)}</div>` : ''}
        </div>
        ${best.length ? best.map(p => `<button type="button" class="rec-item${cur === p.name ? ' sel' : ''}" data-name="${esc(p.name)}">
          <div class="grow"><div class="t">${esc(p.name)}</div><div class="d">${esc(p.date)} · 기록 ${prs.filter(x => x.name === p.name).length}개</div></div>
          <div class="sc">${esc(fmtPR(p))}</div></button>`).join('') : '<div class="rec-empty">종목별 최고 기록을 모아 두는 곳이에요</div>'}
      </div>
      <div class="rec-detail">${cur ? `<button type="button" class="rec-btn ghost rec-back" data-act="back">← 목록</button>
        <div class="rec-card"><h3>${esc(cur)}</h3><ul class="rec-list">${hist.map(p => `<li class="rec-row" style="border-bottom:1px solid var(--line)">
          <span>${esc(p.date)}</span><b>${esc(fmtPR(p))}</b><button type="button" class="rec-x" data-act="del" data-id="${esc(p.id)}" aria-label="지우기">✕</button></li>`).join('')}</ul></div>`
        : '<div class="rec-empty">종목을 고르면 지난 기록이 보여요</div>'}</div></div>`;
    const keepForm = () => ({
      name: body.querySelector('[name=name]').value, value: body.querySelector('[name=value]').value,
      date: body.querySelector('[name=date]').value || today(), unit: f.unit, better: f.better,
    });
    body.onclick = async e => {
      const it = e.target.closest('.rec-item');
      if (it) { prPrefill = keepForm(); sel.pr = it.dataset.name; prCheer = ''; return tabPR(); }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'unit') { prPrefill = { ...keepForm(), unit: b.dataset.u }; return tabPR(); }
      if (a === 'better') { prPrefill = { ...keepForm(), better: b.dataset.b }; return tabPR(); }
      if (a === 'back') { prPrefill = keepForm(); sel.pr = null; return tabPR(); }
      if (a === 'del') {
        if (!(await confirmBox('이 기록을 지울까요?'))) return;
        await setKV('prs', prs.filter(p => p.id !== b.dataset.id)); prPrefill = keepForm(); return tabPR();
      }
      if (a === 'add') {
        const k = keepForm(), v = Number(k.value);
        if (!k.name.trim() || !(v > 0)) { prPrefill = k; prCheer = ''; alert('종목과 값을 넣어 주세요'); return; }
        const rec = { id: newId(), name: k.name.trim(), value: v, unit: k.unit, better: k.unit === '초' ? k.better : 'high', date: k.date };
        const same = prs.filter(p => p.name === rec.name && p.unit === rec.unit);
        const top = same.length ? same.reduce((a2, b2) => isBetter(b2.value, a2.value, rec.better) ? b2 : a2) : null;
        prCheer = !top ? `첫 기록이에요! ${rec.name} ${fmtPR(rec)}` : isBetter(rec.value, top.value, rec.better) ? '새 최고 기록이에요! 🎉' : '';
        await setKV('prs', [...prs, rec]);
        if (wide()) sel.pr = rec.name; // 좁은 화면은 축하 띠가 보이게 목록에 머묾
        prPrefill = { name: '', value: '', unit: rec.unit, better: rec.better, date: today() };
        return tabPR();
      }
    };
  }

  // ── 3. 계산기 ──
  function tabCalc() {
    if (!calc.have) calc.have = { kg: [...KG_PLATES], lb: [...LB_PLATES] };
    body.innerHTML = `<div class="rec-cols">
      <div class="rec-card" id="rec-c1"><h3>1RM 추정</h3>
        <div class="rec-grid2"><label><span class="rec-lab">무게(kg)</span><input class="rec-in" data-c="w" type="number" inputmode="decimal" value="${esc(calc.w)}"></label>
        <label><span class="rec-lab">횟수</span><input class="rec-in" data-c="r" type="number" inputmode="numeric" value="${esc(calc.r)}"></label></div>
        <div class="out"></div></div>
      <div class="rec-card" id="rec-c2"><h3>% 무게표</h3>
        <div class="rec-chips"><input class="rec-in short" data-c="orm" type="number" inputmode="decimal" placeholder="1RM" value="${esc(calc.orm)}">
        ${['kg', 'lb'].map(u => `<button type="button" class="rec-chip${calc.ormUnit === u ? ' on' : ''}" data-act="ormu" data-u="${u}">${u}</button>`).join('')}</div>
        <div class="out"></div></div>
      <div class="rec-card" id="rec-c3"><h3>원판 계산기</h3>
        <div class="rec-chips">${['kg', 'lb'].map(u => `<button type="button" class="rec-chip${calc.unit === u ? ' on' : ''}" data-act="unit" data-u="${u}">${u}</button>`).join('')}</div>
        <label><span class="rec-lab">목표 총무게(${calc.unit})</span><input class="rec-in" data-c="tgt" type="number" inputmode="decimal" value="${esc(calc.tgt)}"></label>
        <span class="rec-lab">바 무게</span>
        <div class="rec-chips">${(calc.unit === 'kg' ? [20, 15, 10] : [45, 35, 25]).map(b => `<button type="button" class="rec-chip${calc.bar === b ? ' on' : ''}" data-act="bar" data-b="${b}">${b}${calc.unit}</button>`).join('')}
          <button type="button" class="rec-chip${calc.bar === 'c' ? ' on' : ''}" data-act="bar" data-b="c">직접</button>
          ${calc.bar === 'c' ? `<input class="rec-in short" data-c="barC" type="number" inputmode="decimal" placeholder="${calc.unit}" value="${esc(calc.barC)}">` : ''}</div>
        <span class="rec-lab">가진 원판 (눌러서 빼기·넣기)</span>
        <div class="rec-chips">${(calc.unit === 'kg' ? KG_PLATES : LB_PLATES).map(p => `<button type="button" class="rec-chip${calc.have[calc.unit].includes(p) ? ' on' : ' off'}" data-act="have" data-p="${p}">${fmtNum(p)}</button>`).join('')}</div>
        <div class="out"></div></div>
      <div class="rec-card" id="rec-c4"><h3>단위 바꾸기</h3>
        <div class="rec-grid2"><label><span class="rec-lab">kg</span><input class="rec-in" data-c="cKg" type="number" inputmode="decimal" value="${esc(calc.cKg)}"></label>
        <label><span class="rec-lab">lb</span><input class="rec-in" data-c="cLb" type="number" inputmode="decimal" value="${esc(calc.cLb)}"></label></div>
        <p class="rec-small">1 lb = 0.45359237 kg</p></div></div>`;
    const out = id => body.querySelector(`#${id} .out`);
    const draw1 = () => {
      const res = oneRM(calc.w, calc.r);
      out('rec-c1').innerHTML = res ? `<div class="rec-result"><div class="rec-big">${fmtNum(res.value)}kg</div>
        <div class="rec-dim">추정치예요${calc.r > 1 ? ` · Epley ${fmtNum(res.epley)} · Brzycki ${res.brzycki == null ? '—' : fmtNum(res.brzycki)}` : ''}</div>
        ${res.note ? `<div style="color:var(--last);margin-top:4px">${res.note}</div>` : ''}</div>
        <button type="button" class="rec-btn ghost" data-act="toPct" data-v="${res.value}">% 무게표로 이어 쓰기</button>` : '<p class="rec-small">무게와 횟수를 넣으면 한 번에 들 수 있는 무게를 추정해요</p>';
    };
    const draw2 = () => {
      const v = Number(calc.orm);
      if (!(v > 0)) { out('rec-c2').innerHTML = '<p class="rec-small">1RM을 넣으면 50~100% 무게가 나와요</p>'; return; }
      const u = calc.ormUnit;
      out('rec-c2').innerHTML = `<table class="rec-table"><tr><th>%</th><th>무게</th><th>원판 단위(${u === 'kg' ? '2.5kg' : '5lb'})</th></tr>
        ${percentTable(v, u).reverse().map(r => `<tr class="${r.pct === 80 ? 'hl' : ''}"><td>${r.pct}%</td><td>${fmtNum(r1(r.raw))}${u}</td><td>${fmtNum(r.rounded)}${u}</td></tr>`).join('')}</table>`;
    };
    const draw3 = () => {
      const u = calc.unit, bar = calc.bar === 'c' ? Number(calc.barC) || 0 : calc.bar;
      if (!(Number(calc.tgt) > 0)) { out('rec-c3').innerHTML = '<p class="rec-small">목표 무게를 넣으면 한쪽에 끼울 원판을 알려 줘요</p>'; return; }
      const res = platesPerSide(calc.tgt, bar, calc.have[u]);
      if (res.error) { out('rec-c3').innerHTML = `<p style="color:var(--bad)">${res.error}</p>`; return; }
      const max = u === 'kg' ? 25 : 45;
      const pl = res.plates.map(p => `<div class="plate" style="height:${Math.round(40 + 60 * Math.min(1, p / max))}px;background:${plateColorVar(p, u)}">${fmtNum(p)}</div>`).join('');
      out('rec-c3').innerHTML = `<div class="rec-result">
        <div class="rec-big">한쪽: ${res.plates.length ? res.plates.map(fmtNum).join(' + ') : '원판 없음'}</div>
        ${res.exact ? `<div class="rec-dim">총 ${fmtNum(res.total)}${u} = 바 ${fmtNum(bar)} + 한쪽 ${fmtNum((res.total - bar) / 2)}×2</div>`
          : `<div style="color:var(--last)">딱 맞지 않아요 · 가장 가까운 무게 ${fmtNum(res.nearest)}${u}</div><div class="rec-dim">(만들 수 있는 무게: ${fmtNum(res.lower)} 또는 ${fmtNum(res.upper)}${u})</div>`}
        <div class="rec-bar" aria-label="바벨 한쪽 그림"><div class="shaft" style="width:40px"></div><div class="sleeve"></div>${pl}<div class="end"></div></div></div>`;
    };
    const drawAll = () => { draw1(); draw2(); draw3(); };
    drawAll();
    body.oninput = e => {
      const c = e.target.dataset.c; if (!c) return;
      calc[c] = e.target.value;
      if (c === 'w' || c === 'r') draw1();
      else if (c === 'orm') draw2();
      else if (c === 'tgt' || c === 'barC') draw3();
      else if (c === 'cKg') { const v = Number(calc.cKg); calc.cLb = calc.cKg === '' ? '' : String(Math.round(kgToLb(v) * 100) / 100); body.querySelector('[data-c=cLb]').value = calc.cLb; }
      else if (c === 'cLb') { const v = Number(calc.cLb); calc.cKg = calc.cLb === '' ? '' : String(Math.round(lbToKg(v) * 100) / 100); body.querySelector('[data-c=cKg]').value = calc.cKg; }
    };
    body.onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'toPct') { calc.orm = b.dataset.v; calc.ormUnit = 'kg'; tabCalc(); body.querySelector('#rec-c2').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (a === 'ormu') calc.ormUnit = b.dataset.u;
      else if (a === 'unit') { if (calc.unit !== b.dataset.u) { calc.unit = b.dataset.u; calc.bar = calc.unit === 'kg' ? 20 : 45; } }
      else if (a === 'bar') calc.bar = b.dataset.b === 'c' ? 'c' : Number(b.dataset.b);
      else if (a === 'have') {
        const p = Number(b.dataset.p), h = calc.have[calc.unit];
        calc.have[calc.unit] = h.includes(p) ? h.filter(x => x !== p) : [...h, p];
      } else return;
      tabCalc();
    };
  }

  // ── 4. 무게 사진 (weigh.js) ──
  function tabWeigh() {
    body.innerHTML = `${badge('weigh') ? `<div class="rec-small"><span class="rec-badge">${badge('weigh')}</span> 시험판에서는 모두 열려 있어요</div>` : ''}<div class="rec-weigh-host"></div>`;
    weighCtl = mountWeigh(body.querySelector('.rec-weigh-host'), {
      onLog: ({ kg, name }) => openLogSheet(root, {
        title: `${name} 운동`, scoreType: 'load', score: { kg }, movements: [{ name, kg }],
      }),
      onPR: ({ kg, name }) => { prPrefill = { name, value: String(kg), unit: 'kg', better: 'high', date: today() }; prCheer = ''; show('pr'); },
    });
  }

  // ── 5. 기준 운동 ──
  async function tabBench() {
    const logs = (await listLogs()).filter(l => l.benchmark);
    const bestOf = b => {
      const rows = logs.filter(l => l.benchmark === b.id && l.scoreType === b.scoreType && hasScore(b.scoreType, l.score));
      return rows.length ? rows.reduce((x, y) => isBetter(scoreValue(b.scoreType, y.score), scoreValue(b.scoreType, x.score), b.better) ? y : x) : null;
    };
    const cur = BENCH.find(b => b.id === sel.bench);
    const list = BENCH.map(b => { const best = bestOf(b); return `<button type="button" class="rec-item${cur && cur.id === b.id ? ' sel' : ''}" data-id="${b.id}">
      <div class="grow"><div class="t">${b.name}</div><div class="d">${b.scoreType === 'time' ? (b.better === 'low' ? '시간 재기 · 빠를수록' : '버티기 · 길수록') : '최대 횟수'}</div></div>
      <div class="sc">${best ? esc(fmtScore(b.scoreType, best.score)) : '<span class="rec-dim" style="font-size:14px;font-weight:400">기록 없음</span>'}</div></button>`; }).join('');
    let detail = '<div class="rec-empty">기준 운동을 고르면 설명과 지난 기록이 보여요</div>';
    if (cur) {
      const best = bestOf(cur);
      const mine = logs.filter(l => l.benchmark === cur.id);
      detail = `<button type="button" class="rec-btn ghost rec-back" data-act="back">← 목록</button>
        <div class="rec-card"><h3>${cur.name}</h3><p>${cur.desc}</p>
        <div class="rec-chips"><button type="button" class="rec-btn" data-act="go">타이머로 시작</button>
          <button type="button" class="rec-btn ghost" data-act="rec">기록 넣기</button></div>
        ${best ? `<div class="rec-result"><div class="rec-dim">최고 기록</div><div class="rec-big">${esc(fmtScore(cur.scoreType, best.score))}</div><div class="rec-dim">${esc(best.date)}${best.rx === false ? ' · 줄여서' : ' · Rx'}</div></div>` : ''}
        <div class="rec-lab">지난 기록</div>
        ${mine.length ? `<ul class="rec-list rec-steps">${mine.map(l => `<li><span>${esc(l.date)}${l.rx === false ? ' <span class="rec-tag scl">줄여서</span>' : ''}</span><span>${esc(fmtScore(l.scoreType, l.score))}</span></li>`).join('')}</ul>` : '<p class="rec-small">아직 기록이 없어요</p>'}</div>`;
    }
    body.innerHTML = `<div class="rec-split rec-md${cur ? ' sel' : ''}"><div class="rec-master">
      <p class="rec-small">러스트 클리너가 만든 기준 운동이에요. 같은 조건으로 다시 해 보며 변화를 확인해요.</p>${list}</div>
      <div class="rec-detail">${detail}</div></div>`;
    body.onclick = async e => {
      const it = e.target.closest('.rec-item');
      if (it) { sel.bench = it.dataset.id; return tabBench(); }
      const b = e.target.closest('[data-act]'); if (!b || !cur && b.dataset.act !== 'back') return;
      if (b.dataset.act === 'back') { sel.bench = null; return tabBench(); }
      if (b.dataset.act === 'go') location.hash = `#/timer?preset=${cur.id}`;
      if (b.dataset.act === 'rec') await openLogSheet(root, { title: cur.name, scoreType: cur.scoreType, benchmark: cur.id, rx: true });
    };
  }

  // ── 6. 리더보드 ──
  async function tabBoard() {
    const board = await getKV('board', {});
    const b = BENCH.find(x => x.id === sel.board) || BENCH[0];
    const rows = rankRows((board[b.id] || []).filter(r => hasScore(b.scoreType, r.score)), b.scoreType, b.better);
    const isTime = b.scoreType === 'time';
    body.innerHTML = `<div class="rec-h">리더보드 <span class="rec-badge">코치</span></div>
      <div class="rec-chips">${BENCH.map(x => `<button type="button" class="rec-chip${x.id === b.id ? ' on' : ''}" data-act="pick" data-id="${x.id}">${x.name}</button>`).join('')}</div>
      <div class="rec-split"><div class="rec-card"><h3>점수 넣기</h3>
        <label><span class="rec-lab">이름</span><input class="rec-in" name="who" placeholder="회원 이름" autocomplete="off"></label>
        ${isTime ? `<div class="rec-grid2"><label><span class="rec-lab">분</span><input class="rec-in" name="min" type="number" inputmode="numeric" min="0"></label>
          <label><span class="rec-lab">초</span><input class="rec-in" name="sec" type="number" inputmode="numeric" min="0" max="59"></label></div>`
          : `<label><span class="rec-lab">횟수</span><input class="rec-in" name="reps" type="number" inputmode="numeric" min="0"></label>`}
        <div class="rec-chips"><button type="button" class="rec-chip on" data-act="rx" data-v="1">Rx</button><button type="button" class="rec-chip" data-act="rx" data-v="0">줄여서</button></div>
        <button type="button" class="rec-btn" data-act="add" style="width:100%">순위에 넣기</button>
        <p class="rec-small">${isTime ? (b.better === 'low' ? '시간이 짧을수록 위로 올라가요.' : '오래 버틸수록 위로 올라가요.') : '횟수가 많을수록 위로 올라가요.'} 이 폰 안에만 저장돼요.</p></div>
      <div>${rows.length ? rows.map((r, i) => `<div class="rec-item" style="cursor:default"><div class="rec-rank${i === 0 ? ' r1' : ''}">${i + 1}</div>
          <div class="grow"><div class="t">${esc(r.name)}</div><div class="d">${esc(r.date)}${r.rx === false ? ' <span class="rec-tag scl">줄여서</span>' : ''}</div></div>
          <div class="sc">${esc(fmtScore(b.scoreType, r.score))}</div><button type="button" class="rec-x" data-act="del" data-id="${esc(r.id)}" aria-label="지우기">✕</button></div>`).join('')
        : '<div class="rec-empty">아직 점수가 없어요</div>'}</div></div>`;
    let rx = true;
    body.onclick = async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const a = t.dataset.act;
      if (a === 'pick') { sel.board = t.dataset.id; return tabBoard(); }
      if (a === 'rx') { rx = t.dataset.v === '1'; body.querySelectorAll('[data-act=rx]').forEach(x => x.classList.toggle('on', x === t)); return; }
      if (a === 'del') {
        if (!(await confirmBox('이 점수를 지울까요?'))) return;
        board[b.id] = (board[b.id] || []).filter(r => r.id !== t.dataset.id); await setKV('board', board); return tabBoard();
      }
      if (a === 'add') {
        const q = n => body.querySelector(`[name=${n}]`);
        const who = q('who').value.trim();
        let score;
        if (isTime) { const m = Number(q('min').value) || 0, s = Number(q('sec').value) || 0; score = { sec: m * 60 + s }; }
        else score = q('reps').value === '' ? {} : { reps: Number(q('reps').value) };
        if (!who || !hasScore(b.scoreType, score)) { alert('이름과 점수를 넣어 주세요'); return; }
        board[b.id] = [...(board[b.id] || []), { id: newId(), name: who, score, rx, date: today() }];
        await setKV('board', board); return tabBoard();
      }
    };
  }

  // ── 7. 준비·정리 ──
  function tabWarm() {
    const card = (title, list, preset, label) => {
      const tot = list.reduce((a, x) => a + x[1], 0);
      return `<div class="rec-card"><h3>${title} <span class="rec-dim" style="font-size:15px;font-weight:400">· 약 ${Math.round(tot / 60)}분</span></h3>
        <ol class="rec-list rec-steps">${list.map(([n, s], i) => `<li><span>${i + 1}. ${n}</span><span>${s}초</span></li>`).join('')}</ol>
        <button type="button" class="rec-btn" data-preset="${preset}" style="width:100%;margin-top:12px">${label}</button></div>`;
    };
    body.innerHTML = `<div class="rec-split">${card('준비운동', WARMUP, 'warmup', '준비운동 타이머 시작')}${card('정리운동', COOLDOWN, 'cooldown', '정리운동 타이머 시작')}</div>
      <p class="rec-small">무리하지 말고 편한 범위에서 천천히 움직여요.</p>`;
    body.onclick = e => { const b = e.target.closest('[data-preset]'); if (b) location.hash = `#/timer?preset=${b.dataset.preset}`; };
  }

  show(tab);
  return { show, destroy() { if (weighCtl) weighCtl.destroy(); delete root._recRefresh; } };
}
