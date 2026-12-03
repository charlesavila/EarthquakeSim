import { describe, expect, it } from 'vitest';
import rules from '../../game-data/rules.json';
import { drawScene } from '../../src/scene';
import { createViewport, INCHES_PER_FOOT } from '../../src/viewport';

type DrawingTrace = {
  translations: number[][];
  backingOffsets: number[];
  gridStrokeOffsets: number[];
};

function recordingContext(trace: DrawingTrace) {
  const methods = new Set([
    'arc', 'beginPath', 'bezierCurveTo', 'clip', 'fill', 'lineTo', 'moveTo', 'rect', 'scale',
  ]);
  let translateX = 0;
  const savedTranslations: number[] = [];
  const state: Record<string, unknown> = {
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect: () => {
      if (state.fillStyle === '#fffefd31') trace.backingOffsets.push(translateX);
    },
    restore: () => {
      translateX = savedTranslations.pop() ?? 0;
    },
    save: () => savedTranslations.push(translateX),
    stroke: () => {
      if (typeof state.strokeStyle === 'string' && state.strokeStyle.startsWith('#2c636')) {
        trace.gridStrokeOffsets.push(translateX);
      }
    },
    translate: (x: number, y: number) => {
      trace.translations.push([x, y]);
      translateX += x;
    },
  };
  const context = new Proxy(state, {
    get(target, property) {
      if (property in target) return target[String(property)];
      return typeof property === 'string' && methods.has(property) ? () => {} : undefined;
    },
    set(target, property, value) {
      target[String(property)] = value;
      return true;
    },
  });
  return context as unknown as CanvasRenderingContext2D;
}

describe('earthquake scene motion', () => {
  it('moves grid backing with grid lines and forest at half ground displacement', () => {
    const trace: DrawingTrace = { translations: [], backingOffsets: [], gridStrokeOffsets: [] };
    const viewport = createViewport(800, 600, rules.editor.playableBoundsFt);
    const offsetPx = viewport.toScreen(4 / INCHES_PER_FOOT, 0).x - viewport.toScreen(0, 0).x;
    const forestOffsetPx = ((offsetPx * 0.5 % 800) + 800) % 800;
    drawScene(recordingContext(trace), 800, 600, 4);

    expect(trace.translations).toContainEqual([offsetPx, 0]);
    expect(trace.translations).toContainEqual([-800 + forestOffsetPx, 0]);
    expect(trace.translations).toContainEqual([forestOffsetPx, 0]);
    expect(trace.translations).toContainEqual([800 + forestOffsetPx, 0]);
    expect(trace.backingOffsets).toEqual([offsetPx]);
    expect(trace.gridStrokeOffsets.length).toBeGreaterThan(0);
    expect(trace.gridStrokeOffsets.every((offset) => offset === offsetPx)).toBe(true);
  });
});
