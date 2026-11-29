// 러스트 클리너 — 그리기 레이어 (선 · 각도 · 몸 일직선 · 펜 · 메모)
// 좌표는 영상이 실제로 보이는 영역(object-fit contain 여백 제외) 기준 0..1 비율로 저장한다.
// 모양: {type, p:[{x,y}...] | p:{x,y}, t: 영상 시각(초), by:'member'|'coach', text?}

const NS = 'http://www.w3.org/2000/svg';
const HANDLE_R = 14;   // 손잡이 반지름(지름 28px)
const HIT_R = 26;      // 손가락 닿는 반경
const COACH_TOOLS = ['pen', 'text'];

let styleInjected = false;
function injectStyle() {
  if (styleInjected || document.getElementById('dr-style')) { styleInjected = true; return; }
  styleInjected = true;
  const s = document.createElement('style');
  s.id = 'dr-style';
  s.textContent = `
.dr-host{position:relative}
.dr-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;touch-action:none;z-index:3;
  -webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.dr-svg.dr-pass{pointer-events:none}
.dr-guide{position:absolute;left:8px;right:8px;top:8px;z-index:4;display:flex;flex-direction:column;gap:6px;align-items:flex-start;pointer-events:none}
.dr-chip{background:rgba(22,22,22,.85);color:var(--text);border:1px solid var(--line);border-radius:999px;
  padding:7px 12px;font-size:16px;line-height:1.35;max-width:100%;font-family:var(--font)}
.dr-chip b{color:var(--accent)}
.dr-chip .dr-ok{color:var(--go)} .dr-chip .dr-mid{color:var(--last)} .dr-chip .dr-bad{color:var(--bad)}
.dr-bar{display:flex;gap:6px;flex-wrap:nowrap;overflow-x:auto;padding:8px 0;align-items:center;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.dr-bar::-webkit-scrollbar{display:none}
.dr-bar button{flex:0 0 auto;height:44px;min-height:44px;min-width:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line);
  background:var(--panel2);color:var(--text);font-family:var(--font);font-size:16px;font-weight:600;cursor:pointer;white-space:nowrap}
.dr-bar button.on{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.dr-bar .dr-sp{flex:1 1 0;min-width:4px}
.dr-loupe{position:absolute;width:110px;height:110px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.6);
  z-index:5;pointer-events:none;display:none;overflow:hidden;background:#000}
.dr-loupe canvas{width:100%;height:100%;display:block}
.dr-loupe::after{content:'';position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border:2px solid var(--accent);border-radius:50%}
.dr-memo{position:absolute;left:8px;right:8px;bottom:8px;z-index:6;display:flex;gap:6px;background:rgba(22,22,22,.92);
  border:1px solid var(--line);border-radius:var(--r);padding:6px}
.dr-memo[hidden]{display:none}
.dr-memo input{flex:1;min-width:0;min-height:44px;font-size:16px;font-family:var(--font);background:var(--panel);color:var(--text);
  border:1px solid var(--line);border-radius:10px;padding:0 10px}
.dr-memo button{min-height:44px;min-width:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);
  color:var(--text);font-family:var(--font);font-size:16px;font-weight:600}
.dr-memo button.dr-save{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
`;
  document.head.appendChild(s);
}

function clone(o) { return JSON.parse(JSON.stringify(o)); }

// 비율 좌표 → 화면 비율이 같은 좌표 (aspect = 가로/세로)
const sq = (p, aspect) => ({ x: p.x * aspect, y: p.y });

// 세 점 각도(가운데 b가 꼭짓점), 0~180도. aspect를 주면 비율 좌표를 실제 모양대로 계산.
export function angleDeg(a, b, c, aspect = 1) {
  const A = sq(a, aspect), B = sq(b, aspect), C = sq(c, aspect);
  const v1x = A.x - B.x, v1y = A.y - B.y, v2x = C.x - B.x, v2y = C.y - B.y;
  const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
  if (l1 < 1e-9 || l2 < 1e-9) return NaN;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
  return Math.acos(cos) * 180 / Math.PI;
}

