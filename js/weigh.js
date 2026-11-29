// 러스트 클리너 — 무게 계산 순수 함수 + 「무게 사진」 화면
// 이 파일은 store.js를 불러오지 않는다 → node에서 그대로 import 해서 시험할 수 있음.
// 사진은 기기 밖으로 보내지 않는다(캔버스에 그려서 색만 읽음).

// ───────────── 순수 함수 영역 (DOM 없음) ─────────────

export const LB = 0.45359237; // 1 lb = 0.45359237 kg
export const kgToLb = kg => kg / LB;
export const lbToKg = lb => lb * LB;
export const r1 = x => Math.round(x * 10) / 10;           // 소수 첫째 자리
export const fmtNum = x => {                                // 12.50 → 12.5, 20.0 → 20
  const v = Math.round(x * 100) / 100;
  return String(v);
};

// 1RM 추정: Epley w*(1+r/30), Brzycki w*36/(37-r) 평균. r=1이면 그 무게.
export function oneRM(w, r) {
  w = Number(w); r = Math.round(Number(r));
  if (!(w > 0) || !(r >= 1)) return null;
  if (r === 1) return { value: r1(w), epley: w, brzycki: w, note: '' };
  const epley = w * (1 + r / 30);
  const brzycki = r < 37 ? w * 36 / (37 - r) : null;
  const value = brzycki == null ? epley : (epley + brzycki) / 2;
  return { value: r1(value), epley: r1(epley), brzycki: brzycki == null ? null : r1(brzycki), note: r > 12 ? '12회 이하일 때 더 정확해요' : '' };
}

// 원판 단위로 반올림
export function roundToStep(x, step) { return Math.round(x / step) * step; }

// % 무게표: 50~100% 5% 단위
export function percentTable(orm, unit = 'kg') {
  const step = unit === 'lb' ? 5 : 2.5;
  const rows = [];
  for (let p = 50; p <= 100; p += 5) rows.push({ pct: p, raw: orm * p / 100, rounded: roundToStep(orm * p / 100, step) });
  return rows;
}

export const KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
export const LB_PLATES = [45, 35, 25, 10, 5, 2.5];

// 한쪽 원판 욕심쟁이 방식(정수 0.01 단위로 계산해 소수 오차 없앰)
function greedy(remC, platesC) {
  const out = [];
  for (const p of platesC) while (remC >= p) { out.push(p); remC -= p; }
  return { out, left: remC };
}
// target 총무게, bar 바 무게, plates 가진 원판 → 한쪽 원판 목록
export function platesPerSide(target, bar, plates) {
  target = Number(target); bar = Number(bar);
  const ps = [...new Set(plates.map(Number).filter(p => p > 0))].sort((a, b) => b - a);
  if (!(target > 0) || !(bar >= 0)) return { error: '목표 무게를 넣어 주세요' };
  if (target < bar) return { error: '목표가 바 무게보다 가벼워요' };
  if (!ps.length) return { error: '가진 원판을 하나 이상 골라 주세요' };
  const C = x => Math.round(x * 100);
  const pc = ps.map(C), small = pc[pc.length - 1];
  const remC = Math.floor((C(target) - C(bar)) / 2);
  const lo = greedy(remC, pc);
  const loSum = remC - lo.left;
  const lower = { plates: lo.out.map(x => x / 100), total: (C(bar) + 2 * loSum) / 100 };
  if (lo.left === 0 && (C(target) - C(bar)) % 2 === 0) return { ...lower, exact: true };
  // 위쪽 후보: 가장 작은 원판 하나를 더한 무게
  let upPlates = greedy(loSum + small, pc);
  const up = upPlates.left === 0 ? upPlates.out : [...lo.out, small].sort((a, b) => b - a);
  const upper = { plates: up.map(x => x / 100), total: (C(bar) + 2 * (loSum + small)) / 100 };
  const pick = (target - lower.total) <= (upper.total - target) ? lower : upper;
  return { ...pick, exact: false, nearest: pick.total, lower: lower.total, upper: upper.total };
}

