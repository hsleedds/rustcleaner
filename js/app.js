// 러스트 클리너 — 화면 틀 (경로·첫 화면·촬영·결과·공유·설정)
import * as store from './store.js';
import { unlockAudio, cue, flash, vibrate, keepAwake } from './sound.js';

const VERSION = '1.0';
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const EX = [['squat', '스쿼트'], ['pushup', '푸시업'], ['lunge', '런지'], ['plank', '플랭크']];
const EXN = Object.fromEntries(EX);
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const SAFETY = '무리하지 말고, 통증이 있으면 멈추고 전문가와 상담하세요';

// ───────── 작은 도구 ─────────
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(msg, ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function pref(k, v) {
  const key = 'rc.' + k;
  if (v === undefined) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  try { v === null ? localStorage.removeItem(key) : localStorage.setItem(key, v); } catch (e) {}
}
const isAdmin = () => pref('admin') === '1';
const plan = () => pref('plan') || 'free';
function setTitle(t, back) {
  $('#title').textContent = t; $('#backBtn').hidden = !back;
}
$('#backBtn').onclick = () => history.length > 1 ? history.back() : (location.hash = '#/');
function setTab(name) {
  document.querySelectorAll('.tabs a').forEach(a => a.dataset.tab === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
const mods = {};
async function mod(name) {
  if (!mods[name]) mods[name] = import(`./${name}.js`).catch(e => { delete mods[name]; throw e; });
  return mods[name];
}
const fmt = (s, d = 1) => s == null || isNaN(s) ? '-' : Number(s).toFixed(d);
function chipRow(name, items, val) {
  return `<div class="chips" data-name="${name}" role="group">${items.map(([v, t]) =>
    `<button type="button" class="chip" data-v="${v}" aria-pressed="${v === val}">${t}</button>`).join('')}</div>`;
}
function bindChips(root, onPick) {
  root.querySelectorAll('.chips[data-name]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    g.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b));
    onPick && onPick(g.dataset.name, b.dataset.v);
  }));
}
function sheet(html, onMount) {
  const back = document.createElement('div'); back.className = 'sheet-back';
  back.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => back.remove();
  back.addEventListener('click', e => { if (e.target === back) close(); });
  document.body.appendChild(back);
  onMount && onMount(back.firstElementChild, close);
  return close;
}
function confirmSheet(msg, okText = '확인', danger = false) {
  return new Promise(res => {
    sheet(`<h3>${esc(msg)}</h3><div class="row"><button class="grow" data-a="no">취소</button><button class="grow ${danger ? 'danger' : 'primary'}" data-a="ok">${esc(okText)}</button></div>`,
      (el, close) => el.addEventListener('click', e => { const a = e.target.dataset.a; if (a) { close(); res(a === 'ok'); } }));
  });
}
function grabThumb(blob, at = 0.6) {
  return new Promise(res => {
    const v = document.createElement('video'); const url = URL.createObjectURL(blob);
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = url;
    const done = d => { URL.revokeObjectURL(url); res(d); };
    const to = setTimeout(() => done(null), 8000);
    v.addEventListener('loadeddata', () => { v.currentTime = Math.min(at, (v.duration || 1) / 2); }, { once: true });
    v.addEventListener('seeked', () => {
      try {
        const w = 240, h = Math.round(w * (v.videoHeight || 320) / (v.videoWidth || 240));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h); clearTimeout(to); done(c.toDataURL('image/jpeg', 0.7));
      } catch (e) { clearTimeout(to); done(null); }
    }, { once: true });
  });
}

// ───────── 아이폰 홈 화면 추가 안내 ─────────
function iosNotice() {
  if (!IOS || STANDALONE || pref('iosNoticeOff') === '1') return '';
  return `<div class="notice" id="iosNotice">사파리 아래 <b>공유 버튼(□↑)</b> → <b>「홈 화면에 추가」</b>를 누르면 영상이 안전하게 남아요. (사파리에서 7일간 안 쓰면 저장한 영상이 지워질 수 있어요)<button class="x" aria-label="닫기">×</button></div>`;
}
function bindIosNotice(root) {
  const n = $('#iosNotice', root); if (!n) return;
  n.querySelector('.x').onclick = () => { pref('iosNoticeOff', '1'); n.remove(); };
}

// ───────── 준비 중 화면 (관리자 모드 꺼짐) ─────────
function renderSoon() {
  document.querySelector('.top').hidden = true; $('#tabs').hidden = true;
  view.innerHTML = '';
  const el = document.createElement('div'); el.className = 'splash soon';
  el.innerHTML = `<img class="em" src="emblem.png" alt=""><img class="wm" src="wordmark.png" alt="Rust Cleaner">
    <div class="tag">Shake off the rust.</div>
    <p class="dim">러스트 클리너를 준비하고 있어요. 곧 만나요!</p>
    <button class="ver" id="ver">버전 ${VERSION}</button>`;
  document.body.appendChild(el);
  let n = 0, t = 0;
  $('#ver', el).onclick = () => {
    const now = Date.now(); n = now - t < 1500 ? n + 1 : 1; t = now;
    if (n >= 5) { pref('admin', '1'); el.remove(); toast('관리자 모드가 켜졌어요'); boot(); }
  };
}

