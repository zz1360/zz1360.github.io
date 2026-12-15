const assert = require('node:assert/strict');
const { chromium } = require('/Users/zhangzhuang/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const origin = process.env.SITE_ORIGIN || 'http://127.0.0.1:8930';
const executablePath = process.env.CHROMIUM_EXECUTABLE || '/Users/zhangzhuang/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const assets = /\/station(?:[-a-z0-9]+)?\.(avif|webp)(?:\?|$)/;
const decoration = /(?:-layered(?:-v1)?\.(?:png|webp)|window-(?:red|blue|bus)\.svg|bus-glass\.svg|ad-(?:moonlight|post)\.webp)(?:\?|$)/;
function setup(page, saveData, saved, effectiveType = '4g') {
  return page.addInitScript(({ saveData, saved, effectiveType }) => {
    Object.defineProperty(navigator, 'connection', { value: Object.assign(new EventTarget(), { saveData, effectiveType }) });
    if (saved) localStorage.setItem('bit-tavern-station-season', saved);
  }, { saveData, saved, effectiveType });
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
    const homeResponse = await web.goto(origin + '/', { waitUntil:'domcontentloaded' });
    const html = await homeResponse.text();
    assert(!html.includes('data:image/webp;base64'), 'HTML must not carry eight seasonal WebP previews');
    assert(html.length < 24000, 'first-screen HTML should remain compact');
    await springRequest;
    assert.equal(await web.locator('.background-photo').count(), 0);
    assert.equal(await web.locator('.station-status').innerText(), '正在加载春景…');
    assert.equal(await web.locator('[data-season-choice="spring"]').getAttribute('data-loading'), 'true');
    const placeholder = await web.locator('.background').evaluate(el => getComputedStyle(el).backgroundImage);
    assert.match(placeholder, /gradient/, 'keep a stand-in without embedding an image in HTML');
    await web.waitForTimeout(1250);
    assert.deepEqual(requests,['station-fast-v1.avif'],'no other image competes ahead of spring');
    releaseSpring();
    await photo(web,'station-fast-v1.avif').waitFor();
    const summerWarm = web.waitForResponse('**/station-summer-fast-v1.avif');
    await summerWarm;
    await web.click('[data-season-choice="summer"]');
    await photo(web,'station-summer-fast-v1.avif').waitFor();
    assert.equal(requests.filter(n=>n==='station-summer-fast-v1.avif').length,1,'prefetch shared with click');
    console.log('Homepage HTML:', Buffer.byteLength(html), 'bytes before content encoding.');
    await web.close();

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
    assert.equal(await mobile.locator('.season-options').getAttribute('aria-busy'),'true');
    assert.equal(await mobile.locator('.station-status').innerText(),'正在加载冬景…');
    assert.equal(await mobile.locator('[data-season-choice="autumn"]').getAttribute('aria-pressed'),'true');
    assert.equal(await mobile.locator('[data-season-choice="winter"]').getAttribute('aria-pressed'),'false');
    assert.equal(await mobile.locator('[data-season-choice="winter"]').getAttribute('data-loading'),'true');
    releaseWinter();
    await photo(mobile,'station-winter-lights-mobile-fast-v1.avif').waitFor();
    assert.equal(await mobile.locator('[data-season-choice="winter"]').getAttribute('aria-pressed'),'true');
    assert.equal(await mobile.locator('[data-season-choice="winter"]').getAttribute('data-loading'),null);
    assert.equal(await mobile.locator('.station-status').innerText(),'');
    let failSummer = true;
    await mobile.route(/\/station-summer-mobile(?:-fast-v1)?\.(?:avif|webp)(?:\?|$)/, route => failSummer ? route.abort() : route.continue());
    await mobile.click('[data-season-choice="summer"]');
    const retrySummer = mobile.locator('[data-season-retry]');
    await retrySummer.waitFor();
    assert.equal(await mobile.locator('.station-status').innerText(),'夏景加载失败。');
    assert(await photo(mobile,'station-winter-lights-mobile-fast-v1.avif').isVisible(),'failed switch must retain the previous clear photo');
    assert.equal(await mobile.locator('[data-season-choice="winter"]').getAttribute('aria-pressed'),'true');
    failSummer = false;
    await retrySummer.click();
    await photo(mobile,'station-summer-mobile-fast-v1.avif').waitFor();
    await retrySummer.waitFor({state:'hidden'});
    await mobile.close();

    const fallback=await browser.newPage({reducedMotion:'reduce'});
    await setup(fallback,true,null);
    await fallback.route('**/station-fast-v1.avif',route=>route.abort());
    await fallback.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await photo(fallback,'station.webp').waitFor();
    assert.equal(await fallback.locator('[data-season-choice="spring"]').getAttribute('aria-pressed'),'true');
    await fallback.close();

    const offlineFirst = await browser.newPage({viewport:{width:1440,height:900}});
    let failSpring = true;
    const earlyDecorations = [];
    offlineFirst.on('request',r=>{if (decoration.test(r.url())) earlyDecorations.push(new URL(r.url()).pathname.split('/').pop());});
    await offlineFirst.route(/\/station(?:-fast-v1)?\.(?:avif|webp)(?:\?|$)/, route => failSpring ? route.abort() : route.continue());
    await offlineFirst.goto(origin+'/',{waitUntil:'domcontentloaded'});
    const retryFirst = offlineFirst.locator('[data-season-retry]');
    await retryFirst.waitFor();
    assert.equal(await offlineFirst.locator('.station-status').innerText(),'春景加载失败。');
    assert.equal(await offlineFirst.locator('.background-photo').count(),0);
    assert.equal(await offlineFirst.locator('[data-season-choice="spring"]').getAttribute('aria-pressed'),'false');
    assert.deepEqual(earlyDecorations,[],'no traffic or ads before a first-time clear background can be shown');
    failSpring = false;
    await retryFirst.focus();
    await offlineFirst.keyboard.press('Enter');
    await photo(offlineFirst,'station-fast-v1.avif').waitFor();
    assert(await offlineFirst.locator('[data-season-choice="spring"]').evaluate(el => document.activeElement === el));
    assert.equal(await offlineFirst.locator('.station-status').innerText(),'');
    await offlineFirst.close();

    for (const [saveData, effectiveType] of [[true,'4g'], [false,'3g'], [false,'2g'], [false,'slow-2g']]) {
      const constrained = await browser.newPage({viewport:{width:390,height:844}, reducedMotion:'no-preference'});
      await setup(constrained,saveData,null,effectiveType);
      const extras = [], backgrounds = [];
      constrained.on('request',r=>{
        const url = r.url();
        if (decoration.test(url)) extras.push(new URL(url).pathname.split('/').pop());
        if (assets.test(url)) backgrounds.push(new URL(url).pathname.split('/').pop());
      });
      await constrained.goto(origin+'/',{waitUntil:'domcontentloaded'});
      await photo(constrained,'station-mobile-fast-v1.avif').waitFor();
      const motion = constrained.locator('#motion');
      assert.equal(await motion.innerText(),'播放动画');
      await constrained.waitForTimeout(1300); // let any automatic background warming become observable
      assert.deepEqual(extras,[],'slow or save-data must not fetch automatic traffic or posters');
      assert.deepEqual(backgrounds,['station-mobile-fast-v1.avif'],'slow or save-data must not warm other seasons');
      assert(await constrained.locator('#vehicle').isHidden());
      // Keep manual posters available even when automatic fetch is disabled.
      await constrained.locator('.sign-next').click();
      await constrained.locator('.station-sign[data-active="soda"]').waitFor();
      assert.deepEqual(extras,['ad-moonlight.webp']);
      await constrained.locator('.sign-prev').click();
      await constrained.locator('.station-sign[data-active="stations"]').waitFor();
      if (effectiveType === '3g') {
        // An explicitly requested demo should try WebP and recover through the PNG fallback.
        await constrained.route('**/red-layered-v1.webp', route=>route.abort());
      }
      await motion.click();
      await constrained.locator('#vehicle').waitFor();
      assert(extras.includes('red-layered-v1.webp'));
      assert.equal(extras.includes('red-layered.png'),effectiveType==='3g');
      const expectedBody = effectiveType==='3g' ? 'red-layered.png' : 'red-layered-v1.webp';
      assert((await constrained.locator('#vehicle-image').getAttribute('src')).endsWith(expectedBody));
      assert((await constrained.locator('#wheel-1').evaluate(el=>el.style.backgroundImage)).includes(expectedBody));
      await constrained.close();
    }
    console.log('Homepage loading: current image isolated, prefetch shared; state and retry correct for initial/switch failure; constrained data defers decorations; WebP circuit falls back to PNG.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exit(1);});
