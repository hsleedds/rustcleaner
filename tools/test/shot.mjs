// 앱 화면을 세 가지 크기로 찍는 시험 (파일은 디스크에서 바로 제공, 서버 없음)
import pw from '/opt/npm-tools/node_modules/playwright/index.js'; const { chromium } = pw;
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.argv[2];            // 앱 폴더
const OUT = process.argv[3];             // 스크린샷 폴더
const ROUTES = (process.argv[4] || '#/').split(',');
const SIZES = { fold_open: [884, 1104], fold_closed: [390, 860], iphone: [393, 852] };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
for (const [name, [w, h]] of Object.entries(SIZES)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true,
    userAgent: name === 'iphone' ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' : undefined });
  await ctx.grantPermissions(['camera']);
  await ctx.route('http://rc.test/**', r => {
    const u = new URL(r.request().url()); let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${name} console: ${m.text()}`); });
  await page.goto('http://rc.test/index.html#/');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}-00-soon.png` });
  // 화면에서 「버전」 글자 5번 탭 (관리자 모드 켜는 실제 동작)
  for (let i = 0; i < 5; i++) await page.click('#ver');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}-01-splash.png` });
  await page.click('#startBtn');
  let i = 2;
  for (const r of ROUTES) {
    await page.evaluate(h => { location.hash = h; }, r);
    await page.waitForTimeout(1500);
    const safe = r.replace(/[^a-z0-9]+/gi, '_');
    await page.screenshot({ path: `${OUT}/${name}-${String(i++).padStart(2, '0')}${safe}.png`, fullPage: true });
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? '오류:\n' + errors.join('\n') : '오류 없음');
