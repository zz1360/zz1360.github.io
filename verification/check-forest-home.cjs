const assert = require('node:assert/strict');
const { chromium } = require('/Users/zhangzhuang/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const origin = process.env.SITE_ORIGIN || 'http://127.0.0.1:8930';
const chrome = process.env.CHROMIUM_EXECUTABLE || '/Users/zhangzhuang/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

(async () => {
  const browser = await chromium.launch({ executablePath: chrome });
  const errors = [];
  try {
    for (const viewport of [{ width: 1600, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 700 }]) {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => { if (response.url().startsWith(origin) && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
      await page.goto(origin + '/', { waitUntil: 'networkidle' });
      assert.equal(await page.locator('.brand, .tavern-room').count(), 0);
      assert.deepEqual(await page.locator('.nav a').evaluateAll(links => links.map(link => [link.textContent.trim(), new URL(link.href).pathname])), [['博客文章', '/blog/'], ['D&D 世界百科', '/dnd/']]);
      const sign = page.locator('.station-sign');
      assert.equal(await sign.getAttribute('data-active'), 'stations');
      const map = page.getByRole('button', { name: /放大线路图/ });
      assert.match(await map.innerText(), /放大线路图/);
      await map.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.route-dialog').evaluate(dialog => dialog.open), true);
      assert(await page.locator('.route-close').evaluate(el => document.activeElement === el));
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.route-dialog').evaluate(dialog => dialog.open), false);
      assert(await map.evaluate(el => document.activeElement === el), 'Escape returns focus to map trigger');
      await page.locator('.sign-next').click();
      await sign.and(page.locator('[data-active="soda"]')).waitFor();
      assert.equal(await sign.getAttribute('data-active'), 'soda');
      const soda = sign.locator('[data-screen="soda"]');
      assert(await soda.isVisible());
      assert.match(await soda.evaluate(panel => getComputedStyle(panel).backgroundImage), /ad-moonlight\.webp/);
      await page.locator('.sign-prev').click();
      assert.equal(await sign.getAttribute('data-active'), 'stations');
      // EasyList's cosmetic rule previously hid the entire Starlight Post panel.
      await page.addStyleTag({ content: '.ad-post { display: none !important; }' });
      await page.locator('.sign-prev').click();
      await sign.and(page.locator('[data-active="post"]')).waitFor();
      const post = sign.locator('[data-screen="post"]');
      assert(await post.getByText('星光邮局', { exact: true }).isVisible());
      assert.match(await post.evaluate(panel => getComputedStyle(panel).backgroundImage), /ad-post\.webp/);
      assert.equal(await sign.locator('[data-page="post"]').getAttribute('aria-current'), 'true');
      await post.click();
      assert.equal(await sign.getAttribute('data-active'), 'stations');
      const rect = await sign.boundingBox();
      await page.mouse.move(rect.x + rect.width * .75, rect.y + rect.height * .5);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width * .2, rect.y + rect.height * .5, { steps: 6 });
      await page.mouse.up();
      await sign.and(page.locator('[data-active="soda"]')).waitFor();
      assert.equal(await sign.getAttribute('data-active'), 'soda');
      assert.equal(await page.locator('.route-dialog').evaluate(dialog => dialog.open), false);
      assert.equal(await page.locator('#motion').innerText(), '播放动画');
      assert.equal(await page.locator('#motion').getAttribute('aria-pressed'), null);
      const controls = await page.locator('footer > *').evaluateAll(elements => elements.map(element => {
        const r = element.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      }));
      assert(controls.every(r => r.left >= 0 && r.right <= viewport.width && r.top >= 0 && r.bottom <= viewport.height));
      await page.close();
    }
    // Test hit targets, not just their boxes: the old footer covered autumn/winter at these widths.
    for (const viewport of [{width:320,height:568}, {width:390,height:844}, {width:481,height:700}, {width:500,height:800}, {width:540,height:780}, {width:568,height:320}]) {
      const mobilePage = await browser.newPage({ viewport, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await mobilePage.goto(origin + '/', { waitUntil:'domcontentloaded' });
      await mobilePage.locator('.background-photo').waitFor();
      const boxes = await mobilePage.locator('.controls-dock > .season-control, .controls-dock > footer').evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()));
      assert.equal(boxes.length, 2, JSON.stringify(viewport));
      const [season, footer] = boxes;
      assert(season.right <= footer.left || footer.right <= season.left || season.bottom <= footer.top || footer.bottom <= season.top,
        'season/footer overlap at ' + JSON.stringify(viewport));
      assert(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
      const checks = mobilePage.locator('[data-season-choice], #speed, #next, #motion');
      for (const control of await checks.all()) {
        await control.scrollIntoViewIfNeeded();
        await mobilePage.waitForFunction(el => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return Boolean(hit && el.contains(hit));
        }, await control.elementHandle(), {timeout:3000});
      }
      for (const seasonId of ['autumn', 'winter']) {
        const choice = mobilePage.locator('[data-season-choice="' + seasonId + '"]');
        await choice.tap({timeout:3000});
        await mobilePage.waitForFunction(id => document.documentElement.dataset.stationSeason === id, seasonId);
        assert.equal(await choice.getAttribute('aria-pressed'), 'true');
      }
      if (viewport.height === 320) {
        const sign = mobilePage.locator('.station-sign');
        await sign.scrollIntoViewIfNeeded();
        const wasConsumed = await sign.evaluate(el => [new WheelEvent('wheel', {deltaY:120,bubbles:true,cancelable:true}), new WheelEvent('wheel', {deltaX:120,ctrlKey:true,bubbles:true,cancelable:true})].map(event => !el.dispatchEvent(event)));
        assert.deepEqual(wasConsumed, [false,false], 'normal vertical scroll and pinch/zoom must not be consumed by the carousel');
        assert.equal(await sign.getAttribute('data-active'), 'stations');
        const rect = await sign.boundingBox();
        if (await mobilePage.evaluate(() => document.documentElement.scrollHeight > innerHeight && scrollY < document.documentElement.scrollHeight - innerHeight)) {
          const before = await mobilePage.evaluate(() => scrollY);
          await mobilePage.mouse.move(rect.x + rect.width / 2, Math.min(viewport.height - 1, rect.y + rect.height / 2));
          await mobilePage.mouse.wheel(0, 230);
          await mobilePage.waitForFunction(y => scrollY > y, before, {timeout:3000});
          assert.equal(await sign.getAttribute('data-active'), 'stations', 'real scrolling must not flip the carousel');
        }
      }
      await mobilePage.close();
    }
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await page.goto(origin + '/', { waitUntil: 'networkidle' });
    const sign = page.locator('.station-sign'), rect = await sign.boundingBox(), cdp = await page.context().newCDPSession(page);
    const y = rect.y + rect.height * .5, start = rect.x + rect.width * .8, end = rect.x + rect.width * .2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start + (end - start) * i / 6, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sign.and(page.locator('[data-active="soda"]')).waitFor();
    assert.equal(await sign.getAttribute('data-active'), 'soda');
    await page.locator('.sign-prev').tap();
    await page.locator('.map-trigger').tap();
    assert.equal(await page.locator('.route-dialog').evaluate(dialog => dialog.open), true);
    await page.close();
    const motionCases = await browser.newPage({ reducedMotion: 'reduce' });
    const vehicleRequests = [];
    motionCases.on('request', request => {
      if (/(?:-layered(?:-v1)?\.(?:webp|png)|window-(?:red|blue|bus)\.svg|bus-glass\.svg)$/.test(request.url())) {
        vehicleRequests.push(request.url());
      }
    });
    const motion = motionCases.locator('#motion');
    const vehicle = motionCases.locator('#vehicle');
    const next = motionCases.locator('#next');
    await motionCases.goto(origin + '/', { waitUntil: 'networkidle' });
    await motionCases.locator('.background-photo').waitFor();
    assert.equal(await motion.innerText(), '播放动画');
    assert(await vehicle.isHidden());
    assert(await next.isDisabled());
    assert.deepEqual(vehicleRequests, [], 'reduced motion should not fetch vehicles before play');

    await motion.click();
    await vehicle.waitFor();
    assert(vehicleRequests.some(url => url.endsWith('red-layered-v1.webp')));
    assert.equal(await motion.innerText(), '暂停动画');
    await motion.click();
    const stoppedTransform = await vehicle.evaluate(el => el.style.transform);
    await motionCases.waitForFunction(() => Number(getComputedStyle(document.querySelector('.road-layer')).opacity) === 0);
    const arrows = motionCases.locator('.sign-prev, .sign-next');
    assert(await arrows.evaluateAll(elements => elements.every(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })), 'paused traffic should not make the carousel controls unreachable');
    for (const preference of ['no-preference', 'reduce', 'no-preference']) {
      await motionCases.evaluate(() => {
        window.motionChange = new Promise(resolve => {
          matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => resolve(), { once: true });
        });
      });
      await motionCases.emulateMedia({ reducedMotion: preference });
      await motionCases.evaluate(() => window.motionChange);
      assert.equal(await motion.innerText(), '播放动画', 'OS change must not override manual pause');
      assert(await next.isDisabled());
      assert.equal(await vehicle.evaluate(el => el.style.transform), stoppedTransform);
    }
    await motion.click();
    await motionCases.waitForFunction(value => document.querySelector('#vehicle').style.transform !== value, stoppedTransform);
    await motionCases.emulateMedia({ reducedMotion: 'reduce' });
    await motionCases.waitForFunction(() => document.querySelector('#motion').textContent.trim() === '播放动画');
    assert(await next.isDisabled());
    await motionCases.close();

    for (const url of ['/blog/', '/dnd/', '/assets/forest-station/station.webp']) {
      const response = await browser.newPage().then(async p => { const r = await p.goto(origin + url); await p.close(); return r.status(); });
      assert.equal(response, 200, url);
    }
    assert.deepEqual(errors, []);
    console.log('Forest home: desktop, mobile, routes, carousel, map and reduced motion passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