// 몸 일직선 판정: a=어깨, b=엉덩이, c=발목 (y는 아래 방향).
// 엉덩이가 어깨–발목 선에서 벗어난 거리 ÷ 어깨–발목 길이 × 100.
export function judgeBodyLine(a, b, c, aspect = 1) {
  const A = sq(a, aspect), B = sq(b, aspect), C = sq(c, aspect);
  const dx = C.x - A.x, dy = C.y - A.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-9) return { devPct: 0, verdict: '일직선이에요', dir: 0 };
  const u = ((B.x - A.x) * dx + (B.y - A.y) * dy) / (L * L);
  const px = A.x + u * dx, py = A.y + u * dy;          // 선 위에서 엉덩이와 가장 가까운 점
  const dist = Math.hypot(B.x - px, B.y - py);
  const devPct = Math.round(dist / L * 1000) / 10;      // 소수 한 자리
  // 화면 기준 위(y 작음)면 솟음, 아래면 처짐
  const up = B.y < py;
  let verdict;
  if (devPct < 3) verdict = '일직선이에요';
  else if (devPct < 8) verdict = up ? '엉덩이가 조금 솟았어요' : '엉덩이가 조금 처졌어요';
  else verdict = up ? '엉덩이가 많이 솟았어요' : '엉덩이가 많이 처졌어요';
  return { devPct, verdict, dir: devPct < 3 ? 0 : (up ? 1 : -1) };
}

// 판정 → 색 변수
function verdictColor(j) {
  if (!j || j.devPct < 3) return 'var(--go)';
  if (j.devPct < 8) return 'var(--last)';
  return 'var(--bad)';
}
function verdictCls(j) {
  if (!j || j.devPct < 3) return 'dr-ok';
  return j.devPct < 8 ? 'dr-mid' : 'dr-bad';
}

