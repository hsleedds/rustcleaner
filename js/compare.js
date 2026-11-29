// 러스트 클리너 — 두 영상 비교 (나란히 · 겹쳐 보기)
// 기준 시각: 두 영상 모두 「1회째 가장 낮은 지점」(reps[0].bottom)이 있으면 그 지점을 0초로 맞춘다. 없으면 처음(0초) 기준.
// 배속이 다른 영상(speed)은 실제 시간 기준으로 맞춘다.

let styleInjected = false;
function injectStyle() {
  if (styleInjected || document.getElementById('cp-style')) { styleInjected = true; return; }
  styleInjected = true;
  const s = document.createElement('style');
  s.id = 'cp-style';
  s.textContent = `
.cp-root{display:flex;flex-direction:column;gap:10px;color:var(--text);font-family:var(--font)}
.cp-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.cp-seg{display:inline-flex;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.cp-seg button{border:0;border-radius:0}
.cp-root button{min-height:44px;min-width:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line);
  background:var(--panel2);color:var(--text);font-family:var(--font);font-size:16px;font-weight:600;cursor:pointer;white-space:nowrap}
.cp-root button.on{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.cp-root button:disabled{opacity:.4}
.cp-op[hidden]{display:none!important}
.cp-op{display:flex;align-items:center;gap:8px;font-size:16px;color:var(--dim)}
.cp-op input{width:130px;min-height:44px;accent-color:var(--accent)}
.cp-stage{display:grid;gap:8px;grid-template-columns:1fr}
.cp-stage.cp-two{grid-template-columns:1fr 1fr}
.cp-cell{position:relative;background:#000;border-radius:var(--r);overflow:hidden;min-width:0;height:300px}
.cp-cell video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
.cp-stage.cp-over .cp-cell video{position:absolute;inset:0;background:transparent}
.cp-stage.cp-over .cp-cell video:first-child{background:#000}
.cp-tag{position:absolute;left:8px;top:8px;z-index:2;background:rgba(22,22,22,.82);border-radius:999px;padding:4px 10px;font-size:14px;font-weight:700;
  max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-tag.cp-b{left:auto;right:8px}
.cp-bar{position:relative;height:44px;touch-action:none;cursor:pointer}
.cp-track{position:absolute;left:0;right:0;top:20px;height:4px;background:var(--line);border-radius:2px}
.cp-fill{position:absolute;left:0;top:20px;height:4px;background:var(--accent);border-radius:2px}
.cp-head{position:absolute;top:12px;width:20px;height:20px;margin-left:-10px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.6);z-index:2}
.cp-ph{position:absolute;height:5px;border-radius:1px;opacity:.9}
.cp-ph.cp-ra{top:9px} .cp-ph.cp-rb{top:30px}
.cp-zero{position:absolute;top:4px;width:2px;height:36px;margin-left:-1px;background:var(--text);opacity:.55}
.cp-ctrl{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.cp-time{font-variant-numeric:tabular-nums;color:var(--dim);font-size:16px;margin-left:auto}
.cp-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:14px;color:var(--dim)}
.cp-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
`;
  document.head.appendChild(s);
}

const PHASES = [['down', '내려가기'], ['hold', '멈춤'], ['up', '올라가기']];

// 1회째 가장 낮은 지점
function firstBottom(v) {
  const r = v && Array.isArray(v.reps) ? v.reps[0] : null;
  const t = r ? Number(r.bottom) : NaN;
  return isFinite(t) ? t : null;
}

