export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export const INCHES_PER_FOOT = 12;

export function createViewport(width: number, height: number, bounds: Bounds) {
  const inset = Math.min(24, width * 0.05, height * 0.05);
  const worldWidth = bounds.maxX - bounds.minX;
  const worldHeight = bounds.maxY - bounds.minY;
  const scale = Math.min((width - 2 * inset) / worldWidth, (height - 2 * inset) / worldHeight);
  const left = (width - scale * worldWidth) / 2;
  const top = (height - scale * worldHeight) / 2;

  return {
    toScreen(xFt: number, yFt: number) {
      return { x: left + (xFt - bounds.minX) * scale, y: top + (bounds.maxY - yFt) * scale };
    },
    toWorld(x: number, y: number) {
      return { x: bounds.minX + (x - left) / scale, y: bounds.maxY - (y - top) / scale };
    },
  };
}
