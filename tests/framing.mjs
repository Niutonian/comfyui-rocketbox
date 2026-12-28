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
  await p.goto(process.env.STUDIO_URL || 'http://127.0.0.1:8188/rocketbox/app/');
  await p.waitForSelector('#lod-select');

  await tap('#photo-tab');
  const note = p.locator('#framing-note');
  assert.match(await note.textContent(), /^Full-body/);
  const { width: w, height: h } = await p.locator('canvas').boundingBox();
  const points = (d, y) => [
    [w / 2 - d, y],
    [w / 2 + d, y],
  ];
  await touch('touchStart', ...points(55, h * 0.29));
  for (let step = 1; step <= 8; step++) await touch('touchMove', ...points(55, h * (0.29 + (step * 0.3) / 8)));
  await end();
  await p.waitForTimeout(1400);
  await pinch('canvas');
  await pinch('canvas');
  await touch('touchStart', ...points(60, h / 2));
  for (let d = 65; d <= 76; d += 5) await touch('touchMove', ...points(d, h / 2));
  await end();
  await shot('pinched');
  console.log(await note.textContent());
  assert.match(await note.textContent(), /^Close-up/);
  await tap('#example-style');
  assert.match(await note.textContent(), /close-up face crop/);
  await tap('#clear-style');
  const requests = [];
  if (!process.env.LIVE_RENDER) {
    await p.route('**/prompt', (route) => {
      requests.push(route.request().postDataJSON().prompt);
      return route.fulfill({ json: { prompt_id: 'test-' + requests.length } });
    });
    await p.route('**/history/test-*', (route) =>
      route.fulfill({
        json: {
          [route.request().url().split('/').pop()]: {
            outputs: { 63: { images: [{ filename: 'guide.png' }] }, 9: { images: [{ filename: 'photo.png' }] } },
          },
        },
      }),
    );
    await p.route('**/view?filename=*.png*', (route) =>
      route.fulfill({ path: 'out/pinched.jpg', contentType: 'image/jpeg' }),
    );
    await p.route('**/rocketbox/app/gallery', (route) => route.fulfill({ json: { entries: [] } }));
  } else
    p.on('request', (req) => {
      if (req.url().endsWith('/prompt')) requests.push(req.postDataJSON().prompt);
    });
  await tap('#generate');
  await p.waitForFunction(() => !document.querySelector('#generate').disabled, null, { timeout: 240000 });
  console.log(await p.locator('.photo-form [role=status]').textContent());
  assert.equal(requests.length, 2);
  const state = JSON.parse(requests[0][60].inputs.state_json);
  console.log(state.framing, state.face);
  assert.equal(state.framing.preset, 'body');
  assert.equal(state.framing.mode, 'face');
  assert.match(requests[1][4].inputs.prompt, /^Close-up/);
  assert(!requests[1][4].inputs.prompt.includes('head to toe'));
  await shot('pinchresult');
  await tap('#edit');
  assert.match(await note.textContent(), /^Close-up/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