// ───────── 첫 화면 (소리 켜기 탭) ─────────
let started = false;
function renderSplash() {
  return new Promise(res => {
    const el = document.createElement('div'); el.className = 'splash';
    el.innerHTML = `${iosNotice()}
      <img class="em" src="emblem.png" alt=""><img class="wm" src="wordmark.png" alt="Rust Cleaner">
      <div class="tag">Shake off the rust.</div>
      <button class="primary start" id="startBtn">탭해서 시작하기</button>
      <p class="dim small">${SAFETY}</p>`;
    document.body.appendChild(el); bindIosNotice(el);
    $('#startBtn', el).onclick = async () => { await unlockAudio(); started = true; el.remove(); res(); };
  });
}

// ───────── 경로 ─────────
let current = null;   // 지금 화면 모듈(떠날 때 destroy)
let gen = 0;          // 화면 번호: 늦게 끝난 이전 화면이 새 화면을 덮어쓰지 않게
async function route() {
  if (!isAdmin()) return renderSoon();
  document.querySelector('.top').hidden = false; $('#tabs').hidden = false; $('#adminBadge').hidden = false;
  stopCamera();
  if (current && typeof current.destroy === 'function') { try { current.destroy(); } catch (e) {} }
  current = null; gen++;
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  window.scrollTo(0, 0);
  try {
    switch (parts[0]) {
      case undefined: return renderHome();
      case 'shoot': return renderShoot(q);
      case 'import': return renderImport(q);
      case 'v': return renderResult(parts[1], q);
      case 'pose': return renderPose(parts[1], q);
      case 'compare': return renderCompare(q);
      case 'tempo': return renderModule('tempo', '템포 박자', 'home', m => m.mountTempo(view, {}));
      case 'timer': return renderModule('timers', '운동 타이머', 'timer', m => m.mountTimers(view, timerOpts()));
      case 'records': return renderModule('tools', '기록', 'records', m => m.mountRecords(view, { plan: plan() }));
      case 'lib': return renderLibrary();
      case 'settings': return renderSettings();
      default: location.hash = '#/';
    }
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="empty">화면을 여는 중 문제가 생겼어요.<br><span class="small">${esc(e.message)}</span></div>`;
  }
}
window.addEventListener('hashchange', route);

async function renderModule(name, title, tab, mount) {
  setTitle(title, tab === 'home'); setTab(tab);
  view.innerHTML = '<div class="empty">불러오는 중…</div>';
  const g = gen; const m = await mod(name);
  if (g !== gen) return;
  view.innerHTML = '';
  current = await mount(m);
  const s = document.createElement('p'); s.className = 'safety'; s.textContent = SAFETY;
  if (!/전문가/.test(view.textContent)) view.appendChild(s);
}
function timerOpts() {
  return {
    onSaveLog: async draft => {
      try {
        const t = await mod('tools');
        location.hash = '#/records';
        setTimeout(() => t.openLogSheet && t.openLogSheet(view, draft), 400);
      } catch (e) { await store.putLog(draft); toast('일지에 저장했어요'); }
    },
    getLiveWatcher: async () => (await mod('analysis')).createLiveWatcher,
  };
}

// ───────── 홈 ─────────
async function renderHome() {
  setTitle('러스트 클리너'); setTab('home');
  const ex = pref('exercise') || 'squat';
  const g = gen; const vids = (await store.listVideos()).slice(0, 4);
  if (g !== gen) return;
  view.innerHTML = `${iosNotice()}<div class="home">
    <div class="full">${chipRow('ex', EX, ex)}</div>
    <div class="stack">
      <button class="primary bigbtn" id="goShoot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>촬영</button>
      <button class="bigbtn" id="goImport" style="min-height:60px;font-size:18px">불러오기</button>
      <p class="dim small" style="margin:0">폰을 바닥이나 거치대에 두고 <b>옆에서</b> 찍으면 가장 정확해요.</p>
    </div>
    <div class="quick">
      <a href="#/tempo"><b>템포 박자</b><span>3-1-1 박자를 소리로</span></a>
      <a href="#/timer"><b>운동 타이머</b><span>20·10 인터벌·EMOM·AMRAP</span></a>
      <a href="#/compare"><b>비교<span class="tier plus">플러스</span></b><span>지난 영상·시범과 나란히</span></a>
      <a href="#/records"><b>기록·계산기</b><span>일지·1RM·원판·무게 사진</span></a>
    </div>
    <div class="full">${vids.length ? `<h2>최근 영상</h2><div class="lib-grid">${vids.map(card).join('')}</div>` : ''}</div>
  </div><p class="safety">${SAFETY}</p>`;
  bindIosNotice(view);
  bindChips(view, (n, v) => pref('exercise', v));
  $('#goShoot').onclick = () => location.hash = '#/shoot';
  $('#goImport').onclick = () => location.hash = '#/import';
}
function card(v) {
  const n = v.exercise === 'plank' ? (v.holdSec ? fmt(v.holdSec, 0) + '초' : '') : (v.reps?.length ? v.reps.length + '회' : '');
  return `<a class="vcard" href="#/v/${v.id}"><div class="thumb" style="${v.thumb ? `background-image:url(${v.thumb})` : ''}">${n ? `<span class="cnt">${n}</span>` : ''}</div>
    <div class="meta"><b>${EXN[v.exercise] || '운동'}</b>${v.demo ? ' <span class="badge">시범</span>' : ''}${v.coachNote ? ' <span class="badge">코치 메모</span>' : ''}<br><span class="dim">${esc(v.date || '')} · ${v.view === 'front' ? '정면' : '옆'}</span></div></a>`;
}

// ───────── 영상함 ─────────
async function renderLibrary() {
  setTitle('영상함'); setTab('lib');
  const g = gen; const vids = await store.listVideos();
  if (g !== gen) return;
  view.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="dim">${vids.length}개 영상 · 이 폰 안에만 저장돼요</span><button id="imp">＋ 불러오기</button></div>
    ${vids.length ? `<div class="lib-grid">${vids.map(card).join('')}</div>` : '<div class="empty">아직 영상이 없어요.<br>홈에서 「촬영」을 눌러 보세요.</div>'}`;
  $('#imp').onclick = () => location.hash = '#/import';
}

// ───────── 촬영 ─────────
let camStream = null, recorder = null, watcher = null, beatTimer = null;
function stopCamera() {
  try { recorder && recorder.state !== 'inactive' && recorder.stop(); } catch (e) {}
  recorder = null;
  if (watcher) { try { watcher.stop(); } catch (e) {} watcher = null; }
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  clearTimeout(beatTimer); beatTimer = null; keepAwake(false);
}
function pickMime() {
  const c = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of c) try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m; } catch (e) {}
  return '';
}
const BEATS = [['off', '박자 없음'], ['3-1-1', '3-1-1'], ['2-0-1', '2-0-1'], ['4-2-1', '4-2-1']];
function startBeats(pattern, beatEl) {
  clearTimeout(beatTimer);
  if (pattern === 'off') { beatEl.textContent = ''; return; }
  const [d, h, u] = pattern.split('-').map(Number);
  const phases = [['down', d, '내려가기', 'var(--ph-down)'], ['hold', h, '멈춤', 'var(--ph-hold)'], ['up', u, '올라가기', 'var(--ph-up)']].filter(p => p[1] > 0);
  let i = 0;
  const step = () => {
    const [name, sec, txt, col] = phases[i % phases.length];
    cue(name); flash(getComputedStyle(document.documentElement).getPropertyValue(col.slice(4, -1)) || '#fff', 120);
    beatEl.textContent = txt; beatEl.style.color = col;
    i++; beatTimer = setTimeout(step, sec * 1000);
  };
  step();
}
async function renderShoot(q) {
  setTitle('촬영', true); setTab('home');
  const ex = q.get('ex') || pref('exercise') || 'squat';
  const vw = pref('view') || 'side';
  let facing = pref('facing') || 'environment';
  view.innerHTML = `<div class="shoot">
    <div class="row" style="justify-content:space-between">${chipRow('ex', EX, ex)}</div>
    <div class="row" style="justify-content:space-between">${chipRow('view', [['side', '옆에서'], ['front', '정면']], vw)}
      <button id="flip" aria-label="카메라 바꾸기">↺ 카메라 바꾸기</button></div>
    <div class="cam" id="cam"><video id="pv" playsinline muted autoplay></video>
      <div class="msg" id="msg">폰을 바닥이나 거치대에 두고, 몸 전체가 보이게 서 주세요</div>
      <div class="rec-dot">● 녹화 중 <span id="rc">0회</span></div><div class="beat" id="beat"></div></div>
    <div class="shoot-bar">
      <div><label>박자</label><select id="beatSel">${BEATS.map(([v, t]) => `<option value="${v}" ${v === (pref('beat') || '3-1-1') ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <button class="recbtn" id="recBtn" aria-label="녹화 시작"></button>
      <div style="text-align:right"><button id="useNative" class="small">기본 카메라로 찍기</button></div>
    </div>
    <p class="dim small" style="margin:0">녹화는 그대로 저장돼요. 앞뒤를 자르고 싶으면 결과 화면의 「구간 고르기」에서 직접 고르세요.</p>
  </div>`;
  let cur = { ex, view: vw };
  bindChips(view, (n, v) => { if (n === 'ex') { cur.ex = v; pref('exercise', v); } else { cur.view = v; pref('view', v); } });
  $('#beatSel').onchange = e => pref('beat', e.target.value);
  const pv = $('#pv'), cam = $('#cam'), msg = $('#msg');
  $('#useNative').onclick = () => pickFiles({ capture: true }, cur);
  async function openCam() {
    stopCamera();
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
      pv.srcObject = camStream; pv.classList.toggle('mirror', facing === 'user');
      await pv.play().catch(() => {});
      try {
        const a = await mod('analysis');
        watcher = a.createLiveWatcher(pv, {
          exercise: cur.ex,
          onReady: (ok, m) => { cam.classList.toggle('ready', ok); msg.textContent = ok ? '준비됐어요' : (m || '몸 전체가 화면에 들어오게 해 주세요'); },
          onRep: (rep, count) => { $('#rc').textContent = count + '회'; },
        });
      } catch (e) { console.warn('실시간 안내 없음', e); }
    } catch (e) {
      msg.textContent = '카메라를 열 수 없어요. 「기본 카메라로 찍기」를 눌러 주세요.';
    }
  }
  $('#flip').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; pref('facing', facing); openCam(); };
  await openCam();
  let chunks = [];
  $('#recBtn').onclick = async () => {
    const btn = $('#recBtn');
    if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
    if (!camStream) return toast('카메라가 열리지 않았어요');
    if (!window.MediaRecorder) return pickFiles({ capture: true }, cur);
    const mime = pickMime(); chunks = [];
    recorder = new MediaRecorder(camStream, mime ? { mimeType: mime, videoBitsPerSecond: 4e6 } : undefined);
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      btn.classList.remove('on'); cam.classList.remove('recording'); clearTimeout(beatTimer); $('#beat').textContent = ''; keepAwake(false);
      const blob = new Blob(chunks, { type: recorder?.mimeType || mime || 'video/mp4' });
      stopCamera();
      if (blob.size < 1000) return toast('녹화가 너무 짧아요');
      const rec = await saveVideo(blob, cur);
      location.hash = `#/v/${rec.id}?auto=1`;
    };
    // 3·2·1 뒤 시작
    for (const n of [3, 2, 1]) { msg.textContent = n + ''; cue('count'); await new Promise(r => setTimeout(r, 800)); }
    msg.textContent = '녹화 중 — 다시 누르면 멈춰요';
    cue('go'); vibrate(80); keepAwake(true);
    recorder.start(500); btn.classList.add('on'); cam.classList.add('recording');
    startBeats($('#beatSel').value, $('#beat'));
  };
}
async function saveVideo(blob, { ex, view: vw }, extra = {}) {
  const rec = {
    id: store.newId(), blob, exercise: ex, view: vw, date: store.today(), memo: '', reps: [], holdSec: null,
    plank: null, shapes: [], coachNote: '', trim: null, ...extra,
  };
  rec.thumb = await grabThumb(blob);
  await store.putVideo(rec); store.askPersist();
  return rec;
}

