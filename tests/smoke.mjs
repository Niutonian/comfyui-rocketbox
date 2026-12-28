import { createServer } from 'vite';
import { chromium } from 'playwright';
const server = process.env.STUDIO_URL
  ? null
  : await createServer({ configFile: 'app/vite.config.js', server: { host: '127.0.0.1', port: 5194 } });
await server?.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const p = await browser.newPage({ viewport: { width: 1250, height: 820 } });
  p.on('request', (r) => {
    if (r.url().includes('.glb')) console.log(r.url());
  });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 180));
  });
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await p.goto(process.env.STUDIO_URL || server.resolvedUrls.local[0]);
  await p.waitForSelector('#lod-select', { timeout: 12000 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: 'out/check.jpg' });
  await p.selectOption('#quick-expression', 'smile');
  await p.click('[title=Sand]');
  await p.click('#btn-undo');
  if ((await p.getAttribute('body', 'data-background')) !== 'Mist') throw Error('Backdrop undo failed');
  await p.keyboard.press('h');
  if (await p.isVisible('#inspector')) throw Error('Clean view failed');
  await p.keyboard.press('h');
  await p.click('[data-tab=face]');
  if (!(await p.isVisible('[data-framing=face].active'))) throw Error('Face framing failed');
  await p.locator('#identity-jaw').fill('0.8', { timeout: 5000 });
  await p.click('[data-tab=expression]');
  await p.click('[data-preset=smile]');
  await p.click('[data-mode=clay]');
  await p.waitForTimeout(300);
  await p.screenshot({ path: 'out/clay.jpg' });
  await p.click('[data-mode=skin]');
  await p.click('[data-framing=body]');
  await p.click('[data-tab=proportions]');
  await p.click('[data-prop-preset=broad]');
  await p.click('[data-tab=pose]');
  await p.click('[data-pose-preset=wave]');
  await p.waitForTimeout(400);
  await p.screenshot({ path: 'out/body.jpg' });
  await p.selectOption('#clip-select', 'walk');
  await p.click('#btn-anim-stop');
  await p.click('[data-tab=avatar]');
  await p.selectOption('#outfits', 'Medical');
  await p.locator('.fc-avatar-card').last().click();
  await p.waitForFunction(() => document.querySelector('#status-avatar-name').textContent.includes('Medical'), null, {
    timeout: 8500,
  });
  await p.selectOption('#lod-select', 'high');
  await p.waitForFunction(() => document.querySelector('#status-lod-badge').textContent === 'high', null, {
    timeout: 8000,
  });
  for (const el of await p.locator('.fc-rail-btn').all()) await el.click();
  await p.click('#photo-tab');
  for (const [mode, expected] of [
    ['face', 'Close-up'],
    ['bust', 'Upper-body'],
    ['body', 'Full-body'],
  ]) {
    await p.click('[data-framing=' + mode + ']');
    if (!(await p.locator('#framing-note').textContent()).startsWith(expected))
      throw Error('Incorrect framing ' + mode);
  }
  await p.click('#example-style');
  const example = await p.inputValue('#style-text');
  const preview = p.locator('#framing-note');
  if (!(await preview.textContent()).includes(example)) throw Error('Missing style override');
  await p.check('[name=customOnly]');
  if ((await preview.textContent()) !== example) throw Error('Custom prompt altered');
  await p.click('#clear-style');
  if (!(await preview.textContent()).startsWith('Full-body')) throw Error('Default prompt not restored');
  console.log(await p.locator('footer').innerText());
  if (errors.length) throw Error(errors.join());
  await p.evaluate(() => {
    document.body.innerHTML = '<iframe src="./?node"></iframe>';
  });
  const frame = p.frames().at(-1);
  await frame.waitForFunction(() => window.rocketboxEditor !== undefined);
  const state = await frame.evaluate(() => window.rocketboxEditor.capture(512));
  (await import('node:fs')).writeFileSync('out/node.json', JSON.stringify(state));
} finally {
  await browser.close();
  await server?.close();
}