// 원판 그림 색(국제 색 규격). CSS 변수만 사용.
export function plateColorVar(kg, unit = 'kg') {
  const m = unit === 'lb' ? { 55: '--bad', 45: '--rest', 35: '--ph-hold', 25: '--go', 10: '--text' }
    : { 25: '--bad', 20: '--rest', 15: '--ph-hold', 10: '--go', 5: '--text' };
  return `var(${m[kg] || '--dim'})`;
}

export function rgbToHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: mx ? d / mx : 0, v: mx };
}

// 색 → 원판 추정. 검정·회색·애매한 색은 null (숫자 고르기로)
export function guessPlate(rgb) {
  const { h, s, v } = rgbToHsv(rgb);
  if (v < 0.22) return null;                                   // 검정
  if (s < 0.2) return v > 0.72 ? { kg: 5, colorName: '흰색' } : null; // 흰색 / 회색
  if (s < 0.3 && v < 0.45) return null;                        // 칙칙한 어두운 색
  if (h < 18 || h >= 335) return { kg: 25, colorName: '빨강' };
  if (h >= 38 && h < 70) return { kg: 15, colorName: '노랑' };
  if (h >= 75 && h < 170) return { kg: 10, colorName: '초록' };
  if (h >= 180 && h < 260) return { kg: 20, colorName: '파랑' };
  return null; // 주황·청록·보라 등 경계색
}

// 바벨 총무게 문장
export function barbellTotal(bar, sidePlates, collar = 0) {
  const side = sidePlates.reduce((a, b) => a + b, 0);
  const total = bar + side * 2 + collar * 2;
  let s = `바 ${fmtNum(bar)}`;
  if (sidePlates.length) s += ` + (${sidePlates.map(fmtNum).join('+')})×2`;
  if (collar) s += ` + 고정쇠 ${fmtNum(collar)}×2`;
  return { total: Math.round(total * 100) / 100, text: s };
}

// ───────────── 화면 영역 (브라우저에서만 호출) ─────────────

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NUMS = [25, 20, 15, 10, 5, 2.5, 1.25];

