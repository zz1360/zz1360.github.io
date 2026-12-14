const assert = require('node:assert/strict');
const { chromium } = require('/Users/zhangzhuang/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const origin = process.env.SITE_ORIGIN || 'http://127.0.0.1:8930';
const executablePath = '/Users/zhangzhuang/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const assets = /\/station(?:[-a-z0-9]+)?\.(avif|webp)(?:\?|$)/;
function setup(page, saveData, saved) {
  return page.addInitScript(({ saveData, saved }) => {
    Object.defineProperty(navigator, 'connection', { value: Object.assign(new EventTarget(), { saveData, effectiveType: '4g' }) });
    if (saved) localStorage.setItem('bit-tavern-station-season', saved);
  }, { saveData, saved });
}
const photo = (page, file) => page.locator('.background-photo[src$="' + file + '"]');
(async () => {
  const browser = await chromium.launch({ executablePath });
  try {
    const web = await browser.newPage({viewport:{width:1440,height:900}, reducedMotion:'reduce'});
    await setup(web,false,null);
    const requests = [];
    web.on('request', r => { if (assets.test(r.url())) requests.push(new URL(r.url()).pathname.split('/').pop()); });
    let releaseSpring;
    const holdSpring = new Promise(resolve => { releaseSpring = resolve; });
    await web.route('**/station-fast-v1.avif', async route => { await holdSpring; await route.continue(); });
    const springRequest = web.waitForRequest('**/station-fast-v1.avif');
    await web.goto(origin + '/', { waitUntil:'domcontentloaded' });
    await springRequest;
    await web.waitForTimeout(1250);
    assert.deepEqual(requests,['station-fast-v1.avif'],'no other image competes ahead of spring');
    releaseSpring();
    await photo(web,'station-fast-v1.avif').waitFor();
    const summerWarm = web.waitForResponse('**/station-summer-fast-v1.avif');
    await summerWarm;
    await web.click('[data-season-choice="summer"]');
    await photo(web,'station-summer-fast-v1.avif').waitFor();
    assert.equal(requests.filter(n=>n==='station-summer-fast-v1.avif').length,1,'prefetch shared with click');

    const mobile = await browser.newPage({viewport:{width:390,height:844}, reducedMotion:'reduce'});
    await setup(mobile,true,'autumn');
    const mobileRequests=[];
    mobile.on('request',r=>{if(assets.test(r.url())) mobileRequests.push(new URL(r.url()).pathname.split('/').pop());});
    await mobile.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await photo(mobile,'station-autumn-mobile-fast-v1.avif').waitFor();
    await mobile.waitForTimeout(1400);
    assert.deepEqual(mobileRequests,['station-autumn-mobile-fast-v1.avif'],'saved season only on data saver');
    let releaseWinter;
    const holdWinter = new Promise(resolve => { releaseWinter = resolve; });
    await mobile.route('**/station-winter-lights-mobile-fast-v1.avif',async route=>{await holdWinter;await route.continue();});
    const winter = mobile.waitForRequest('**/station-winter-lights-mobile-fast-v1.avif');
    await mobile.click('[data-season-choice="winter"]');
    await winter;
    assert(await photo(mobile,'station-autumn-mobile-fast-v1.avif').isVisible(),'retain old clear scene during switch');
    assert.equal(await mobile.locator('.season-control').getAttribute('aria-busy'),'true');
    releaseWinter();
    await photo(mobile,'station-winter-lights-mobile-fast-v1.avif').waitFor();

    const fallback=await browser.newPage({reducedMotion:'reduce'});
    await setup(fallback,true,null);
    await fallback.route('**/station-fast-v1.avif',route=>route.abort());
    await fallback.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await photo(fallback,'station.webp').waitFor();
    assert.equal(await fallback.locator('[data-season-choice="spring"]').getAttribute('aria-pressed'),'true');
    console.log('AVIF: first image isolated and saved mobile season respected; idle warming reuses request, data saver skips it, clear scene held and WebP fallback works.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exit(1);});