export function mountCompare(root, { a, b, mode = 'side' } = {}) {
  injectStyle();
  a = a || {}; b = b || {};
  const sa = Number(a.speed) || 1, sb = Number(b.speed) || 1;
  const bA = firstBottom(a), bB = firstBottom(b);
  const hasAnchor = bA != null && bB != null;
  const anA = hasAnchor ? bA : 0, anB = hasAnchor ? bB : 0;
  const labA = a.label || '영상 1';
  const labB = b.label || '영상 2';

  const box = document.createElement('div');
  box.className = 'cp-root';
  box.innerHTML = `
    <div class="cp-top">
      <span class="cp-seg"><button type="button" data-mode="side">나란히</button><button type="button" data-mode="over">겹쳐 보기</button></span>
      <label class="cp-op" hidden>위 영상 투명도 <input type="range" min="0" max="100" value="50" aria-label="위 영상 투명도"></label>
    </div>
    <div class="cp-stage"></div>
    <div class="cp-bar"><div class="cp-track"></div><div class="cp-fill"></div><div class="cp-head"></div></div>
    <div class="cp-ctrl">
      <button type="button" data-a="back" aria-label="한 장면 뒤로">◀</button>
      <button type="button" data-a="play" class="cp-play">같이 재생</button>
      <button type="button" data-a="fwd" aria-label="한 장면 앞으로">▶</button>
      <span class="cp-seg"><button type="button" data-r="0.25">0.25배</button><button type="button" data-r="0.5">0.5배</button><button type="button" data-r="1">1배</button></span>
      <button type="button" data-a="anchor">${hasAnchor ? '1회 바닥으로' : '처음으로'}</button>
      <span class="cp-time"></span>
    </div>
    <div class="cp-legend"></div>`;
  root.appendChild(box);

  const stage = box.querySelector('.cp-stage');
  const mkCell = (src, lab, cls) => {
    const c = document.createElement('div'); c.className = 'cp-cell';
    const v = document.createElement('video');
    if (src) v.src = src;
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.preload = 'auto';
    const t = document.createElement('span'); t.className = 'cp-tag ' + cls; t.textContent = lab;
    c.append(v, t);
    return { c, v, t };
  };
  const A = mkCell(a.url, labA, 'cp-a');
  const B = mkCell(b.url, labB, 'cp-b');
  const va = A.v, vb = B.v;

  // 실제 시간 R(초, 기준 시각 = 0) ↔ 각 영상 시간
  const tA = r => anA + r * sa, tB = r => anB + r * sb;
  const rA = t => (t - anA) / sa, rB = t => (t - anB) / sb;
  // 느린 쪽(배속 큰 쪽)을 주 영상으로
  const masterIsA = sa >= sb;
  const master = masterIsA ? va : vb, follower = masterIsA ? vb : va;
  const sMax = Math.max(sa, sb);

  let rate = 0.5, R = 0, Rmin = 0, Rmax = 1, playing = false, curMode = mode === 'overlay' ? 'over' : 'side';
  const opIn = box.querySelector('.cp-op input');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // 영상 비율(가로/세로). 모르면 세로 영상(9:16)으로 가정 — 휴대폰 촬영이 대부분
  const ratio = v => (v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 9 / 16);

  // 크기 맞추기: 폴드 펼침(넓음)은 나란히 두 칸, 좁은 화면은 두 칸이 너무 작으면 위아래
  function fit() {
    const W = box.clientWidth || root.clientWidth || 360;
    const vh = window.innerHeight || 800;
    const gap = 8;
    if (curMode === 'over') {
      stage.classList.remove('cp-two');
      const rr = Math.max(ratio(va), ratio(vb));
      const h = Math.min(W / rr, vh * 0.62, 720);
      stage.querySelectorAll('.cp-cell').forEach(c => { c.style.height = Math.round(h) + 'px'; });
      return;
    }
    const colW = (W - gap) / 2;
    const rr = Math.max(ratio(va), ratio(vb));     // 더 가로로 긴 쪽 기준
    const hTwo = Math.min(colW / rr, vh * 0.62, 720);
    // 두 칸일 때 영상이 실제로 보이는 크기: 가로 160px·세로 200px은 넘어야 볼 만하다
    const shownW = hTwo * rr;
    const two = W >= 700 || (shownW >= 160 && hTwo >= 200);
    stage.classList.toggle('cp-two', two);
    let h;
    if (two) h = hTwo;
    else h = Math.min(W / rr, vh * 0.36, 520);
    stage.querySelectorAll('.cp-cell').forEach(c => { c.style.height = Math.round(Math.max(120, h)) + 'px'; });
  }

  function layout() {
    stage.className = 'cp-stage ' + (curMode === 'over' ? 'cp-over' : 'cp-side');
    stage.innerHTML = '';
    if (curMode === 'over') {
      const c = document.createElement('div'); c.className = 'cp-cell';
      c.append(va, vb, A.t, B.t);
      vb.style.opacity = String(opIn.value / 100);
      stage.appendChild(c);
    } else {
      vb.style.opacity = '';
      A.c.append(va, A.t); B.c.append(vb, B.t);
      stage.append(A.c, B.c);
    }
    box.querySelector('.cp-op').hidden = curMode !== 'over';
    box.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === curMode));
    fit();
  }

  // 너비가 바뀔 때만 다시 맞춤(높이 변경으로 인한 무한 반복 방지)
  let lastW = -1;
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    const w = box.clientWidth;
    if (w === lastW) return;
    lastW = w;
    requestAnimationFrame(() => { fit(); drawBar(); });
  }) : null;
  if (ro) ro.observe(box);
  const onWin = () => fit();
  window.addEventListener('resize', onWin);

  function range() {
    const da = va.duration, db = vb.duration;
    if (!isFinite(da) || !isFinite(db)) return;
    Rmin = Math.min(rA(0), rB(0));
    Rmax = Math.max(rA(da), rB(db));
  }

  function seekR(r) {
    R = clamp(r, Rmin, Rmax);
    const ta = clamp(tA(R), 0, Math.max(0, (va.duration || 0) - 0.001));
    const tb = clamp(tB(R), 0, Math.max(0, (vb.duration || 0) - 0.001));
    if (isFinite(ta)) va.currentTime = ta;
    if (isFinite(tb)) vb.currentTime = tb;
    drawBar();
  }

  function applyRates() {
    const rm = rate, rf = rate * (masterIsA ? sb : sa) / sMax;
    master.playbackRate = clamp(rm, 0.0625, 16);
    follower.playbackRate = clamp(rf, 0.0625, 16);
    box.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', Number(x.dataset.r) === rate));
  }

  // 동기화: 주 영상 시간을 기준으로 따라가는 영상을 바로잡음
  let rvfc = null, timer = null;
  function syncOnce() {
    R = masterIsA ? rA(va.currentTime) : rB(vb.currentTime);
    const want = masterIsA ? tB(R) : tA(R);
    const fd = follower.duration || 0;
    if (want < 0 || want > fd) {
      if (!follower.paused) follower.pause();
      const edge = clamp(want, 0, Math.max(0, fd - 0.001));
      if (Math.abs(follower.currentTime - edge) > 0.02) follower.currentTime = edge;
    } else {
      if (playing && follower.paused) follower.play().catch(() => {});
      const diff = want - follower.currentTime; // 양수 = 따라가는 영상이 늦음
      const base = clamp(rate * (masterIsA ? sb : sa) / sMax, 0.0625, 16);
      if (!playing || Math.abs(diff) > 0.15) { follower.currentTime = want; follower.playbackRate = base; }
      else follower.playbackRate = clamp(base * (1 + clamp(diff * 5, -0.15, 0.15)), 0.0625, 16); // 부드럽게 따라잡기
    }
    if (master.ended || R >= Rmax - 0.001) pause();
    drawBar();
  }
  function loop() {
    if (!playing) return;
    syncOnce();
    if (playing && master.requestVideoFrameCallback) rvfc = master.requestVideoFrameCallback(loop);
  }

  function play() {
    if (R >= Rmax - 0.01) seekR(Rmin);
    playing = true;
    applyRates();
    // 주 영상이 아직 시작 전 구간이면 주 영상 시작점으로
    const mt = masterIsA ? tA(R) : tB(R);
    if (mt < 0) seekR(masterIsA ? rA(0) : rB(0));
    master.play().catch(() => {});
    const ft = masterIsA ? tB(R) : tA(R);
    if (ft >= 0 && ft <= (follower.duration || 0)) follower.play().catch(() => {});
    if (master.requestVideoFrameCallback) rvfc = master.requestVideoFrameCallback(loop);
    else timer = setInterval(syncOnce, 120);
    box.querySelector('.cp-play').textContent = '멈춤';
  }
  function pause() {
    playing = false;
    va.pause(); vb.pause();
    if (rvfc != null && master.cancelVideoFrameCallback) master.cancelVideoFrameCallback(rvfc);
    rvfc = null;
    if (timer) clearInterval(timer);
    timer = null;
    box.querySelector('.cp-play').textContent = '같이 재생';
    drawBar();
  }

  // 시간 막대
  const bar = box.querySelector('.cp-bar');
  const pos = r => (r - Rmin) / ((Rmax - Rmin) || 1) * 100;
  function drawBar() {
    const f = box.querySelector('.cp-fill'), h = box.querySelector('.cp-head');
    const p = clamp(pos(R), 0, 100);
    f.style.width = p + '%'; h.style.left = p + '%';
    const ms = Math.round(R * 1000);
    box.querySelector('.cp-time').textContent =
      (hasAnchor ? '1회 바닥 기준 ' : '처음 기준 ') + (ms >= 0 ? '+' : '−') + (Math.abs(ms) / 1000).toFixed(3) + '초';
  }
  // 반복 구간 표시: 위 줄 = 영상 1, 아래 줄 = 영상 2 (내려가기·멈춤·올라가기 색)
  function drawMarks() {
    bar.querySelectorAll('.cp-ph,.cp-zero').forEach(x => x.remove());
    const add = (reps, conv, cls) => {
      if (!Array.isArray(reps)) return;
      for (const rp of reps) {
        const st = Number(rp.start), bo = Number(rp.bottom), en = Number(rp.end);
        if (!isFinite(st) || !isFinite(en)) continue;
        const hold = Number(rp.hold) || 0;
        const downEnd = isFinite(Number(rp.down)) ? st + Number(rp.down) : (isFinite(bo) ? bo - hold / 2 : st);
        const holdEnd = downEnd + hold;
        const segs = [['down', st, downEnd], ['hold', downEnd, holdEnd], ['up', holdEnd, en]];
        for (const [k, s0, s1] of segs) {
          if (!(s1 > s0)) continue;
          const l = clamp(pos(conv(s0)), 0, 100), r = clamp(pos(conv(s1)), 0, 100);
          if (r - l <= 0) continue;
          const d = document.createElement('i');
          d.className = 'cp-ph ' + cls;
          d.style.left = l + '%'; d.style.width = (r - l) + '%';
          d.style.background = `var(--ph-${k})`;
          bar.appendChild(d);
        }
      }
    };
    add(a.reps, rA, 'cp-ra'); add(b.reps, rB, 'cp-rb');
    if (Rmin < 0 && Rmax > 0) {
      const z = document.createElement('i'); z.className = 'cp-zero'; z.style.left = pos(0) + '%';
      bar.appendChild(z);
    }
    box.querySelector('.cp-legend').innerHTML =
      PHASES.map(([k, n]) => `<span><i style="background:var(--ph-${k})"></i>${n}</span>`).join('') +
      `<span>위 줄: ${esc(labA)} · 아래 줄: ${esc(labB)}</span>` +
      (hasAnchor ? '' : '<span>1회 바닥 기록이 없어 처음부터 맞췄어요</span>');
  }
  let scrub = false;
  bar.addEventListener('pointerdown', e => {
    scrub = true;
    try { bar.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    if (playing) pause();
    scrubTo(e);
  });
  bar.addEventListener('pointermove', e => { if (scrub) scrubTo(e); });
  bar.addEventListener('pointerup', () => { scrub = false; });
  bar.addEventListener('pointercancel', () => { scrub = false; });
  function scrubTo(e) {
    const r = bar.getBoundingClientRect();
    const f = clamp((e.clientX - r.left) / (r.width || 1), 0, 1);
    seekR(Rmin + f * (Rmax - Rmin));
  }

  box.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t || !box.contains(t)) return;
    if (t.dataset.mode) { curMode = t.dataset.mode; layout(); }
    else if (t.dataset.r) { rate = Number(t.dataset.r); applyRates(); }
    else if (t.dataset.a === 'play') { playing ? pause() : play(); }
    else if (t.dataset.a === 'anchor') { pause(); seekR(0); }
    else if (t.dataset.a === 'back' || t.dataset.a === 'fwd') {
      pause();
      const step = (1 / 30) / sMax; // 한 장면(30장/초 기준)
      seekR(R + (t.dataset.a === 'fwd' ? step : -step));
    }
  });
  opIn.addEventListener('input', () => { vb.style.opacity = String(opIn.value / 100); });

  let ready = 0;
  const onMeta = () => {
    if (++ready < 2) return;
    range(); drawMarks(); fit(); seekR(clamp(0, Rmin, Rmax));
  };
  if (va.readyState >= 1) onMeta(); else va.addEventListener('loadedmetadata', onMeta, { once: true });
  if (vb.readyState >= 1) onMeta(); else vb.addEventListener('loadedmetadata', onMeta, { once: true });

  const onHide = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onHide);

  layout(); applyRates(); drawBar(); drawMarks();

  return {
    destroy() {
      pause();
      if (ro) ro.disconnect();
      window.removeEventListener('resize', onWin);
      document.removeEventListener('visibilitychange', onHide);
      va.removeAttribute('src'); vb.removeAttribute('src');
      try { va.load(); vb.load(); } catch (e) { /* 무시 */ }
      box.remove();
    },
    // 시험용
    _state: () => ({ R, Rmin, Rmax, ta: va.currentTime, tb: vb.currentTime, anA, anB, sa, sb, hasAnchor, mode: curMode, two: stage.classList.contains('cp-two') }),
    _seekR: seekR, _play: play, _pause: pause, _setRate: r => { rate = r; applyRates(); },
  };
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