// 숨은 파일 입력 (아이폰에서 사라지지 않게 문서에 붙여 둠)
function fileInput(accept, { multiple = false, capture = false } = {}, onPick) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple;
  if (capture) i.setAttribute('capture', 'environment');
  i.style.cssText = 'position:fixed;left:-1000px;top:0;opacity:0;width:1px;height:1px';
  i.onchange = () => { const f = [...i.files]; i.remove(); f.length && onPick(f); };
  document.body.appendChild(i); i.click();
}

// ───────── 불러오기 (영상 + 트레이너가 보낸 결과 파일) ─────────
function pickFiles({ capture = false } = {}, cur = {}) {
  fileInput(capture ? 'video/*' : 'video/*,.json,application/json', { capture, multiple: !capture }, f => importFiles(f, cur));
}
async function importFiles(files, cur = {}) {
  if (!files.length) return;
  const vids = files.filter(f => f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(f.name));
  const jsons = files.filter(f => /json/.test(f.type) || /\.json$/i.test(f.name));
  let info = null;
  for (const j of jsons) { try { const d = JSON.parse(await j.text()); if (d && d.app === 'rustcleaner') info = d; } catch (e) {} }
  if (!vids.length) return toast('영상 파일을 함께 골라 주세요');
  let last = null;
  for (const f of vids) {
    const ex = info?.exercise || cur.ex || pref('exercise') || 'squat';
    const extra = info ? { reps: info.reps || [], holdSec: info.holdSec ?? null, plank: info.plank || null, shapes: info.shapes || [], coachNote: info.coachNote || '', memo: info.memo || '', fromShare: true } : {};
    last = await saveVideo(f, { ex, view: info?.view || cur.view || pref('view') || 'side' }, extra);
  }
  toast(info ? (info.coachNote || info.shapes?.length ? '코치가 보낸 메모를 함께 불러왔어요' : '결과를 함께 불러왔어요') : `${vids.length}개 영상을 불러왔어요`);
  location.hash = `#/v/${last.id}${info && info.reps?.length ? '' : '?auto=1'}`;
}
async function renderImport() {
  setTitle('불러오기', true); setTab('home');
  const ex = pref('exercise') || 'squat';
  view.innerHTML = `<div class="stack" style="max-width:640px">
    <div><label>어떤 운동인가요?</label>${chipRow('ex', EX, ex)}</div>
    <div><label>어디서 찍었나요?</label>${chipRow('view', [['side', '옆에서'], ['front', '정면']], pref('view') || 'side')}</div>
    <div class="row"><label class="row" style="color:var(--text);font-size:16px;margin:0"><input type="checkbox" id="demo" style="width:22px;min-height:22px"> 트레이너 시범 영상이에요</label></div>
    <button class="primary bigbtn" id="pick">영상 고르기</button>
    <p class="dim small">트레이너에게 받은 파일이 있으면 <b>영상과 .json 파일을 함께</b> 고르세요. 선과 메모가 같이 들어와요.</p>
  </div>`;
  const cur = { ex, view: pref('view') || 'side' };
  bindChips(view, (n, v) => { if (n === 'ex') { cur.ex = v; pref('exercise', v); } else { cur.view = v; pref('view', v); } });
  $('#pick').onclick = () => {
    fileInput('video/*,.json,application/json', { multiple: true }, async files => {
      if ($('#demo')?.checked) {
        const f = files.find(x => x.type.startsWith('video/')); if (!f) return;
        const r = await saveVideo(f, cur, { demo: true, memo: '트레이너 시범' }); location.hash = `#/v/${r.id}?auto=1`;
      } else importFiles(files, cur);
    });
  };
}

