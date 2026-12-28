import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const p = await browser.newPage({
    viewport: { width: 820, height: 1100 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const session = await p.context().newCDPSession(p);
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  p.setDefaultTimeout(10000);
  const touch = (type, ...points) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const end = () => touch('touchEnd');
  const shot = async (n) => {
    await p.waitForTimeout(500);
    await p.screenshot({ path: 'out/' + n + '.jpg', quality: 90, scale: 'css' });
  };
  const tap = async (selector) => p.locator(selector).first().tap();
  const pinch = async (selector) => {
    const rect = await p.locator(selector).boundingBox(),
      x = rect.x + rect.width * 0.5,
      y = rect.y + rect.height * 0.5;
    await touch('touchStart', [x - 54, y], [x + 54, y]);
    for (let d = 62; d <= 110; d += 12) await touch('touchMove', [x - d, y], [x + d, y]);
    await end();
  };
  const swipe = async (selector, a, b) => {
    const rect = await p.locator(selector).first().boundingBox(),
      y = rect.y + rect.height / 2;
    await touch('touchStart', [rect.x + a * rect.width, y]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [rect.x + (a + ((b - a) * i) / 5) * rect.width, y]);
    await end();
  };
  await p.goto(process.env.STUDIO_URL || 'http://127.0.0.1:8188/rocketbox/app/');
  await p.waitForSelector('#lod-select');
  await shot('portrait');
  await swipe('canvas', 0.45, 0.62);
  await pinch('canvas');
  await shot('gesture');
  await tap('#studio-toggle');
  await tap('#quick-fit');
  await tap('canvas');
  await tap('[data-tab=face]');
  await swipe('#identity-jaw', 0.5, 0.85);
  assert(Number(await p.inputValue('#identity-jaw')) > 0.4);
  await tap('#identity output');
  assert.equal(Number(await p.inputValue('#identity-jaw')), 0);
  await p.setViewportSize({ width: 1180, height: 760 });
  await shot('landscape');
  await tap('#photo-tab');
  await tap('#photos button');
  const range = p.locator('.proof input');
  await swipe('.proof-frame', 0.5, 0.3);
  assert(Math.abs(Number(await range.inputValue()) - 30) < 2);
  await pinch('.proof-frame');
  assert(Math.abs(Number(await range.inputValue()) - 30) < 2);
  const zoom = await p.locator('.proof output').innerText();
  console.log('Pinch', zoom);
  assert(parseInt(zoom) > 175);
  await swipe('.proof-frame', 0.3, 0.65);
  assert(Math.abs(Number(await range.inputValue()) - 65) < 2);
  await swipe('.proof-frame', 0.2, 0.35);
  const transform = await p
    .locator('.proof-layer img')
    .evaluateAll((imgs) => imgs.map((img) => getComputedStyle(img).transform));
  console.log(transform);
  assert.equal(transform[0], transform[1]);
  await shot('ipadviewer');
  await p.setViewportSize({ width: 768, height: 960 });
  await shot('ipadviewer2');
  await tap('#proof-close');
  await tap('[data-tab=pose]');
  await p.setViewportSize({ width: 1024, height: 690 });
  await shot('mini');
  assert.deepEqual(errors, []);
  console.log('Tablet checks passed');
} finally {
  await browser.close();
}
