import rules from '../game-data/rules.json';
import { createViewport, INCHES_PER_FOOT } from './viewport';

const { playableBoundsFt } = rules.editor;
export const groundFt = rules.editor.groundYIn / INCHES_PER_FOOT;
export const gridFt = rules.editor.gridSpacingIn / INCHES_PER_FOOT;

function cloud(context: CanvasRenderingContext2D, x: number, y: number, size: number) {
  context.save();
  context.translate(x, y);
  context.scale(size, size);
  context.fillStyle = '#ffffffa6';
  context.beginPath();
  context.moveTo(-1.15, 0.16);
  context.bezierCurveTo(-1.22, -0.07, -0.99, -0.25, -0.73, -0.22);
  context.bezierCurveTo(-0.64, -0.57, -0.12, -0.62, 0.05, -0.30);
  context.bezierCurveTo(0.32, -0.43, 0.57, -0.29, 0.64, -0.09);
  context.bezierCurveTo(1.06, -0.10, 1.28, 0.12, 1.10, 0.21);
  context.bezierCurveTo(0.75, 0.35, -0.82, 0.31, -1.15, 0.16);
  context.fill();
  context.restore();
}

function ridge(context: CanvasRenderingContext2D, width: number, ground: number, peaks: number[], color: string) {
  const spacing = width / (peaks.length - 1);
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(0, ground * peaks[0]);
  for (let index = 1; index < peaks.length; index += 1) {
    const previousY = ground * peaks[index - 1];
    const y = ground * peaks[index];
    const midpoint = (index - 0.5) * spacing;
    context.bezierCurveTo(midpoint, previousY, midpoint, y, index * spacing, y);
  }
  context.lineTo(width, ground);
  context.lineTo(0, ground);
  context.fill();
}

function tree(context: CanvasRenderingContext2D, x: number, base: number, height: number, color: string) {
  context.fillStyle = '#777c52';
  context.fillRect(x - height * 0.035, base - height * 0.30, height * 0.07, height * 0.30);
  context.fillStyle = color;
  for (const level of [0.70, 0.85, 1]) {
    context.beginPath();
    context.moveTo(x, base - height * level);
    context.lineTo(x - height * (0.58 - level * 0.34), base - height * (level - 0.46));
    context.lineTo(x + height * (0.58 - level * 0.34), base - height * (level - 0.46));
    context.fill();
  }
}

function forest(context: CanvasRenderingContext2D, width: number, ground: number, offsetPx: number) {
  const tileOffsetPx = ((offsetPx % width) + width) % width;
  context.save();
  context.beginPath();
  context.rect(0, 0, width, ground);
  context.clip();
  for (let tile = -1; tile <= 1; tile += 1) {
    const tileX = tile * width + tileOffsetPx;
    context.save();
    context.translate(tileX, 0);
    ridge(context, width, ground, [0.78, 0.64, 0.75, 0.84, 0.70, 0.60, 0.78], '#a1c4b7');
    ridge(context, width, ground, [0.88, 0.73, 0.80, 0.91, 0.83, 0.75, 0.88], '#a2c894');
    ridge(context, width, ground, [0.88, 0.84, 0.91, 0.95, 0.94, 0.85, 0.88], '#8ab47a');
    ridge(context, width, ground, [0.96, 0.94, 0.97, 0.97, 0.95, 0.94, 0.96], '#9cc273');
    tree(context, width * 0.069, ground * 0.93, Math.min(width, ground) * 0.135, '#669166');
    tree(context, width * 0.104, ground * 0.95, Math.min(width, ground) * 0.083, '#769e6e');
    tree(context, width * 0.906, ground * 0.94, Math.min(width, ground) * 0.10, '#739b68');
    tree(context, width * 0.945, ground * 0.95, Math.min(width, ground) * 0.148, '#608b58');
    tree(context, width * 0.974, ground * 0.96, Math.min(width, ground) * 0.075, '#7da16b');
    context.restore();
  }
  context.restore();
}

