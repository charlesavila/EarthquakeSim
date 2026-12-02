import { connectionPreset, parts } from './catalog';
import { localToWorld, memberGeometry, sockets } from './house';
import type { House, Member, Point } from './house';

export type ResizeEdge = 'left' | 'right' | 'top';
export type ResizeHandle = { edge: ResizeEdge; point: Point; horizontal: boolean; label: string };

export function resizeHandles(member: Member): ResizeHandle[] {
  const category = parts[member.part].category;
  const shape = memberGeometry(member);
  const left = 'xMinIn' in shape ? shape.xMinIn : 0;
  const height = 'riseIn' in shape ? shape.riseIn : shape.heightIn;
  const handles: ResizeHandle[] = [];
  if (category !== 'wall') {
    const sideY = category === 'roof' ? 0 : height / 2;
    handles.push({ edge: 'left', point: localToWorld(member, [left, sideY]), horizontal: true, label: 'Resize left edge' });
    handles.push({ edge: 'right', point: localToWorld(member, [left + shape.widthIn, sideY]), horizontal: true, label: 'Resize right edge' });
  }
  if (category === 'wall' || category === 'foundation' || category === 'roof') {
    const label = category === 'foundation' ? 'Resize foundation thickness' : category === 'roof' ? 'Resize roof rise' : 'Resize wall height';
    handles.push({ edge: 'top', point: localToWorld(member, [left + shape.widthIn / 2, height]), horizontal: member.rotationDeg === 90, label });
  }
  return handles;
}

export function resizeMember(member: Member, edge: ResizeEdge, deltaIn: number): Member {
  const geometry = memberGeometry(member);
  const step = Math.round(deltaIn);
  const dimensions = { ...member.dimensions };
  if (edge === 'top') {
    if ('riseIn' in geometry) dimensions.riseIn = Math.max(1, geometry.riseIn + step);
    else dimensions.heightIn = Math.max(parts[member.part].category === 'wall' ? 4 : 1, geometry.heightIn + step);
    return { ...member, dimensions };
  }
  const [x, y] = member.originIn;
  // Rectangular spans keep 6 in from each side to their bearing sockets.
  const minimum = 'riseIn' in geometry ? 1 : 13;
  const width = Math.max(minimum, geometry.widthIn + (edge === 'right' ? step : -step));
  dimensions.widthIn = width;
  const originIn: Point = edge === 'left' ? [x + geometry.widthIn - width, y] : member.originIn;
  return { ...member, originIn, dimensions };
}

export function resizeWithSnap(house: House, id: string, member: Member, edge: ResizeEdge, deltaIn: number, precise: boolean) {
  const candidate = resizeMember(member, edge, deltaIn);
  if (precise || edge === 'top' || member.rotationDeg) return candidate;
  const seat = sockets(candidate, 'seats').find(({ name }) => name.startsWith(`${edge}-`));
  const support = sockets(candidate, 'supports').find(({ name }) => name.startsWith(`${edge}-`));
  let correction = 0;
  let distance = 4;
  function offer([x, y]: Point, [targetX, targetY]: Point) {
    const gap = targetX - x;
    if (Math.abs(y - targetY) > 1e-6 || Math.abs(gap) > distance) return;
    distance = Math.abs(gap);
    correction = gap;
  }
  for (const [otherId, other] of Object.entries(house.members)) {
    if (otherId === id || other.rotationDeg) continue;
    if (seat && connectionPreset(parts[other.part].category, member.part)) {
      for (const target of sockets(other, 'supports')) offer(seat.point, target.point);
    }
    if (support && parts[member.part].category === 'foundation' && parts[other.part].category === 'floor') {
      for (const target of sockets(other, 'seats')) offer(support.point, target.point);
    }
  }
  return correction ? resizeMember(candidate, edge, correction) : candidate;
}
