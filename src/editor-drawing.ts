import rules from '../game-data/rules.json';
import { parts } from './catalog';
import { bearingSnapPoints, FIGURE_ID, finishOutline, jointPoint, outline, sockets } from './house';
import type { Figure, House, Point } from './house';
import type { FigurePose } from './physics';

type Project = (point: Point) => { x: number; y: number };
export type Ghost = { polygon?: Point[]; figure?: Figure; joints?: Point[]; color?: string; invalid?: boolean };

function trace(context: CanvasRenderingContext2D, project: Project, polygon: Point[]) {
  context.beginPath();
  polygon.forEach((point, index) => {
    const { x, y } = project(point);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.closePath();
}

function drawPart(context: CanvasRenderingContext2D, project: Project, polygon: Point[], color: string, glass = false) {
  trace(context, project, polygon);
  context.fillStyle = color;
  context.fill();
  context.strokeStyle = '#283d32';
  context.lineWidth = 1;
  context.stroke();
  context.beginPath();
  const top = polygon.at(-1)!;
  const other = polygon.length === 4 ? polygon[2] : polygon[0];
  const a = project(top);
  const b = project(other);
  context.moveTo(a.x, a.y);
  context.lineTo(b.x, b.y);
  if (glass) {
    const [first, second, third, fourth] = polygon.map(project);
    context.moveTo((first.x + second.x) / 2, (first.y + second.y) / 2);
    context.lineTo((third.x + fourth.x) / 2, (third.y + fourth.y) / 2);
    context.moveTo((first.x + fourth.x) / 2, (first.y + fourth.y) / 2);
    context.lineTo((third.x + second.x) / 2, (third.y + second.y) / 2);
  }
  context.strokeStyle = '#fff9e6a1';
  context.stroke();
}

function stressColor(base: string, utilization: number) {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(base);
  if (!match) return '#e3342f';
  const amount = Math.max(0, Math.min(1, utilization));
  const channels = match.slice(1).map((channel) => Number.parseInt(channel, 16));
  const red = Math.round(channels[0] + (227 - channels[0]) * amount);
  const green = Math.round(channels[1] + (52 - channels[1]) * amount);
  const blue = Math.round(channels[2] + (47 - channels[2]) * amount);
  return `rgb(${red} ${green} ${blue})`;
}

function brokenMarker(context: CanvasRenderingContext2D, project: Project, point: Point) {
  const { x, y } = project(point);
  context.strokeStyle = '#8f1f1b';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(x - 6, y - 6);
  context.lineTo(x + 6, y + 6);
  context.moveTo(x + 6, y - 6);
  context.lineTo(x - 6, y + 6);
  context.stroke();
}

function stickFigure(context: CanvasRenderingContext2D, project: Project, figure: Figure, color: string) {
  const [x, y] = figure.feetIn;
  const h = rules.figure.heightIn;
  const w = rules.figure.collisionWidthIn / 2;
  const head = project([x, y + h * 0.9]);
  const rim = project([x, y + h]);
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.lineCap = 'round';
  context.beginPath();
  context.arc(head.x, head.y, head.y - rim.y, 0, Math.PI * 2);
  const line = (start: Point, end: Point) => {
    const a = project(start);
    const b = project(end);
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
  };
  line([x, y + h * .8], [x, y + h * .37]);
  line([x - w, y + h * .52], [x, y + h * .68]);
  line([x, y + h * .68], [x + w, y + h * .52]);
  line([x - w, y], [x, y + h * .37]);
  line([x, y + h * .37], [x + w, y]);
  context.stroke();
}

function drawRagdoll(context: CanvasRenderingContext2D, project: Project, pose: FigurePose) {
  context.save();
  context.strokeStyle = '#505957';
  context.fillStyle = '#505957';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const segment of pose.segments) {
    const start = project(segment.startIn);
    const end = project(segment.endIn);
    const unit = project([segment.startIn[0] + 1, segment.startIn[1]]);
    context.lineWidth = Math.max(1, Math.hypot(unit.x - start.x, unit.y - start.y) * segment.widthIn);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }
  const center = project(pose.head.centerIn);
  const rim = project([pose.head.centerIn[0], pose.head.centerIn[1] + pose.head.radiusIn]);
  context.beginPath();
  context.arc(center.x, center.y, Math.hypot(rim.x - center.x, rim.y - center.y), 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function marker(context: CanvasRenderingContext2D, project: Project, point: Point, color: string, r: number, open = false) {
  const { x, y } = project(point);
  context.fillStyle = open ? '#fffbe9' : color;
  context.strokeStyle = open ? color : '#fffbe9';
  context.lineWidth = 1;
  context.beginPath();
  context.arc(x, y, r, 0, Math.PI * 2);
  context.fill();
  context.stroke();
}

export function drawHouse(context: CanvasRenderingContext2D, project: Project, house: House,
  selection?: string, problem?: string, ghost?: Ghost) {
  context.save();
  function highlight(id: string, polygon: Point[]) {
    if (id !== selection && id !== problem) return;
    trace(context, project, polygon);
    context.strokeStyle = id === problem ? '#a93429' : '#fff3a6';
    context.lineWidth = 2.5;
    if (id === problem) context.setLineDash([4, 3]);
    context.stroke();
    context.setLineDash([]);
  }

  for (const [id, member] of Object.entries(house.members)) {
    const polygon = outline(member);
    drawPart(context, project, polygon, parts[member.part].color);
    highlight(id, polygon);
  }
  for (const [id, finish] of Object.entries(house.finishes)) {
    const polygon = finishOutline(house, finish);
    drawPart(context, project, polygon, parts[finish.part].color, finish.part === 'glass-window');
    highlight(id, polygon);
  }
  if (house.figure) {
    const color = problem === FIGURE_ID ? '#a93429' : selection === FIGURE_ID ? '#fff3a6' : '#505957';
    stickFigure(context, project, house.figure, color);
  }

  for (const member of Object.values(house.members)) {
    if (member.rotationDeg) continue;
    const top = bearingSnapPoints(member, 'top');
    for (const point of top) marker(context, project, point, '#456652', 3, true);
    for (const point of bearingSnapPoints(member, 'bottom')) marker(context, project, point, '#456652', 2.6, true);
    for (const support of sockets(member, 'supports')) {
      if (!top.some(([x, y]) => x === support.point[0] && y === support.point[1])) {
        marker(context, project, support.point, '#9a8052', 2.6);
      }
    }
  }
  for (const joint of house.joints) marker(context, project, jointPoint(house, joint), '#276d50', 4);

  if (ghost) {
    const errorColor = '#a93429';
    const goodColor = '#194d3a';
    if (ghost.polygon) {
      context.globalAlpha = 0.48;
      context.fillStyle = ghost.invalid ? '#f27b70' : ghost.color ?? goodColor;
      trace(context, project, ghost.polygon);
      context.fill();
      context.globalAlpha = 1;
      context.lineWidth = 2;
      context.setLineDash([5, 4]);
      context.strokeStyle = ghost.invalid ? errorColor : goodColor;
      context.stroke();
      context.setLineDash([]);
    }
    if (ghost.figure) stickFigure(context, project, ghost.figure, ghost.invalid ? errorColor : goodColor);
    for (const point of ghost.joints ?? []) marker(context, project, point, '#43aa78', 5);
  }
  context.restore();
}

export type SimulationDrawing = {
  memberPolygons: ReadonlyMap<string, Point[]>;
  finishPolygons: ReadonlyMap<string, Point[]>;
  utilizationByMember: ReadonlyMap<string, number>;
  failedMemberIds: ReadonlySet<string>;
  brokenConnectionPoints: Point[];
  figure: FigurePose | null;
};

export function drawSimulation(context: CanvasRenderingContext2D, project: Project, house: House, drawing: SimulationDrawing) {
  context.save();
  for (const [id, member] of Object.entries(house.members)) {
    const polygon = drawing.memberPolygons.get(id);
    if (!polygon) continue;
    const color = drawing.failedMemberIds.has(id) ? '#e3342f'
      : stressColor(parts[member.part].color, drawing.utilizationByMember.get(id) ?? 0);
    drawPart(context, project, polygon, color);
  }
  for (const [id, finish] of Object.entries(house.finishes)) {
    const polygon = drawing.finishPolygons.get(id);
    if (polygon) drawPart(context, project, polygon, parts[finish.part].color, finish.part === 'glass-window');
  }
  if (drawing.figure) drawRagdoll(context, project, drawing.figure);
  for (const point of drawing.brokenConnectionPoints) brokenMarker(context, project, point);
  context.restore();
}
