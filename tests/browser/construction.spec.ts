import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import rules from '../../game-data/rules.json' with { type: 'json' };
import { createViewport, INCHES_PER_FOOT } from '../../src/viewport';

test.use({ viewport: { width: 1365, height: 900 } });

async function siteClick(page: Page, xIn: number, yIn: number) {
  const site = page.locator('#site-canvas');
  const { width, height } = (await site.boundingBox())!;
  const viewport = createViewport(width, height, rules.editor.playableBoundsFt);
  await site.click({ position: viewport.toScreen(xIn / INCHES_PER_FOOT, yIn / INCHES_PER_FOOT) });
}

async function build(page: Page, part: string, x: number, y: number) {
  await page.getByRole('button', { name: part, exact: true }).click();
  await siteClick(page, x, y);
}

async function completeEarthquake(page: Page, installClock = true) {
  const site = page.locator('#site-canvas');
  const initialFrame = await site.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  if (installClock) await page.clock.install();
  await page.getByRole('button', { name: 'Start Test' }).click();
  await page.clock.runFor(2_000);
  const title = await page.locator('#run-title').textContent();
  if (title === 'Earthquake shaking in progress' || title === 'Post-earthquake settling') {
    await expect(page.locator('#editor')).toBeHidden();
    await expect(page.locator('.scene-tools')).toBeHidden();
    await expect(page.locator('#stress-legend')).toBeVisible();
    await expect(page.locator('#run-summary')).toContainText('Ground displacement:');
    await expect(page.locator('#run-summary')).not.toContainText('Peak input acceleration: 0 ft/s².');
    const shakenFrame = await site.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
    expect(shakenFrame).not.toBe(initialFrame);
  }
  await page.clock.runFor(16_000);
  await expect(page.getByRole('heading', { name: /Earthquake test complete|Self-weight failure/ })).toBeVisible();
}

async function dragArrow(page: Page, label: string, dxIn: number, dyIn: number) {
  const button = page.getByRole('button', { name: label, exact: true });
  await expect(button).toBeVisible();
  const { x, y, width, height } = (await button.boundingBox())!;
  const site = (await page.locator('#site-canvas').boundingBox())!;
  const viewport = createViewport(site.width, site.height, rules.editor.playableBoundsFt);
  const base = viewport.toScreen(0, 0);
  const offset = viewport.toScreen(dxIn / INCHES_PER_FOOT, dyIn / INCHES_PER_FOOT);
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + offset.x - base.x, y + height / 2 + offset.y - base.y, { steps: 8 });
  await page.mouse.up();
}

async function expectSnapCircles(page: Page, heightIn: number) {
  await page.getByRole('heading', { name: 'Construction site' }).hover();
  const site = page.locator('#site-canvas');
  const { width, height } = (await site.boundingBox())!;
  const viewport = createViewport(width, height, rules.editor.playableBoundsFt);
  const points = Array.from({ length: 13 }, (_, index) => viewport.toScreen(index, heightIn / INCHES_PER_FOOT));
  await expect.poll(() => site.evaluate((canvas: HTMLCanvasElement, samples) => {
    const rect = canvas.getBoundingClientRect();
    const context = canvas.getContext('2d')!;
    return samples.every(({ x, y }) => {
      const pixelX = Math.floor(x * canvas.width / rect.width);
      const pixelY = Math.floor(y * canvas.height / rect.height);
      const [red, green, blue] = context.getImageData(pixelX, pixelY, 1, 1).data;
      return red >= 253 && green >= 249 && blue >= 231;
    });
  }, points)).toBe(true);
}