function landscape(context: CanvasRenderingContext2D, width: number, height: number, ground: number,
  groundOffsetPx: number, forestOffsetPx: number) {
  const sky = context.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, '#82c6ef');
  sky.addColorStop(0.67, '#c8eafa');
  sky.addColorStop(1, '#ecf4dc');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, ground);

  const unit = Math.min(width, ground);
  const sun = { x: width * 0.78, y: ground * 0.24, radius: unit * 0.055 };
  const glow = context.createRadialGradient(sun.x, sun.y, sun.radius, sun.x, sun.y, sun.radius * 3.25);
  glow.addColorStop(0, '#fff3cfa8');
  glow.addColorStop(1, '#fff3cf00');
  context.fillStyle = glow;
  context.fillRect(0, 0, width, ground);
  context.fillStyle = '#fff6d9';
  context.beginPath();
  context.arc(sun.x, sun.y, sun.radius, 0, Math.PI * 2);
  context.fill();

  cloud(context, width * 0.18, ground * 0.26, unit * 0.15);
  cloud(context, width * 0.49, ground * 0.43, unit * 0.076);
  cloud(context, width * 0.91, ground * 0.36, unit * 0.10);
  cloud(context, width * 0.06, ground * 0.57, unit * 0.065);

  forest(context, width, ground, forestOffsetPx);

  context.save();
  context.beginPath();
  context.rect(0, ground, width, height - ground);
  context.clip();
  context.translate(groundOffsetPx, 0);
  const field = context.createLinearGradient(0, ground, 0, height);
  field.addColorStop(0, '#b6ce82');
  field.addColorStop(1, '#7ca05f');
  context.fillStyle = field;
  context.fillRect(-Math.abs(groundOffsetPx) - 2, ground, width + Math.abs(groundOffsetPx) * 2 + 4, height - ground);
  for (let blade = 0; blade < 104; blade += 1) {
    const x = ((blade * 67 % 107) / 107) * width;
    const depth = (blade * 43 % 103) / 103;
    const y = ground + (0.09 + 0.89 * depth) * (height - ground);
    const size = (2 + depth * 5) * Math.min(1, width / 620);
    context.strokeStyle = blade % 3 === 0 ? '#5c86585e' : '#dfedaa69';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x - size * 0.6, y - size * 0.66);
    context.lineTo(x, y);
    context.lineTo(x + size * 0.16, y - size);
    context.stroke();
  }
  context.restore();
}

export function drawScene(context: CanvasRenderingContext2D, width: number, height: number, groundOffsetIn: number) {
  const bounds = playableBoundsFt;
  const { toScreen } = createViewport(width, height, bounds);
  const upperLeft = toScreen(bounds.minX, bounds.maxY);
  const lowerRight = toScreen(bounds.maxX, groundFt);
  const ground = lowerRight.y;
  const offsetPx = toScreen(groundOffsetIn / INCHES_PER_FOOT, 0).x - toScreen(0, 0).x;

  landscape(context, width, height, ground, offsetPx, offsetPx * 0.5);
  context.save();
  context.beginPath();
  context.rect(0, upperLeft.y, width, ground - upperLeft.y);
  context.clip();
  context.translate(offsetPx, 0);
  context.fillStyle = '#fffefd31';
  context.fillRect(upperLeft.x, upperLeft.y, lowerRight.x - upperLeft.x, ground - upperLeft.y);
  for (let index = Math.ceil(bounds.minX / gridFt); index * gridFt <= bounds.maxX; index += 1) {
    const x = toScreen(index * gridFt, groundFt).x;
    context.strokeStyle = index % 4 === 0 ? '#2c636765' : '#2c636733';
    context.beginPath();
    context.moveTo(x, upperLeft.y);
    context.lineTo(x, ground);
    context.stroke();
  }
  for (let index = Math.floor(groundFt / gridFt) + 1; index * gridFt <= bounds.maxY; index += 1) {
    const y = toScreen(bounds.minX, index * gridFt).y;
    context.strokeStyle = index % 4 === 0 ? '#2c636765' : '#2c636733';
    context.beginPath();
    context.moveTo(upperLeft.x, y);
    context.lineTo(lowerRight.x, y);
    context.stroke();
  }
  context.restore();

  context.fillStyle = '#56754b';
  context.fillRect(0, ground - 1, width, 2);
  context.fillStyle = '#253f32';
  context.fillRect(upperLeft.x, ground - 1, lowerRight.x - upperLeft.x, 2);
}

export function mountScene(canvas: HTMLCanvasElement, drawOverlay: (context: CanvasRenderingContext2D,
  viewport: ReturnType<typeof createViewport>) => void, groundOffsetIn: () => number = () => 0) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const drawingContext = context;

  function redraw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    const ratio = window.devicePixelRatio;
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    drawingContext.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    drawScene(drawingContext, width, height, groundOffsetIn());
    drawOverlay(drawingContext, createViewport(width, height, playableBoundsFt));
  }

  let pending = false;
  function refresh() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      redraw();
    });
  }

  function watchDisplayScale() {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
      redraw();
      watchDisplayScale();
    }, { once: true });
  }

  new ResizeObserver(refresh).observe(canvas);
  watchDisplayScale();
  redraw();
  return refresh;
}
