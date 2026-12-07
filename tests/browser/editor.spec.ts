import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import rules from '../../game-data/rules.json' with { type: 'json' };
import { createViewport, INCHES_PER_FOOT } from '../../src/viewport';

test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });

test('the production editor exposes the catalog and labeled controls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Construction site' })).toBeVisible();
  await expect(page.getByText('House cost')).toHaveText('House cost 0 USD');
  await expect(page.getByText('Ground elevation')).toHaveText('Ground elevation 0 ft');
  await expect(page.locator('#grid-spacing')).toHaveText('1 ft');

  const selected = page.getByRole('region', { name: 'Selected part' });
  await expect(selected).toContainText('Reinforced concrete foundation');
  await expect(selected).toContainText('156 in × 12 in × 96 in');
  await expect(selected).toContainText('900 USD per placement');
  const wall = page.getByRole('button', { name: 'Wall', exact: true });
  await wall.focus();
  await page.keyboard.press('Enter');
  await expect(wall).toHaveAttribute('aria-pressed', 'true');
  await expect(selected).toContainText('280 USD per placement');
  await page.getByLabel('Material', { exact: true }).selectOption({ label: 'Reinforced concrete' });
  await expect(selected).toContainText('Reinforced concrete wall');
  await expect(selected).toContainText('580 USD per placement');
  await page.getByLabel('Material', { exact: true }).selectOption({ label: 'Brick masonry' });
  await expect(selected).toContainText('Brick masonry wall');
  await expect(selected).toContainText('640 USD per placement');
  await page.getByLabel('Material', { exact: true }).selectOption({ label: 'Structural steel' });
  await expect(selected).toContainText('Structural steel wall');
  await expect(selected).toContainText('920 USD per placement');
  await page.getByRole('button', { name: 'Ceiling', exact: true }).click();
  await expect(selected).toContainText('Dimensioned lumber ceiling');
  await expect(selected).toContainText('315 USD per placement');
  await page.getByLabel('Material', { exact: true }).selectOption({ label: 'High-strength reinforced concrete' });
  await expect(selected).toContainText('High-strength reinforced concrete ceiling');
  await expect(selected).toContainText('980 USD per placement');

  const magnitude = page.getByLabel('Earthquake difficulty (magnitude)');
  await expect(magnitude.locator(':checked')).toHaveText('Magnitude 4 (dimensionless)');
  await expect(page.getByText('Magnitude selects simplified in-game shaking levels.')).toBeVisible();
  await magnitude.selectOption('9');
  await expect(magnitude.locator(':checked')).toHaveText('Magnitude 9 (dimensionless)');
  await expect(page.getByRole('button', { name: 'Start Test' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Edit House' })).toBeHidden();
  await page.getByText('Construction help').click();
  await expect(page.getByText('Start at the ground line', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

async function expectAlignedScene(canvas: Locator) {
  await expect.poll(async () => {
    const pixels = await canvas.evaluate((element: HTMLCanvasElement) => {
      const rect = element.getBoundingClientRect();
      const { width, height } = element;
      const context = element.getContext('2d')!;
      const groundRows = [0.4, 0.5, 0.6].map((fraction) => {
        const column = context.getImageData(Math.floor(fraction * width), 0, 1, height).data;
        for (let row = 0; row < height; row += 1) {
          const i = row * 4;
          if (column[i] === 37 && column[i + 1] === 63 && column[i + 2] === 50) return row;
        }
        return -1;
      });
      const sky = context.getImageData(Math.floor(width * 0.5), Math.floor(height * 0.08), 1, 1).data;
      const grass = context.getImageData(Math.floor(width * 0.5), Math.floor(height * 0.95), 1, 1).data;
      return {
        cssWidth: rect.width, cssHeight: rect.height, width, height, groundRows, ratio: window.devicePixelRatio,
        skyIsBlue: sky[2] > sky[1], grassIsGreen: grass[1] > grass[2],
      };
    });
    const viewport = createViewport(pixels.cssWidth, pixels.cssHeight, rules.editor.playableBoundsFt);
    const groundY = viewport.toScreen(0, rules.editor.groundYIn / INCHES_PER_FOOT).y;
    const groundRow = groundY * pixels.height / pixels.cssHeight;
    return {
      matchesDisplayScale: pixels.width === Math.round(pixels.cssWidth * pixels.ratio)
        && pixels.height === Math.round(pixels.cssHeight * pixels.ratio),
      groundIsLevel: pixels.groundRows.every((row) => row > 0 && Math.abs(row - groundRow) <= pixels.ratio + 1),
      skyIsBlue: pixels.skyIsBlue,
      grassIsGreen: pixels.grassIsGreen,
    };
  }).toEqual({ matchesDisplayScale: true, groundIsLevel: true, skyIsBlue: true, grassIsGreen: true });
}

test('the ground and grid stay aligned on a high-density display after resize and layout zoom', async ({ page }) => {
  await page.goto('/');
  const canvas = page.getByRole('img', { name: /construction grid/ });
  await expectAlignedScene(canvas);
  await page.setViewportSize({ width: 390, height: 800 });
  await expectAlignedScene(canvas);
  await page.evaluate(() => { document.documentElement.style.zoom = '1.25'; });
  await expectAlignedScene(canvas);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Roof finish' }).click();
  await expect(page.getByRole('region', { name: 'Selected part' })).toContainText('Asphalt shingle finish');
});

test('opening index.html from disk loads the styled editor without a server', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route(/^https?:/, (route) => route.abort());
  await page.goto(new URL('../../index.html', import.meta.url).href);

  await expect(page.locator('#workspace')).toHaveCSS('display', 'grid');
  await expectAlignedScene(page.getByRole('img', { name: /construction grid/ }));
  await page.getByRole('button', { name: 'Wall', exact: true }).click();
  await page.getByLabel('Material', { exact: true }).selectOption({ label: 'Reinforced concrete' });
  await expect(page.getByRole('region', { name: 'Selected part' })).toContainText('580 USD per placement');
  await page.getByLabel('Earthquake difficulty (magnitude)').selectOption('9');
  await expect(page.locator('#magnitude :checked')).toHaveText('Magnitude 9 (dimensionless)');
  expect(errors).toEqual([]);
});