export function createDrawLayer(container, video, { shapes = [], mode = 'member', onChange } = {}) {
  injectStyle();
  const isCoach = mode === 'coach';
  container.classList.add('dr-host');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';

  let tool = 'none';
  let list = clone(shapes || []);
  const history = [];
  let pending = null;   // 그리는 중인 모양
  let drag = null;      // 끄는 중인 손잡이
  let down = null;      // 누른 위치
  const uid = Math.random().toString(36).slice(2, 8);

  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('dr-svg', 'dr-pass');
  container.appendChild(svg);

  const guide = document.createElement('div');
  guide.className = 'dr-guide';
  container.appendChild(guide);

  const loupe = document.createElement('div');
  loupe.className = 'dr-loupe';
  const lc = document.createElement('canvas');
  lc.width = 220; lc.height = 220;
  loupe.appendChild(lc);
  container.appendChild(loupe);

  // 메모 입력 칸 (코치)
  const memo = document.createElement('form');
  memo.className = 'dr-memo';
  memo.hidden = true;
  memo.innerHTML = `<input type="text" maxlength="60" placeholder="메모를 적어 주세요" enterkeyhint="done">
    <button type="submit" class="dr-save">넣기</button><button type="button" class="dr-cancel">취소</button>`;
  container.appendChild(memo);
  const memoIn = memo.querySelector('input');
  let memoAt = null;

  // 도구 바: 영상 아래 한 줄
  const bar = document.createElement('div');
  bar.className = 'dr-bar';
  bar.innerHTML = `
    <button type="button" data-m="line">선</button>
    <button type="button" data-m="angle">각도</button>
    <button type="button" data-m="body">몸 일직선</button>
    ${isCoach ? '<button type="button" data-m="pen">펜</button><button type="button" data-m="text">메모</button>' : ''}
    <span class="dr-sp"></span>
    <button type="button" data-a="undo" aria-label="되돌리기">↶</button>
    <button type="button" data-a="clear">모두 지우기</button>`;
  container.insertAdjacentElement('afterend', bar);

  // ── 좌표 변환: 영상이 실제로 보이는 영역 ──
  let R = { ox: 0, oy: 0, w: 1, h: 1 };
  function measure() {
    const cb = container.getBoundingClientRect();
    const vb = video.getBoundingClientRect();
    const vw = video.videoWidth || 0, vh = video.videoHeight || 0;
    let ox = vb.left - cb.left, oy = vb.top - cb.top, w = vb.width, h = vb.height;
    if (vw && vh && w && h) {
      const fit = getComputedStyle(video).objectFit || 'fill';
      if (fit === 'contain' || fit === 'scale-down' || fit === 'cover') {
        const s = fit === 'cover' ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh);
        const s2 = fit === 'scale-down' ? Math.min(1, s) : s;
        ox += (w - vw * s2) / 2; oy += (h - vh * s2) / 2;
        w = vw * s2; h = vh * s2;
      }
    }
    if (!w || !h) { ox = 0; oy = 0; w = cb.width || 1; h = cb.height || 1; }
    R = { ox, oy, w, h };
  }
  const aspect = () => R.w / R.h;
  const toScr = p => ({ x: R.ox + p.x * R.w, y: R.oy + p.y * R.h });
  const toRel = (cx, cy) => {
    const cb = container.getBoundingClientRect();
    return { x: (cx - cb.left - R.ox) / R.w, y: (cy - cb.top - R.oy) / R.h };
  };
  const r3 = v => Math.round(v * 10000) / 10000;
  const rel = (cx, cy) => { const p = toRel(cx, cy); return { x: r3(p.x), y: r3(p.y) }; };
  const nowT = () => {
    const t = Number(video.currentTime);
    return isFinite(t) ? Math.round(t * 1000) / 1000 : 0;
  };

  // ── 그리기 ──
  let layer = svg;
  function el(tag, attrs, parent = layer) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  }
  function seg(a, b, color = 'var(--accent)', w = 3, dash) {
    const A = toScr(a), B = toScr(b);
    const extra = dash ? { 'stroke-dasharray': dash } : {};
    el('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, stroke: 'rgba(0,0,0,.55)', 'stroke-width': w + 2, 'stroke-linecap': 'round', ...extra });
    el('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, 'stroke-width': w, 'stroke-linecap': 'round', style: `stroke:${color}`, ...extra });
  }
  // 큰 손잡이: 지름 28px 반투명 고리 + 가운데 작은 점
  function handle(p, color = 'var(--accent)') {
    const P = toScr(p);
    el('circle', { cx: P.x, cy: P.y, r: HANDLE_R, fill: 'rgba(0,0,0,.25)', 'stroke-width': 2, style: `stroke:${color}` });
    el('circle', { cx: P.x, cy: P.y, r: 3.5, fill: '#fff' });
  }
  function label(p, text, color = 'var(--accent)', dx = 18, dy = -18) {
    const P = toScr(p);
    // 화면 밖으로 나가지 않게 오른쪽 끝이면 왼쪽에
    const cw = container.clientWidth || 0;
    const anchor = cw && P.x + dx + text.length * 15 > cw ? 'end' : 'start';
    const t = el('text', {
      x: anchor === 'end' ? P.x - Math.abs(dx) : P.x + dx, y: P.y + dy, 'text-anchor': anchor,
      'font-size': 17, 'font-weight': 700, 'paint-order': 'stroke', stroke: 'rgba(0,0,0,.8)', 'stroke-width': 4,
      'stroke-linejoin': 'round', style: `fill:${color};font-family:var(--font)`,
    });
    t.textContent = text;
  }

  function render() {
    measure();
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    layer = svg;
    const defs = el('defs', {});
    const cp = el('clipPath', { id: 'dr-clip-' + uid }, defs);
    el('rect', { x: R.ox - HANDLE_R, y: R.oy - HANDLE_R, width: R.w + HANDLE_R * 2, height: R.h + HANDLE_R * 2 }, cp);
    layer = el('g', { 'clip-path': `url(#dr-clip-${uid})` }, svg);
    const all = pending ? [...list, pending] : list;
    for (const sh of all) drawShape(sh, sh === pending);
    layer = svg;
    renderGuide();
  }

  function drawShape(sh, isPending) {
    const asp = aspect();
    if (sh.type === 'line') {
      if (sh.p.length === 2) {
        seg(sh.p[0], sh.p[1]);
        // 수평선과 이루는 각
        const A = sq(sh.p[0], asp), B = sq(sh.p[1], asp);
        let d = Math.abs(Math.atan2(-(B.y - A.y), B.x - A.x) * 180 / Math.PI);
        if (d > 90) d = 180 - d;
        label(sh.p[1], `${Math.round(d)}°`);
      }
      sh.p.forEach(p => handle(p));
    } else if (sh.type === 'angle') {
      const p = sh.p;
      if (p.length >= 2) seg(p[0], p[1]);
      if (p.length === 3) {
        seg(p[1], p[2]);
        const d = angleDeg(p[0], p[1], p[2], asp);
        if (isFinite(d)) label(p[1], `${Math.round(d)}°`);
      }
      p.forEach(q => handle(q));
    } else if (sh.type === 'body') {
      const p = sh.p;
      if (p.length === 3) {
        const j = judgeBodyLine(p[0], p[1], p[2], asp);
        const col = verdictColor(j);
        seg(p[0], p[2], 'rgba(255,255,255,.85)', 2, '8 7');   // 어깨–발목 기준선
        seg(p[0], p[1], col, 4); seg(p[1], p[2], col, 4);
        label(p[1], j.devPct < 3 ? j.verdict : `${j.verdict} ${j.devPct}%`, col, 18, j.dir > 0 ? -22 : 30);
      } else if (p.length === 2) seg(p[0], p[1]);
      const names = ['어깨', '엉덩이', '발목'];
      p.forEach((q, i) => { handle(q); if (isPending) label(q, names[i], '#fff', 18, 6); });
    } else if (sh.type === 'pen') {
      if (sh.p.length < 2) { if (sh.p[0]) { const P = toScr(sh.p[0]); el('circle', { cx: P.x, cy: P.y, r: 3, style: 'fill:var(--accent)' }); } return; }
      const pts = sh.p.map(q => { const P = toScr(q); return `${P.x.toFixed(1)},${P.y.toFixed(1)}`; }).join(' ');
      el('polyline', { points: pts, fill: 'none', stroke: 'rgba(0,0,0,.5)', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      el('polyline', { points: pts, fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: 'stroke:var(--accent)' });
    } else if (sh.type === 'text') {
      const P = toScr(sh.p);
      const t = el('text', {
        x: P.x, y: P.y, 'dominant-baseline': 'middle', 'font-size': 18, 'font-weight': 700,
        'paint-order': 'stroke', stroke: 'rgba(0,0,0,.85)', 'stroke-width': 5, 'stroke-linejoin': 'round',
        style: 'fill:var(--accent);font-family:var(--font)',
      });
      t.textContent = sh.text || '';
      if (tool !== 'none') handle(sh.p);
    }
  }

  function chip(html) {
    const c = document.createElement('div');
    c.className = 'dr-chip';
    c.innerHTML = html;
    guide.appendChild(c);
    return c;
  }
  function lastBody() {
    if (pending && pending.type === 'body' && pending.p.length === 3) return pending;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].type === 'body' && list[i].p.length === 3) return list[i];
    return null;
  }
  function renderGuide() {
    guide.innerHTML = '';
    const n = pending && pending.p ? pending.p.length : 0;
    if (tool === 'line') chip(n ? '끝점을 눌러 주세요' : '선의 시작점을 눌러 주세요 · 동그라미를 끌면 고칠 수 있어요');
    else if (tool === 'angle') chip(['각도의 첫 점을 눌러 주세요', '<b>꼭짓점</b>(무릎·엉덩이)을 눌러 주세요', '마지막 점을 눌러 주세요'][n] || '');
    else if (tool === 'body') chip(['<b>1/3</b> 어깨를 눌러 주세요', '<b>2/3</b> 엉덩이를 눌러 주세요', '<b>3/3</b> 발목을 눌러 주세요'][n] || '');
    else if (tool === 'pen') chip('손가락으로 그려 주세요');
    else if (tool === 'text' && memo.hidden) chip('메모를 넣을 곳을 눌러 주세요');
    if (tool === 'body' || tool === 'none') {
      const b = lastBody();
      if (b) {
        const j = judgeBodyLine(b.p[0], b.p[1], b.p[2], aspect());
        chip(`몸 일직선: <span class="${verdictCls(j)}">${j.verdict}${j.devPct >= 3 ? ` (${j.devPct}%)` : ''}</span>`);
      }
    }
  }

  // ── 상태 변경 ──
  function emit() { if (onChange) onChange(clone(list)); }
  function commit(fn) {
    history.push(clone(list));
    if (history.length > 50) history.shift();
    fn();
    render(); emit();
  }
  function finish() { const sh = pending; pending = null; commit(() => list.push(sh)); }

  function addPoint(p) {
    if (tool === 'line' || tool === 'angle' || tool === 'body') {
      if (!pending) pending = { type: tool, p: [], t: nowT(), by: mode };
      pending.p.push(p);
      const need = tool === 'line' ? 2 : 3;
      if (pending.p.length >= need) finish(); else render();
    } else if (tool === 'text') {
      openMemo(p);
    }
  }

  function openMemo(p) {
    memoAt = p;
    memo.hidden = false;
    memoIn.value = '';
    render();
    setTimeout(() => memoIn.focus(), 0);
  }
  function closeMemo() { memo.hidden = true; memoAt = null; memoIn.blur(); render(); }
  memo.addEventListener('submit', e => {
    e.preventDefault();
    const text = memoIn.value.trim();
    const at = memoAt;
    closeMemo();
    if (text && at) commit(() => list.push({ type: 'text', p: at, text, t: nowT(), by: mode }));
  });
  memo.querySelector('.dr-cancel').addEventListener('click', closeMemo);

  // ── 손잡이 찾기 ──
  function hitHandle(cx, cy) {
    const cb = container.getBoundingClientRect();
    const x = cx - cb.left, y = cy - cb.top;
    let best = null, bd = HIT_R;
    list.forEach(sh => {
      if (!isCoach && sh.by === 'coach' && COACH_TOOLS.includes(sh.type)) return; // 회원은 코치 펜·메모를 못 옮김
      const pts = [];
      if (sh.type === 'line' || sh.type === 'angle' || sh.type === 'body') sh.p.forEach((p, i) => pts.push({ p, set: q => { sh.p[i] = q; } }));
      else if (sh.type === 'text') pts.push({ p: sh.p, set: q => { sh.p = q; } });
      for (const h of pts) {
        const S = toScr(h.p); const d = Math.hypot(S.x - x, S.y - y);
        if (d <= bd) { bd = d; best = h; }   // 겹치면 나중에 그린 모양이 이김
      }
    });
    return best;
  }

  // ── 돋보기 (손가락에 가려진 곳 보기) ──
  function showLoupe(cx, cy) {
    if (!video.videoWidth || tool === 'pen') return;
    const cb = container.getBoundingClientRect();
    const p = toRel(cx, cy);
    const vx = p.x * video.videoWidth, vy = p.y * video.videoHeight;
    const z = 2.5, size = 110;
    const src = size / (R.w / video.videoWidth) / z;
    const ctx = lc.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, lc.width, lc.height);
    try { ctx.drawImage(video, vx - src / 2, vy - src / 2, src, src, 0, 0, lc.width, lc.height); } catch (e) { /* 그리기 실패는 무시 */ }
    let lx = cx - cb.left - size / 2, ly = cy - cb.top - size - 44;
    if (ly < 0) ly = cy - cb.top + 44;
    lx = Math.max(0, Math.min(cb.width - size, lx));
    loupe.style.left = lx + 'px'; loupe.style.top = ly + 'px';
    loupe.style.display = 'block';
  }
  function hideLoupe() { loupe.style.display = 'none'; }

  // ── 포인터 (손가락·펜·마우스 공통) ──
  svg.addEventListener('pointerdown', e => {
    if (tool === 'none' || !memo.hidden) return;
    if (down) return; // 두 번째 손가락 무시
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    measure();
    down = { id: e.pointerId, x: e.clientX, y: e.clientY };
    const h = !pending ? hitHandle(e.clientX, e.clientY) : null;
    if (h) {
      history.push(clone(list));
      if (history.length > 50) history.shift();
      drag = h;
    } else if (tool === 'pen') {
      pending = { type: 'pen', p: [rel(e.clientX, e.clientY)], t: nowT(), by: mode };
      render();
      return;
    }
    showLoupe(e.clientX, e.clientY);
  });
  svg.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== down.id) return;
    e.preventDefault();
    if (drag) { drag.set(rel(e.clientX, e.clientY)); render(); showLoupe(e.clientX, e.clientY); return; }
    if (tool === 'pen' && pending && pending.type === 'pen') {
      const last = toScr(pending.p[pending.p.length - 1]);
      const cb = container.getBoundingClientRect();
      if (Math.hypot(e.clientX - cb.left - last.x, e.clientY - cb.top - last.y) >= 3) {
        pending.p.push(rel(e.clientX, e.clientY));
        render();
      }
      return;
    }
    showLoupe(e.clientX, e.clientY);
  });
  function up(e) {
    if (!down || e.pointerId !== down.id) return;
    hideLoupe();
    if (drag) { drag = null; render(); emit(); }
    else if (tool === 'pen' && pending && pending.type === 'pen') {
      if (pending.p.length >= 2) finish(); else { pending = null; render(); }
    } else {
      const p = rel(e.clientX, e.clientY);
      if (p.x >= -0.02 && p.y >= -0.02 && p.x <= 1.02 && p.y <= 1.02) {
        p.x = Math.max(0, Math.min(1, p.x)); p.y = Math.max(0, Math.min(1, p.y));
        addPoint(p);
      }
    }
    down = null;
  }
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', () => {
    hideLoupe();
    if (drag) { drag = null; render(); emit(); }
    if (pending && pending.type === 'pen') { pending = null; render(); }
    down = null;
  });

  // ── 도구 바 ──
  function setTool(name) {
    let t = name || 'none';
    if (!['line', 'angle', 'body', 'pen', 'text'].includes(t)) t = 'none';
    if (!isCoach && COACH_TOOLS.includes(t)) t = 'none';
    tool = t;
    pending = null;
    if (!memo.hidden) { memo.hidden = true; memoAt = null; }
    svg.classList.toggle('dr-pass', t === 'none');
    bar.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === t));
    render();
  }
  function undo() {
    if (!memo.hidden) { closeMemo(); return; }
    if (pending) { pending = null; render(); return; }
    if (history.length) { list = history.pop(); render(); emit(); }
  }
  // 회원 화면에서는 코치가 남긴 펜·메모는 남겨 둔다
  function clear() {
    pending = null;
    const keep = s => !isCoach && s.by === 'coach' && COACH_TOOLS.includes(s.type);
    if (list.some(s => !keep(s))) commit(() => { list = list.filter(keep); });
    else render();
  }
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) setTool(tool === b.dataset.m ? 'none' : b.dataset.m);
    else if (b.dataset.a === 'undo') undo();
    else if (b.dataset.a === 'clear') clear();
  });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => render()) : null;
  if (ro) { ro.observe(container); if (video instanceof Element) ro.observe(video); }
  const onMeta = () => render();
  video.addEventListener('loadedmetadata', onMeta);
  window.addEventListener('resize', onMeta);
  render();

  return {
    setTool,
    undo,
    clear,
    getShapes() { return clone(list); },
    setShapes(s) { list = clone(s || []); pending = null; history.length = 0; render(); },
    toolbar: bar,
    destroy() {
      if (ro) ro.disconnect();
      video.removeEventListener('loadedmetadata', onMeta);
      window.removeEventListener('resize', onMeta);
      svg.remove(); guide.remove(); loupe.remove(); memo.remove(); bar.remove();
    },
  };
}
