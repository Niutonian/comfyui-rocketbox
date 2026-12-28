import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 940 } });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await p.goto(process.env.STUDIO_URL || 'http://127.0.0.1:8188/rocketbox/app/');
  await p.waitForSelector('#lod-select');
  await p.click('#photo-tab');
  const photos = p.locator('#photos button');
  const range = p.locator('.proof input');
  const pair = p.locator('.proof select');
  const wait = () =>
    p.waitForFunction(() =>
      [...document.querySelectorAll('.proof-layer img')].every((i) => i.complete && i.naturalWidth),
    );
  await photos.filter({ hasNotText: '2×' }).first().click();
  await wait();
  assert.equal(await pair.inputValue(), 'render');
  const rect = await range.boundingBox();
  const drag = async (a, b) => {
    await p.mouse.move(rect.x + a * rect.width, rect.y + rect.height / 2);
    await p.mouse.down();
    await p.mouse.move(rect.x + b * rect.width, rect.y + rect.height / 2, { steps: 8 });
    await p.mouse.up();
    assert(Math.abs(Number(await range.inputValue()) - b * 100) < 1);
  };
  await drag(0.5, 0.2);
  await drag(0.2, 0.8);
  await range.press('ArrowLeft');
  assert(Math.abs(Number(await range.inputValue()) - 79) < 1);
  await p.click('#proof-center');
  await p.screenshot({ path: 'out/slider.jpg' });
  await photos.filter({ hasText: '2×' }).first().click();
  await wait();
  console.log(await p.locator('.proof-caption').allTextContents());
  assert.equal(await pair.inputValue(), 'upscale');
  await p.click('#proof-native');
  assert(
    await p
      .locator('.proof-right img')
      .evaluate((img) => Math.abs(img.getBoundingClientRect().width * devicePixelRatio - img.naturalWidth) < 1),
  );
  await p.click('#proof-fit');
  await p.click('#zoom-in');
  await p.click('#zoom-in');
  await drag(0.5, 0.35);
  await p.mouse.move(rect.x + rect.width * 0.65, rect.y + rect.height * 0.25);
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width * 0.55, rect.y + rect.height * 0.45, { steps: 4 });
  await p.mouse.up();
  const transforms = await p
    .locator('.proof-layer img')
    .evaluateAll((imgs) => imgs.map((img) => getComputedStyle(img).transform));
  console.log(transforms);
  assert.equal(transforms[0], transforms[1]);
  assert(!transforms[0].endsWith('0, 0)'));
  await p.screenshot({ path: 'out/zoom.jpg' });
  for (const key of ['all', 'render', 'upscale']) {
    await pair.selectOption(key);
    await wait();
  }
  await p.click('#before');
  assert(await range.isHidden());
  await p.click('#after');
  await p.click('#compare');
  await p.click('#proof-fit');
  await p.click('#proof-center');
  await p.click('#proof-expand');
  await p.waitForFunction(() => document.fullscreenElement);
  await p.click('#proof-expand');
  await p.waitForFunction(() => !document.fullscreenElement);
  await p.click('#proof-close');
  assert(await range.isHidden());
  assert.deepEqual(errors, []);
  console.log('Viewer checks passed');
} finally {
  await browser.close();
}