// el: 그릴 곳, onLog({kg, title, name}), onPR({kg, name})
export function mountWeigh(el, { onLog, onPR } = {}) {
  const st = {
    kind: 'barbell', img: null, url: null,
    taps: [],            // 바벨: {x,y,kg,colorName,manual} / 머신 칸: {x,y}
    fixIdx: null,        // 고치는 중인 번호
    bar: 20, barCustom: '', collar: 0,
    db: { num: '', unit: 'kg', hands: 2 },
    mc: { mode: 'stack', per: 5, base: 0, pin: '' },
  };
  el.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'rec-weigh';
  el.appendChild(box);

  const fileCam = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  fileCam.setAttribute('capture', 'environment');
  const fileAlb = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  [fileCam, fileAlb].forEach(f => { el.appendChild(f); f.onchange = () => { if (f.files[0]) loadFile(f.files[0]); f.value = ''; }; });

  const canvas = document.createElement('canvas');
  canvas.className = 'rec-wcanvas';
  canvas.addEventListener('click', onTap);

  function loadFile(file) {
    if (st.url) URL.revokeObjectURL(st.url);
    st.url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const max = 1400, k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      canvas.width = Math.round(im.naturalWidth * k); canvas.height = Math.round(im.naturalHeight * k);
      st.img = im; st.taps = []; st.fixIdx = null; render();
    };
    im.onerror = () => alert('사진을 열 수 없어요. 다른 사진을 골라 주세요.');
    im.src = st.url;
  }

  function paint() {
    if (!st.img) return;
    const c = canvas.getContext('2d');
    c.drawImage(st.img, 0, 0, canvas.width, canvas.height);
    if (st.kind === 'dumbbell' || (st.kind === 'machine' && st.mc.mode === 'pin')) return;
    const rad = Math.max(12, canvas.width / 40);
    st.taps.forEach((t, i) => {
      c.beginPath(); c.arc(t.x, t.y, rad, 0, Math.PI * 2);
      c.fillStyle = 'rgba(0,0,0,.65)'; c.fill();
      c.lineWidth = rad / 5; c.strokeStyle = '#fff'; c.stroke();
      c.fillStyle = '#fff'; c.font = `bold ${Math.round(rad * 1.1)}px sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), t.x, t.y + 1);
    });
  }

  function avgColor(x, y) {
    const c = canvas.getContext('2d');
    c.drawImage(st.img, 0, 0, canvas.width, canvas.height); // 번호 동그라미 없이 원본 색 읽기
    const x0 = Math.max(0, Math.round(x) - 4), y0 = Math.max(0, Math.round(y) - 4);
    const w = Math.min(9, canvas.width - x0), hgt = Math.min(9, canvas.height - y0);
    const d = c.getImageData(x0, y0, w, hgt).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return { r: r / n, g: g / n, b: b / n };
  }

  function onTap(e) {
    if (!st.img) return;
    if (st.kind === 'dumbbell' || (st.kind === 'machine' && st.mc.mode === 'pin')) return;
    const rc = canvas.getBoundingClientRect();
    const x = (e.clientX - rc.left) * canvas.width / rc.width, y = (e.clientY - rc.top) * canvas.height / rc.height;
    if (st.kind === 'barbell') {
      const g = guessPlate(avgColor(x, y));
      st.taps.push(g ? { x, y, kg: g.kg, colorName: g.colorName, manual: false } : { x, y, kg: null, colorName: '', manual: true });
      st.fixIdx = g ? null : st.taps.length - 1;
    } else st.taps.push({ x, y });
    render();
  }

  const chip = (on, act, label, extra = '') => `<button type="button" class="rec-chip${on ? ' on' : ''}" data-act="${act}" ${extra}>${label}</button>`;

  function barbellHTML() {
    const bar = st.bar === 'custom' ? Number(st.barCustom) || 0 : st.bar;
    const ok = st.taps.filter(t => t.kg != null).map(t => t.kg);
    const res = barbellTotal(bar, ok, st.collar);
    const list = st.taps.map((t, i) => `<li class="rec-row"><span>${i + 1}. ${t.kg == null ? '숫자를 골라 주세요' : `${fmtNum(t.kg)}kg${t.colorName ? `(${t.colorName})` : ''}`}</span>
      <button type="button" class="rec-btn sm" data-act="fix" data-i="${i}">고치기</button></li>`).join('');
    const picker = st.fixIdx != null ? `<div class="rec-card rec-pick"><div class="rec-dim">${st.fixIdx + 1}번 원판 숫자 고르기</div>
      <div class="rec-chips">${NUMS.map(n => chip(false, 'num', fmtNum(n), `data-n="${n}"`)).join('')}${chip(false, 'numc', '직접')}</div></div>` : '';
    return `<p class="rec-hint">한쪽 원판을 <b>안쪽부터</b> 하나씩 탭하세요</p>
      ${picker}
      <ol class="rec-list plain">${list}</ol>
      ${st.taps.length ? `<div class="rec-chips">${chip(false, 'undo', '마지막 지우기')}${chip(false, 'clear', '모두 지우기')}</div>` : ''}
      <div class="rec-lab">바 무게</div>
      <div class="rec-chips">${[20, 15, 10].map(b => chip(st.bar === b, 'bar', b + 'kg', `data-b="${b}"`)).join('')}${chip(st.bar === 'custom', 'bar', '직접', 'data-b="custom"')}
      ${st.bar === 'custom' ? `<input class="rec-in short" type="number" inputmode="decimal" data-f="barCustom" value="${esc(st.barCustom)}" placeholder="kg">` : ''}</div>
      <div class="rec-lab">고정쇠(칼라)</div>
      <div class="rec-chips">${chip(st.collar === 0, 'collar', '없음', 'data-c="0"')}${chip(st.collar === 2.5, 'collar', '2.5kg×2', 'data-c="2.5"')}</div>
      <div class="rec-result"><div class="rec-big">총 ${fmtNum(res.total)}kg</div><div class="rec-dim">= ${res.text}</div></div>
      <p class="rec-small">양쪽 원판이 같다고 보고 계산해요. 검정·회색 원판이나 작은 원판은 숫자를 직접 골라 주세요.</p>
      ${resultBtns(res.total, '바벨')}`;
  }

  function dumbbellHTML() {
    const n = Number(st.db.num) || 0, kg = st.db.unit === 'kg' ? n : lbToKg(n);
    const tot = kg * st.db.hands;
    return `<p class="rec-hint">손잡이 옆 숫자를 보고 넣어 주세요</p>
      <div class="rec-chips"><input class="rec-in short" type="number" inputmode="decimal" data-f="dbnum" value="${esc(st.db.num)}" placeholder="숫자">
      ${chip(st.db.unit === 'kg', 'dbunit', 'kg', 'data-u="kg"')}${chip(st.db.unit === 'lb', 'dbunit', 'lb', 'data-u="lb"')}</div>
      <div class="rec-chips">${chip(st.db.hands === 1, 'hands', '한 손', 'data-h="1"')}${chip(st.db.hands === 2, 'hands', '양손', 'data-h="2"')}</div>
      <div class="rec-result"><div class="rec-big">총 ${fmtNum(r1(tot))}kg</div><div class="rec-dim">= ${fmtNum(r1(kgToLb(tot)))}lb · 한 개 ${fmtNum(r1(kg))}kg × ${st.db.hands}</div></div>
      ${resultBtns(r1(tot), '덤벨')}`;
  }

  function machineHTML() {
    const per = Number(st.mc.per) || 0, base = Number(st.mc.base) || 0;
    const n = st.mc.mode === 'stack' ? st.taps.length : (Number(st.mc.pin) || 0);
    const tot = n * per + base;
    const body = st.mc.mode === 'stack'
      ? `<p class="rec-hint">사진 위 무게판을 맨 위부터 핀 꽂은 칸까지 하나씩 탭하세요 (탭 수 = 칸 수)</p>
         ${st.taps.length ? `<div class="rec-chips">${chip(false, 'undo', '마지막 지우기')}${chip(false, 'clear', '모두 지우기')}</div>` : ''}`
      : `<div class="rec-lab">핀 번호</div><input class="rec-in short" type="number" inputmode="numeric" data-f="pin" value="${esc(st.mc.pin)}" placeholder="번호">`;
    return `<div class="rec-chips">${chip(st.mc.mode === 'stack', 'mcmode', '무게판 칸 세기', 'data-m="stack"')}${chip(st.mc.mode === 'pin', 'mcmode', '핀 번호', 'data-m="pin"')}</div>
      ${body}
      <div class="rec-grid2"><label><span class="rec-lab">칸당 무게(kg)</span><input class="rec-in" type="number" inputmode="decimal" data-f="per" value="${esc(st.mc.per)}"></label>
      <label><span class="rec-lab">기본 무게(kg)</span><input class="rec-in" type="number" inputmode="decimal" data-f="base" value="${esc(st.mc.base)}"></label></div>
      <div class="rec-result"><div class="rec-big">${n}칸 × ${fmtNum(per)}kg = ${fmtNum(n * per)}kg</div>
      ${base ? `<div class="rec-dim">기본 ${fmtNum(base)}kg 더해서 총 ${fmtNum(tot)}kg</div>` : ''}</div>
      ${resultBtns(tot, '머신')}`;
  }

  const resultBtns = (kg, name) => `<div class="rec-chips rec-actions">
    <button type="button" class="rec-btn" data-act="log" data-kg="${kg}" data-name="${name}" ${kg > 0 ? '' : 'disabled'}>일지에 넣기</button>
    <button type="button" class="rec-btn" data-act="pr" data-kg="${kg}" data-name="${name}" ${kg > 0 ? '' : 'disabled'}>최고 기록에 넣기</button></div>`;

  function render() {
    const kinds = [['barbell', '바벨'], ['dumbbell', '덤벨'], ['machine', '머신']];
    box.innerHTML = `<div class="rec-split">
      <div class="rec-col">
        <div class="rec-chips"><button type="button" class="rec-btn" data-act="cam">📷 사진 찍기</button><button type="button" class="rec-btn ghost" data-act="alb">앨범에서 고르기</button></div>
        <p class="rec-small">사진은 이 기기 밖으로 보내지 않아요.</p>
        <div class="rec-chips">${kinds.map(([k, l]) => chip(st.kind === k, 'kind', l, `data-k="${k}"`)).join('')}</div>
        <div class="rec-wphoto">${st.img ? '' : '<div class="rec-empty">사진을 찍거나 골라 주세요</div>'}</div>
      </div>
      <div class="rec-col">${st.kind === 'barbell' ? barbellHTML() : st.kind === 'dumbbell' ? dumbbellHTML() : machineHTML()}
        <p class="rec-foot">사진만 보고 자동으로 무게를 알아내는 기능은 서버 연결(2단계)에서 열려요</p></div></div>`;
    if (st.img) { box.querySelector('.rec-wphoto').appendChild(canvas); paint(); }
  }

  box.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'cam') return fileCam.click();
    if (a === 'alb') return fileAlb.click();
    if (a === 'kind') { st.kind = b.dataset.k; st.taps = []; st.fixIdx = null; }
    else if (a === 'fix') st.fixIdx = Number(b.dataset.i);
    else if (a === 'num' && st.fixIdx != null) { Object.assign(st.taps[st.fixIdx], { kg: Number(b.dataset.n), colorName: '', manual: true }); st.fixIdx = null; }
    else if (a === 'numc' && st.fixIdx != null) {
      const v = parseFloat(prompt('원판 무게(kg)를 넣어 주세요', '') || '');
      if (v > 0) { Object.assign(st.taps[st.fixIdx], { kg: v, colorName: '', manual: true }); st.fixIdx = null; }
    }
    else if (a === 'undo') { st.taps.pop(); st.fixIdx = null; }
    else if (a === 'clear') { st.taps = []; st.fixIdx = null; }
    else if (a === 'bar') st.bar = b.dataset.b === 'custom' ? 'custom' : Number(b.dataset.b);
    else if (a === 'collar') st.collar = Number(b.dataset.c);
    else if (a === 'dbunit') st.db.unit = b.dataset.u;
    else if (a === 'hands') st.db.hands = Number(b.dataset.h);
    else if (a === 'mcmode') { st.mc.mode = b.dataset.m; st.taps = []; }
    else if (a === 'log') return onLog && onLog({ kg: Number(b.dataset.kg), name: b.dataset.name });
    else if (a === 'pr') return onPR && onPR({ kg: Number(b.dataset.kg), name: b.dataset.name });
    else return;
    render();
  });
  // 입력칸: 칠 때마다 상태만 바꾸고 결과 부분만 새로 그림 → 포커스·다음 탭 유지
  box.addEventListener('input', e => {
    const f = e.target.dataset.f; if (!f) return;
    const v = e.target.value;
    if (f === 'barCustom') st.barCustom = v;
    else if (f === 'dbnum') st.db.num = v;
    else if (f === 'pin') st.mc.pin = v;
    else if (f === 'per') st.mc.per = v;
    else if (f === 'base') st.mc.base = v;
    const tmp = document.createElement('div');
    tmp.innerHTML = st.kind === 'barbell' ? barbellHTML() : st.kind === 'dumbbell' ? dumbbellHTML() : machineHTML();
    ['.rec-result', '.rec-actions'].forEach(sel => {
      const o = box.querySelector(sel), n = tmp.querySelector(sel);
      if (o && n) o.replaceWith(n);
    });
  });
  render();
  return { destroy() { if (st.url) URL.revokeObjectURL(st.url); } };
}