// ───────── 결과 ─────────
function summaryHTML(v) {
  if (v.exercise === 'plank') {
    const bodies = (v.shapes || []).filter(s => s.verdict || s.type === 'body');
    const verdict = bodies.length ? (bodies[bodies.length - 1].verdict || '') : '';
    return `<div class="big">${v.holdSec != null ? fmt(v.holdSec, 0) : '-'}<small>초 버텼어요</small></div>
      ${v.plank?.steadiness != null ? `<p class="dim">흔들림 없이 버틴 정도 ${Math.round(v.plank.steadiness * 100)}점</p>` : ''}
      <p>${verdict ? esc(verdict) : '<span class="dim">엉덩이 높이는 「자세 보기」에서 어깨·엉덩이·발목 세 점을 찍으면 알려 줘요.</span>'}</p>`;
  }
  const reps = v.reps || [];
  if (!reps.length) return `<div class="big">-<small>회</small></div><p class="dim">아직 세지 않았어요.</p>`;
  const avg = k => reps.reduce((s, r) => s + (r[k] || 0), 0) / reps.length;
  const L = reps.filter(r => r.side === 'L').length, R = reps.filter(r => r.side === 'R').length;
  return `<div class="big">${reps.length}<small>회</small></div>
    ${v.exercise === 'lunge' ? `<p style="margin:4px 0">왼쪽 ${L}회 · 오른쪽 ${R}회</p>` : ''}
    <div class="kv"><div style="--c:var(--ph-down)"><b>${fmt(avg('down'))}초</b><span>평균 내려가기</span></div>
    <div style="--c:var(--ph-hold)"><b>${fmt(avg('hold'))}초</b><span>평균 멈춤</span></div>
    <div style="--c:var(--ph-up)"><b>${fmt(avg('up'))}초</b><span>평균 올라가기</span></div></div>
    <ul class="replist">${reps.map((r, i) => `<li><span class="n">${i + 1}회</span><span class="grow">${r.side ? (r.side === 'L' ? '왼쪽 · ' : '오른쪽 · ') : ''}내려가기 ${fmt(r.down)}초 · 멈춤 ${fmt(r.hold)}초 · 올라가기 ${fmt(r.up)}초</span><button data-seek="${r.start}" aria-label="${i + 1}회로 이동">▶</button></li>`).join('')}</ul>`;
}
async function renderResult(id, q) {
  const g = gen; const v = await store.getVideo(id);
  if (g !== gen) return;
  if (!v) { view.innerHTML = '<div class="empty">영상을 찾을 수 없어요.</div>'; return; }
  setTitle(EXN[v.exercise] + ' 결과', true); setTab('lib');
  const url = store.urlFor(v);
  view.innerHTML = `<div class="res">
    <div><div class="stage"><video id="vid" src="${url}" playsinline controls preload="auto"></video></div>
      <div class="row" style="margin-top:8px">${[0.25, 0.5, 1].map(s => `<button class="chip" data-rate="${s}" aria-pressed="${s === 1}">${s}배</button>`).join('')}</div></div>
    <div class="stack">
      ${v.coachNote ? `<div class="coachnote"><b>코치 메모</b><br>${esc(v.coachNote)}</div>` : ''}
      <div class="card" id="sum">${summaryHTML(v)}</div>
      <div id="prog" hidden><div class="dim small" id="progTxt">세는 중…</div><div class="progress"><i id="bar"></i></div></div>
      <div class="acts"><button id="aPose">자세 보기</button><button id="aCmp">비교</button><button id="aTrim">구간 고르기</button><button id="aShare" class="primary">보내기</button></div>
      <div id="trimBox"></div>
      <div class="row"><button id="again" class="grow">다시 세기</button>${v.exercise === 'lunge' ? `<button id="side">첫 쪽: ${(v.firstSide || 'L') === 'L' ? '왼쪽' : '오른쪽'}</button>` : ''}</div>
      <div><label>메모</label><textarea id="memo" placeholder="오늘 느낌, 무게, 컨디션…">${esc(v.memo)}</textarea></div>
      <div class="row"><select id="exSel" style="flex:1">${EX.map(([k, t]) => `<option value="${k}" ${k === v.exercise ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <button class="danger" id="del">삭제</button></div>
      <div id="notes" class="dim small"></div>
    </div></div><p class="safety">${SAFETY}</p>`;
  const vid = $('#vid');
  view.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => {
    vid.playbackRate = +b.dataset.rate; view.querySelectorAll('[data-rate]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  $('#sum').addEventListener('click', e => { const b = e.target.closest('[data-seek]'); if (b) { vid.currentTime = +b.dataset.seek; vid.play(); } });
  $('#memo').onchange = e => store.updateVideo(id, { memo: e.target.value });
  $('#exSel').onchange = async e => { await store.updateVideo(id, { exercise: e.target.value }); run(); };
  $('#aPose').onclick = () => location.hash = `#/pose/${id}`;
  $('#aCmp').onclick = () => location.hash = `#/compare?a=${id}`;
  $('#aShare').onclick = () => shareVideo(id);
  $('#aTrim').onclick = () => trimUI(v, vid, run);
  $('#again').onclick = () => run();
  if ($('#side')) $('#side').onclick = async () => { await store.updateVideo(id, { firstSide: (v.firstSide || 'L') === 'L' ? 'R' : 'L' }); run(); };
  $('#del').onclick = async () => { if (await confirmSheet('이 영상을 지울까요? 되돌릴 수 없어요.', '삭제', true)) { await store.deleteVideo(id); location.hash = '#/lib'; } };
  async function run() {
    const cur = await store.getVideo(id);
    $('#prog').hidden = false; $('#bar').style.width = '0';
    try {
      const a = await mod('analysis');
      const r = await a.analyzeReps(cur.blob, {
        exercise: cur.exercise, view: cur.view, firstSide: cur.firstSide || 'L',
        start: cur.trim?.start ?? null, end: cur.trim?.end ?? null,
        onProgress: p => { $('#bar').style.width = Math.round(p * 100) + '%'; },
      });
      const nv = await store.updateVideo(id, { reps: r.reps || [], holdSec: r.holdSec ?? r.plank?.holdSec ?? null, plank: r.plank || null });
      Object.assign(v, nv);
      $('#sum').innerHTML = summaryHTML(nv);
      $('#notes').textContent = (r.notes || []).join(' · ');
      cue('done');
    } catch (e) { console.error(e); toast('세는 중 문제가 생겼어요: ' + e.message); }
    $('#prog').hidden = true;
  }
  if (q.get('auto') === '1') { history.replaceState(null, '', `#/v/${id}`); run(); }
}
function trimUI(v, vid, rerun) {
  const box = $('#trimBox');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  const dur = vid.duration || 0;
  let s = v.trim?.start ?? 0, e = v.trim?.end ?? dur;
  box.innerHTML = `<div class="card trim"><b>구간 고르기</b><span class="dim small">영상 파일은 그대로 두고, 고른 구간만 셉니다.</span>
    <label>시작 <span id="ts"></span></label><input type="range" id="rs" min="0" max="${dur}" step="0.05" value="${s}">
    <label>끝 <span id="te"></span></label><input type="range" id="re" min="0" max="${dur}" step="0.05" value="${e}">
    <div class="row"><button id="tClr">전체로</button><button class="primary grow" id="tOk">이 구간만 다시 세기</button></div></div>`;
  const upd = () => { $('#ts').textContent = fmt(s, 2) + '초'; $('#te').textContent = fmt(e, 2) + '초'; };
  upd();
  $('#rs').oninput = ev => { s = Math.min(+ev.target.value, e - 0.3); vid.currentTime = s; upd(); };
  $('#re').oninput = ev => { e = Math.max(+ev.target.value, s + 0.3); vid.currentTime = e; upd(); };
  $('#tClr').onclick = async () => { await store.updateVideo(v.id, { trim: null }); box.innerHTML = ''; rerun(); };
  $('#tOk').onclick = async () => { await store.updateVideo(v.id, { trim: { start: s, end: e } }); box.innerHTML = ''; rerun(); };
}

// ───────── 자세 보기 (선·각도·코치 메모) ─────────
async function renderPose(id, q) {
  const g = gen; const v = await store.getVideo(id); if (!v || g !== gen) return;
  setTitle('자세 보기', true); setTab('lib');
  let role = q.get('coach') === '1' || v.fromShare && pref('role') === 'coach' ? 'coach' : (pref('role') || 'member');
  view.innerHTML = `<div class="res">
    <div><div class="stage" id="pstage"><video id="pvid" src="${store.urlFor(v)}" playsinline controls preload="auto"></video></div></div>
    <div class="stack">
      <div class="row">${chipRow('role', [['member', '내가 보기'], ['coach', '코치로 보기']], role)}</div>
      <p class="dim small" style="margin:0">영상을 멈추고 아래 도구로 그리세요. <b>각도</b>는 세 점(가운데가 무릎·엉덩이), <b>일직선</b>은 어깨·엉덩이·발목 순서로 찍어요.</p>
      <div id="judge"></div>
      <div><label>코치 메모</label><textarea id="cnote" placeholder="코치가 남기는 말">${esc(v.coachNote)}</textarea></div>
      <div class="row"><button class="grow" id="pSave">저장</button><button class="primary grow" id="pSend">${role === 'coach' ? '회원에게 다시 보내기' : '보내기'}</button></div>
    </div></div><p class="safety">${SAFETY}</p>`;
  let layer = null, shapes = v.shapes || [];
  async function mount() {
    if (layer) { shapes = layer.getShapes(); layer.destroy(); }
    try {
      const d = await mod('draw');
      layer = d.createDrawLayer($('#pstage'), $('#pvid'), { shapes, mode: role, onChange: sh => { shapes = sh; showJudge(d, sh); } });
      showJudge(d, shapes);
    } catch (e) { $('#judge').innerHTML = `<p class="bad small">그리기 도구를 열 수 없어요: ${esc(e.message)}</p>`; }
  }
  const asp = () => { const pv = $('#pvid'); return pv && pv.videoHeight ? pv.videoWidth / pv.videoHeight : 1; };
  function showJudge(d, sh) {
    const bodies = sh.filter(s => s.type === 'body' && s.p?.length === 3);
    const angles = sh.filter(s => s.type === 'angle' && s.p?.length === 3);
    const lines = [];
    angles.forEach((s, i) => { const p = s.p; lines.push(`각도 ${i + 1}: ${Math.round(d.angleDeg(p[0], p[1], p[2], asp()))}°`); });
    bodies.forEach(s => { const p = s.p; const j = d.judgeBodyLine(p[0], p[1], p[2], asp()); s.verdict = j.verdict; lines.push(`몸통: ${j.verdict} (${fmt(j.devPct, 1)}%)`); });
    $('#judge').innerHTML = lines.length ? `<div class="card">${lines.map(esc).join('<br>')}</div>` : '';
  }
  bindChips(view, (n, val) => { role = val; pref('role', val); $('#pSend').textContent = role === 'coach' ? '회원에게 다시 보내기' : '보내기'; mount(); });
  await mount();
  const save = async () => { await store.updateVideo(id, { shapes: layer ? layer.getShapes() : shapes, coachNote: $('#cnote').value }); };
  $('#pSave').onclick = async () => { await save(); toast('저장했어요'); };
  $('#pSend').onclick = async () => { await save(); shareVideo(id); };
}

// ───────── 보내기 (웹 공유) ─────────
async function shareVideo(id) {
  const v = await store.getVideo(id); if (!v) return;
  const ext = /mp4/.test(v.blob.type) ? 'mp4' : /quicktime/.test(v.blob.type) ? 'mov' : 'webm';
  const base = `rustcleaner-${v.exercise}-${v.date}`;
  const info = {
    app: 'rustcleaner', v: 1, exercise: v.exercise, view: v.view, date: v.date, memo: v.memo,
    reps: v.reps, holdSec: v.holdSec, plank: v.plank, shapes: v.shapes, coachNote: v.coachNote,
  };
  const vf = new File([v.blob], `${base}.${ext}`, { type: v.blob.type || 'video/mp4' });
  const jf = new File([JSON.stringify(info)], `${base}.json`, { type: 'application/json' });
  const reps = v.reps?.length ? `${v.reps.length}회` : v.holdSec ? `${fmt(v.holdSec, 0)}초` : '';
  const text = `러스트 클리너 · ${EXN[v.exercise]} ${reps}${v.coachNote ? '\n코치 메모: ' + v.coachNote : ''}\n받은 영상과 .json 파일을 앱의 「불러오기」에서 함께 고르세요.`;
  try {
    if (navigator.canShare && navigator.canShare({ files: [vf, jf] })) { await navigator.share({ files: [vf, jf], title: '러스트 클리너', text }); return; }
    if (navigator.canShare && navigator.canShare({ files: [vf] })) {
      await navigator.share({ files: [vf], title: '러스트 클리너', text });
      download(jf); toast('결과 파일(.json)은 따로 저장했어요. 함께 보내 주세요'); return;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  download(vf); download(jf); toast('영상과 결과 파일을 저장했어요. 메신저로 함께 보내 주세요');
}
function download(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// ───────── 비교 ─────────
async function pickVideo(title, exceptId) {
  const vids = (await store.listVideos()).filter(v => v.id !== exceptId);
  return new Promise(res => {
    if (!vids.length) { toast('비교할 영상이 더 필요해요'); return res(null); }
    sheet(`<h3>${esc(title)}</h3><div class="list-pick">${vids.map(v => `<button data-id="${v.id}"><span class="pv" style="${v.thumb ? `background-image:url(${v.thumb})` : ''}"></span><span><b>${EXN[v.exercise]}</b>${v.demo ? ' <span class="badge">시범</span>' : ''}<br><span class="dim">${esc(v.date)} · ${v.reps?.length || 0}회</span></span></button>`).join('')}</div><button data-id="">닫기</button>`,
      (el, close) => el.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) { close(); res(b.dataset.id || null); } }));
  });
}
async function renderCompare(q) {
  setTitle('비교', true); setTab('home');
  let a = q.get('a'), b = q.get('b');
  if (!a) a = await pickVideo('첫 번째 영상 고르기');
  if (!a) { location.hash = '#/'; return; }
  if (!b) b = await pickVideo('함께 볼 영상 고르기 (지난 영상·시범)', a);
  if (!b) { location.hash = `#/v/${a}`; return; }
  history.replaceState(null, '', `#/compare?a=${a}&b=${b}`);
  const g = gen; const [A, B] = await Promise.all([store.getVideo(a), store.getVideo(b)]);
  if (g !== gen) return;
  view.innerHTML = '<div id="cmpRoot"></div>';
  const lab = v => `${EXN[v.exercise]} ${v.date}${v.demo ? ' (시범)' : ''}`;
  const m = await mod('compare');
  m.mountCompare($('#cmpRoot'), { a: { url: store.urlFor(A), label: lab(A), reps: A.reps || [] }, b: { url: store.urlFor(B), label: lab(B), reps: B.reps || [] }, mode: pref('cmpMode') || 'side' });
}

// ───────── 설정 ─────────
async function renderSettings() {
  setTitle('설정'); setTab('settings');
  const g = gen; const u = await store.usage();
  const mb = u ? `${(u.usage / 1048576).toFixed(0)}MB 사용 중` : '';
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  if (g !== gen) return;
  view.innerHTML = `<div class="stack" style="max-width:720px">
    ${iosNotice()}
    <div class="card stack"><b>요금제 미리 보기 <span class="badge">관리자</span></b>
      ${chipRow('plan', [['free', '무료'], ['plus', '플러스'], ['coach', '코치']], plan())}
      <span class="dim small">무료: 촬영·자동 세기·템포 소리·타이머 · 플러스: 비교·기록 그래프·자세 선 저장 · 코치: 원격 PT(회원 목록·숙제·피드백). 결제는 아직 없어요.</span></div>
    <div class="card stack"><b>저장 공간</b><span class="dim">${mb} · 영상은 이 폰 안에만 있어요 (서버로 보내지 않아요)</span>
      <button id="persist" ${persisted ? 'disabled' : ''}>${persisted ? '오래 보관 켜짐' : '영상 오래 보관 요청하기'}</button></div>
    <div class="card stack"><b>소리</b><span class="dim small">${IOS ? '아이폰은 진동이 안 돼서 소리와 화면 색으로 알려 줘요. 무음 스위치를 꺼 주세요.' : '소리·화면 색에 진동도 함께 쓸 수 있어요.'}</span>
      <button id="testSnd">소리 시험</button></div>
    <div class="card dim small">러스트 클리너는 운동 습관을 돕는 웰니스 앱이에요. ${SAFETY}.</div>
    <div class="card stack"><b>문제 기록</b><span class="dim small">앱에서 생긴 오류를 이 폰 안에만 남겨요(서버로 보내지 않아요). 문제가 있으면 복사해서 보내 주세요.</span>
      <span id="errCount" class="small"></span><div class="row"><button class="grow" id="errCopy">복사하기</button><button class="grow danger" id="errClear">지우기</button></div></div>
    <div class="card stack"><b>관리자</b><button id="adminOff" class="danger">관리자 모드 끄기</button></div>
    <button class="ghost dim" id="ver" style="border:0">버전 ${VERSION}</button>
  </div>`;
  bindIosNotice(view);
  bindChips(view, (n, val) => { pref('plan', val); toast('미리 보기 요금제: ' + ({ free: '무료', plus: '플러스', coach: '코치' }[val])); });
  $('#persist').onclick = async () => { const ok = await store.askPersist(); toast(ok ? '오래 보관이 켜졌어요' : IOS ? '홈 화면에 추가하면 더 오래 보관돼요' : '브라우저가 허락하지 않았어요'); renderSettings(); };
  $('#testSnd').onclick = async () => { await unlockAudio(); cue('down'); cue('hold', 0.5); cue('up', 0.9); flash('#d0642a'); vibrate([60, 40, 60]); };
  const errs = () => { try { return JSON.parse(localStorage.getItem('rc.errlog') || '[]'); } catch (e) { return []; } };
  $('#errCount').textContent = errs().length ? `최근 문제 ${errs().length}건 · 마지막 ${errs()[0].t.slice(0, 16).replace('T', ' ')}` : '기록된 문제가 없어요';
  $('#errCopy').onclick = async () => {
    const txt = `러스트 클리너 ${VERSION} 문제 기록\n` + errs().map(e => `[${e.t}] ${e.kind} @${e.at}\n${e.msg}\n${e.stack}\n${e.ua}`).join('\n---\n');
    try { await navigator.clipboard.writeText(txt); toast('복사했어요'); } catch (e) { sheet(`<h3>문제 기록</h3><textarea readonly style="min-height:240px">${esc(txt)}</textarea><button data-x>닫기</button>`, (el, close) => el.querySelector('[data-x]').onclick = close); }
  };
  $('#errClear').onclick = () => { pref('errlog', null); renderSettings(); };
  $('#adminOff').onclick = async () => { if (await confirmSheet('관리자 모드를 끌까요? 「곧 만나요」 화면만 보여요.', '끄기', true)) { pref('admin', null); location.hash = '#/'; location.reload(); } };
}

// ───────── 문제 기록 (폰 안에만 저장, 서버로 안 보냄) ─────────
function logProblem(kind, msg, stack) {
  try {
    const list = JSON.parse(localStorage.getItem('rc.errlog') || '[]');
    list.unshift({ t: new Date().toISOString(), kind, msg: String(msg || '').slice(0, 300), stack: String(stack || '').slice(0, 800), at: location.hash, ua: navigator.userAgent.slice(0, 120) });
    localStorage.setItem('rc.errlog', JSON.stringify(list.slice(0, 20)));
  } catch (e) {}
}
window.addEventListener('error', e => logProblem('오류', e.message, e.error && e.error.stack));
window.addEventListener('unhandledrejection', e => logProblem('처리 안 된 오류', e.reason && (e.reason.message || e.reason), e.reason && e.reason.stack));

// ───────── 시작 ─────────
async function boot() {
  if (!isAdmin()) return renderSoon();
  if (!started) await renderSplash();
  route();
}
boot();