test('resizes the foundation, floor, walls and roof from the local file', async ({ page }) => {
  await page.route(/^https?:/, (route) => route.abort());
  await page.goto(new URL('../../index.html', import.meta.url).href);
  const dimensions = page.locator('#part-dimensions');
  await build(page, 'Foundation', 72, 0);
  await siteClick(page, 72, 6);
  await dragArrow(page, 'Resize right edge', 45, 0);
  await dragArrow(page, 'Resize foundation thickness', 0, 9);
  await expect(dimensions).toHaveText('204 in × 24 in × 96 in');
  await expect(page.locator('#house-cost')).toHaveText('2,353.85 USD');

  await build(page, 'Floor', 72, 24);
  await siteClick(page, 84, 28);
  await dragArrow(page, 'Resize right edge', 46, 0);
  await expect(dimensions).toHaveText('204 in × 8 in × 96 in');

  await build(page, 'Wall', 26, 32);
  await siteClick(page, 178, 32);
  await siteClick(page, 24, 60);
  await dragArrow(page, 'Resize wall height', 0, 24);
  await expect(dimensions).toHaveText('3.5 in × 124 in × 96 in');
  await siteClick(page, 180, 60);
  await dragArrow(page, 'Resize wall height', 0, 24);

  await build(page, 'Roof', 96, 156);
  await siteClick(page, 96, 172);
  await dragArrow(page, 'Resize right edge', 12, 0);
  await dragArrow(page, 'Resize roof rise', 0, 21);
  await expect(dimensions).toContainText('156 in eave span · 72 in rise');
  await page.getByRole('button', { name: 'Resize roof rise' }).press('ArrowUp');
  await expect(dimensions).toContainText('84 in rise');

  await page.getByRole('button', { name: 'Place figure' }).click();
  await siteClick(page, 96, 70);
  await completeEarthquake(page);
  await expect(page.locator('#run-summary')).toContainText('5 members · 7 joints');
});

for (const part of ['Floor', 'Ceiling', 'Roof']) {
  test(`a ${part.toLowerCase()} joins all five walls within its span`, async ({ page }) => {
    await page.route(/^https?:/, (route) => route.abort());
    await page.goto(new URL('../../index.html', import.meta.url).href);
    await build(page, 'Foundation', 72, 0);
    await expectSnapCircles(page, 12);
    await build(page, 'Floor', 72, 12);
    await expectSnapCircles(page, 20);
    await page.getByRole('button', { name: 'Wall', exact: true }).click();
    for (const x of [13, 34, 61, 83, 105]) await siteClick(page, x, 21);
    await build(page, part, 72, 113);
    if (part === 'Ceiling') {
      await expectSnapCircles(page, 121.5);
      await build(page, 'Wall', 60, 122);
    }
    await page.getByRole('button', { name: 'Place figure' }).click();
    await siteClick(page, 24, 65);
    await completeEarthquake(page);
    await expect(page.locator('#run-summary')).toContainText(part === 'Ceiling' ? '9 members · 14 joints' : '8 members · 13 joints');
  });
}

test('walls snap to the foundation sockets and the slab works as the ground floor', async ({ page }) => {
  await page.route(/^https?:/, (route) => route.abort());
  await page.goto(new URL('../../index.html', import.meta.url).href);
  await build(page, 'Foundation', 72, 0);
  await build(page, 'Wall', 2, 9);
  await siteClick(page, 142, 8);
  await build(page, 'Roof', 73, 109);
  await page.getByRole('button', { name: 'Place figure' }).click();
  await siteClick(page, 72, 45);
  await expect(page.locator('#part-position')).toHaveText('X 72 in · Y 12 in');
  await completeEarthquake(page);
  await expect(page.locator('#run-summary')).toContainText('4 members · 5 joints · 2,100 USD');
  await expect(page.locator('#run-summary')).toContainText('Gravity settling: 3 s at 120 Hz.');
  await expect(page.locator('#run-summary')).toContainText('Ground support reaction:');
  await expect(page.locator('#run-summary')).toContainText('Maximum joint drift:');
  await expect(page.locator('#run-summary')).toContainText('Maximum connection utilization:');
  await expect(page.locator('#run-summary')).toContainText('Target peak ground acceleration:');
  await expect(page.locator('#run-summary')).toContainText('Measured peak ground acceleration:');
  await expect(page.locator('#stress-legend')).toBeVisible();
  await page.getByRole('button', { name: 'Edit House' }).click();
  await completeEarthquake(page, false);
  await expect(page.locator('#run-summary')).toContainText('Measured peak ground acceleration:');
});

