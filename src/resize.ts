import { parts } from './catalog';
import { gridIn, localToWorld, memberGeometry, snapToGrid, sockets } from './house';
import type { Member, Point } from './house';

export type ResizeEdge = 'left' | 'right' | 'top';
export type ResizeHandle = { edge: ResizeEdge; point: Point; horizontal: boolean; label: string };

function spanBearings(member: Member) {
  const kind = parts[member.part].category === 'foundation' ? 'supports' : 'seats';
  const points = sockets(member, kind);
  return {
    left: points.find(({ name }) => name.startsWith('left-'))!.point[0],
    right: points.find(({ name }) => name.startsWith('right-'))!.point[0],
  };
}

export function resizeHandles(member: Member): ResizeHandle[] {
  const category = parts[member.part].category;
  const shape = memberGeometry(member);
  const left = 'xMinIn' in shape ? shape.xMinIn : 0;
  const height = 'riseIn' in shape ? shape.riseIn : shape.heightIn;
  const handles: ResizeHandle[] = [];
  if (category !== 'wall') {
    const { left: leftBearing, right: rightBearing } = spanBearings(member);
    const sideY = member.originIn[1] + (category === 'roof' ? 0 : height / 2);
    handles.push({ edge: 'left', point: [leftBearing, sideY], horizontal: true, label: 'Resize left edge' });
    handles.push({ edge: 'right', point: [rightBearing, sideY], horizontal: true, label: 'Resize right edge' });
  }
  if (category === 'wall' || category === 'foundation' || category === 'roof') {
    const label = category === 'foundation' ? 'Resize foundation thickness' : category === 'roof' ? 'Resize roof rise' : 'Resize wall height';
    handles.push({ edge: 'top', point: localToWorld(member, [left + shape.widthIn / 2, height]), horizontal: member.rotationDeg === 90, label });
  }
  return handles;
}

function resizeMember(member: Member, edge: ResizeEdge, deltaIn: number): Member {
  const geometry = memberGeometry(member);
  const dimensions = { ...member.dimensions };
  if (edge === 'top') {
    if ('riseIn' in geometry) dimensions.riseIn = geometry.riseIn + deltaIn;
    else dimensions.heightIn = geometry.heightIn + deltaIn;
    return { ...member, dimensions };
  }
  const [x, y] = member.originIn;
  const width = geometry.widthIn + (edge === 'right' ? deltaIn : -deltaIn);
  dimensions.widthIn = width;
  const originIn: Point = edge === 'left' ? [x + geometry.widthIn - width, y] : member.originIn;
  return { ...member, originIn, dimensions };
}

function resizeAxis(member: Member, edge: ResizeEdge) {
  const [x, y] = member.originIn;
  if (edge === 'top') {
    const shape = memberGeometry(member);
    const height = 'riseIn' in shape ? shape.riseIn : shape.heightIn;
    const minimum = parts[member.part].category === 'wall' ? 4 : 1;
    return member.rotationDeg
      ? { moving: x - height, limit: Math.floor((x - minimum) / gridIn) * gridIn, direction: -1, sign: -1 }
      : { moving: y + height, limit: Math.ceil((y + minimum) / gridIn) * gridIn, direction: 1, sign: 1 };
  }
  // Snap the bearing line while preserving the trim beyond a deck or slab's sockets.
  const { left, right } = spanBearings(member);
  return edge === 'left'
    ? { moving: left, limit: Math.floor((right - 1) / gridIn) * gridIn, direction: -1, sign: 1 }
    : { moving: right, limit: Math.ceil((left + 1) / gridIn) * gridIn, direction: 1, sign: 1 };
}

export function resizeWithSnap(member: Member, edge: ResizeEdge, deltaIn: number) {
  const axis = resizeAxis(member, edge);
  const requested = snapToGrid(axis.moving + deltaIn * axis.sign);
  const target = axis.direction > 0 ? Math.max(requested, axis.limit) : Math.min(requested, axis.limit);
  return resizeMember(member, edge, (target - axis.moving) * axis.sign);
}

export function resizeWithKey(member: Member, edge: ResizeEdge, direction: number) {
  const { moving, sign } = resizeAxis(member, edge);
  const line = direction > 0 ? Math.floor(moving / gridIn) + 1 : Math.ceil(moving / gridIn) - 1;
  return resizeWithSnap(member, edge, (line * gridIn - moving) * sign);
}
