import pw from '/opt/npm-tools/node_modules/playwright/index.js'; const { chromium } = pw;
import fs from 'node:fs'; import path from 'node:path';
const ROOT='/home/claude/scratch/light', OUT='/home/claude/scratch/light_out'; fs.mkdirSync(OUT,{recursive:true});
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json'};
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--autoplay-policy=no-user-gesture-required']});
const errs=[];
for (const theme of ['light','dark']) {
  const ctx=await b.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
  await ctx.route('http://rc.test/**',r=>{const f=path.join(ROOT,new URL(r.request().url()).pathname);if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:T[path.extname(f)]||'application/octet-stream'})});
  const pg=await ctx.newPage(); pg.on('pageerror',e=>errs.push(e.message));
  await pg.addInitScript(t=>{const f=()=>{document.documentElement.dataset.theme=t}; if(document.documentElement) f(); else document.addEventListener('readystatechange',f,{once:true}); try{localStorage.setItem('rc.iosNoticeOff','1')}catch(e){}}, theme);
  await pg.goto('http://rc.test/index.html#/'); await pg.waitForTimeout(400);
  for(let i=0;i<5;i++) await pg.click('#ver');
  await pg.waitForTimeout(300); await pg.screenshot({path:`${OUT}/${theme}-0splash.png`});
  await pg.click('#startBtn'); await pg.waitForTimeout(500);
  await pg.screenshot({path:`${OUT}/${theme}-1home.png`});
  await pg.evaluate(()=>location.hash='#/import'); await pg.waitForTimeout(400);
  pg.once('filechooser',fc=>fc.setFiles('/home/claude/scratch/flow/squat.mp4')); await pg.click('#pick');
  await pg.waitForTimeout(800); await pg.waitForFunction(()=>document.querySelector('#prog')?.hidden && document.querySelector('.replist'),null,{timeout:120000}).catch(()=>errs.push('analysis timeout'));
  await pg.evaluate(()=>{const v=document.querySelector('#vid'); if(v) v.currentTime=1.5;}); await pg.waitForTimeout(600);
  await pg.screenshot({path:`${OUT}/${theme}-2result.png`});
  for (const [h,n] of [['#/tempo','3tempo'],['#/timer','4timer'],['#/records','5records'],['#/settings','6settings']]) {
    await pg.evaluate(x=>location.hash=x,h); await pg.waitForTimeout(900);
    await pg.screenshot({path:`${OUT}/${theme}-${n}.png`});
  }
  await ctx.close();
}
await b.close(); console.log(errs.length?errs.join('\n'):'오류 없음');