test('builds, decorates and edits a valid house when index.html is opened directly', async ({ page }) => {
  await page.route(/^https?:/, (route) => route.abort());
  await page.goto(new URL('../../index.html', import.meta.url).href);
  const start = page.getByRole('button', { name: 'Start Test' });
  const cost = page.locator('#house-cost');
  const guidance = page.locator('#test-help');
  await expect(start).toBeDisabled();
  await expect(guidance).toHaveText('Place a foundation to start building.');
  await page.getByRole('button', { name: 'Place figure' }).click();
  await siteClick(page, 72, 60);
  await expect(page.locator('#placement-help')).toContainText('anchored floor');
  await build(page, 'Foundation', 73, -3);
  await expect(cost).toHaveText('900 USD');
  await siteClick(page, 168, 0);
  await expect(cost).toHaveText('900 USD');
  await expect(page.locator('#placement-help')).toContainText('overlaps');
  await build(page, 'Floor', 75, 13);
  await build(page, 'Wall', 2, 22);
  await siteClick(page, 145, 23);
  await build(page, 'Ceiling', 74, 118);
  await build(page, 'Roof', 73, 121);
  await expect(cost).toHaveText('2,875 USD');
  await expect(start).toBeDisabled();
  await expect(guidance).toContainText('Place the figure');
  await build(page, 'Window', 0, 74);
  await build(page, 'Door', 144, 60);
  await build(page, 'Roof finish', 72, 143);
  await expect(cost).toHaveText('3,440 USD');

  await page.getByRole('button', { name: 'Place figure' }).click();
  await siteClick(page, -20, 50);
  await expect(start).toBeDisabled();
  await siteClick(page, 72, 54);
  await expect(start).toBeEnabled();
  await expect(page.locator('#part-position')).toHaveText('X 72 in · Y 20 in');
  await page.locator('#site-canvas').press('ArrowRight');
  await expect(page.locator('#part-position')).toHaveText('X 84 in · Y 20 in');

  await page.locator('.object-panel summary').click();
  await page.getByRole('button', { name: /Dimensioned lumber wall · X 0 in/ }).click();
  await page.getByLabel('Material', { exact: true }).selectOption({ label: 'Reinforced concrete' });
  await expect(cost).toHaveText('3,740 USD');
  await expect(page.locator('#part-weight')).toHaveText('4,800 lbf');
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await siteClick(page, -12, 24);
  await expect(guidance).toContainText('reinforced concrete wall');
  await expect(start).toBeDisabled();
  await page.locator('#site-canvas').press('ArrowRight');
  await expect(start).toBeEnabled();

  await page.getByRole('button', { name: /Glass window · X/ }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(cost).toHaveText('3,610 USD');
  await completeEarthquake(page);
  await expect(page.locator('#run-summary')).toContainText('6 members · 9 joints');
  await page.getByRole('button', { name: 'Edit House' }).click();
  await expect(cost).toHaveText('3,610 USD');
  await expect(start).toBeEnabled();
  await expect(page.locator('#stress-legend')).toBeHidden();
  await completeEarthquake(page, false);
  await expect(page.locator('#run-summary')).toContainText('Measured peak ground acceleration:');
});

test('pauses fixed-step earthquake time while the page is hidden', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Construction help').click();
  await page.getByLabel('Reference house').selectOption('stable-anchored');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page.clock.install();
  await page.getByRole('button', { name: 'Start Test' }).click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(() => document.hidden)).toBe(true);
  await page.clock.runFor(1_000);
  const beforeResume = await page.locator('#run-summary').textContent();
  await page.clock.runFor(1_000);
  await expect(page.locator('#run-summary')).toHaveText(beforeResume!);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(500);
  await expect(page.locator('#run-summary')).not.toHaveText(beforeResume!);
  await page.clock.runFor(18_000);
  await expect(page.getByRole('heading', { name: 'Earthquake test complete' })).toBeVisible();
});

