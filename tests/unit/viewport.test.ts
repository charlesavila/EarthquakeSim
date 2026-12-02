import { describe, expect, it } from 'vitest';
import rules from '../../game-data/rules.json';
import { createViewport, INCHES_PER_FOOT } from '../../src/viewport';

const bounds = rules.editor.playableBoundsFt;
const groundFt = rules.editor.groundYIn / INCHES_PER_FOOT;

describe('site viewport', () => {
  it.each([[1000, 600], [360, 400], [1800, 900]])('fits and preserves scale at %i by %i CSS px', (width, height) => {
    const { toScreen } = createViewport(width, height, bounds);
    const leftTop = toScreen(bounds.minX, bounds.maxY);
    const rightBottom = toScreen(bounds.maxX, bounds.minY);
    expect(leftTop.x).toBeGreaterThan(0);
    expect(leftTop.y).toBeGreaterThan(0);
    expect(rightBottom.x).toBeLessThan(width);
    expect(rightBottom.y).toBeLessThan(height);
    expect(leftTop.x + rightBottom.x).toBeCloseTo(width);
    expect(leftTop.y + rightBottom.y).toBeCloseTo(height);

    const ground = toScreen(0, groundFt);
    expect(toScreen(bounds.minX, groundFt).y).toBe(ground.y);
    expect(toScreen(bounds.maxX, groundFt).y).toBe(ground.y);
    expect(toScreen(0, groundFt + 1).y).toBeLessThan(ground.y);
    expect(toScreen(1, groundFt).x - ground.x).toBeCloseTo(ground.y - toScreen(0, groundFt + 1).y);
  });
});