test('keeps keyboard guidance usable and respects reduced motion at a narrow width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Skip to the construction workspace' })).toBeAttached();
  await page.getByText('Construction help').click();
  await expect(page.getByText('Keyboard:', { exact: false })).toBeVisible();
  await page.getByLabel('Reference house').selectOption('stable-anchored');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByLabel('Earthquake difficulty (magnitude)').selectOption('4');
  await page.clock.install();
  await page.getByRole('button', { name: 'Start Test' }).click();
  await page.clock.runFor(18_000);
  await expect(page.getByRole('heading', { name: 'Earthquake test complete' })).toBeVisible();
  await expect(page.locator('#house-result')).toHaveText('House passed.');
  await expect(page.locator('#result-confetti')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('shows broken weak connections after the magnitude 9 run', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Construction help').click();
  await page.getByLabel('Reference house').selectOption('weak-connections');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByLabel('Earthquake difficulty (magnitude)').selectOption('9');
  await page.clock.install();
  await page.getByRole('button', { name: 'Start Test' }).click();
  await page.clock.runFor(18_000);
  await expect(page.getByRole('heading', { name: 'Earthquake test complete' })).toBeVisible();
  await expect(page.locator('#run-summary')).toContainText(/Broken connections: [1-9]\d*\./);
  await expect(page.locator('#run-summary')).toContainText(/Failed structural members: [1-9]\d* of 6 members\./);
  await expect(page.locator('#run-summary')).toContainText(/Figure survived: (Yes|No)/);
  await expect(page.locator('#stress-legend')).toBeVisible();
});

test('reports the Stage F score and retries from the original house', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Construction help').click();
  await page.getByLabel('Reference house').selectOption('stable-anchored');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByLabel('Earthquake difficulty (magnitude)').selectOption('4');
  await page.clock.install();
  await page.getByRole('button', { name: 'Start Test' }).click();
  await page.clock.runFor(18_000);
  await expect(page.getByRole('heading', { name: 'Earthquake test complete' })).toBeVisible();
  await expect(page.locator('#house-result')).toHaveText('House passed.');
  await expect(page.locator('#result-confetti')).toBeVisible();
  await expect(page.locator('#run-summary')).toContainText('Intact structural members: 6 of 6 members.');
  await expect(page.locator('#run-summary')).toContainText('Eligible finishes: 0 of 0 finishes.');
  await expect(page.locator('#run-summary')).toContainText('Score: 125 points.');
  const firstResult = await page.locator('#run-summary').textContent();

  await page.getByRole('button', { name: 'Test Again' }).click();
  await page.clock.runFor(18_000);
  await expect(page.getByRole('heading', { name: 'Earthquake test complete' })).toBeVisible();
  await expect(page.locator('#run-summary')).toHaveText(firstResult!);
  await page.getByRole('button', { name: 'Edit House' }).click();
  await expect(page.locator('#house-cost')).toHaveText('2,875 USD');
  await expect(page.getByRole('button', { name: 'Start Test' })).toBeEnabled();
});

test('blocks unsupported reference houses, shows the blocking object, and supports draft rotation and cancellation', async ({ page }) => {
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Start Test' });
  await page.getByText('Construction help').click();
  await page.getByLabel('Reference house').selectOption('unsupported');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(start).toBeDisabled();
  await expect(page.locator('#test-help')).toContainText('anchored to the ground');
  await expect(page.locator('#object-list [data-problem]')).toContainText('Reinforced concrete foundation');
  await page.getByLabel('Reference house').selectOption('weak-connections');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(start).toBeEnabled();
  await build(page, 'Roof', 264, 240);
  await expect(start).toBeDisabled();
  await expect(page.locator('#test-help')).toContainText('lumber gable roof');
  await page.locator('#site-canvas').press('Escape');
  await siteClick(page, 264, 247);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(start).toBeEnabled();

  await page.getByRole('button', { name: 'Wall', exact: true }).click();
  await page.getByRole('button', { name: 'Rotate wall' }).click();
  await siteClick(page, 324, 72);
  await page.locator('#site-canvas').press('Escape');
  await siteClick(page, 276, 72);
  await expect(page.locator('#part-position')).toHaveText('X 324 in · Y 72 in · 90°');
  await expect(start).toBeDisabled();
});
