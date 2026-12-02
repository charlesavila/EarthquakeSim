import rules from '../game-data/rules.json';
import { connectionPreset, parts } from './catalog';
import type { FinishPartId, MemberPartId } from './catalog';
import { acceptsWallHeads, bearingFace, containsPoint, figureFits, finishOutline, gridIn, groundIn, memberGeometry, outline, roomsOnFloor, snapToGrid, sockets, supportedMembers, worldToLocal } from './house';
import type { Finish, House, Member, Point, Rotation } from './house';

const snapDistanceIn = gridIn * 0.9;
export function placementHandle(member: Member): Point {
  const { category } = parts[member.part];
  const geometry = memberGeometry(member);
  if (category === 'wall') return member.originIn;
  const left = 'xMinIn' in geometry ? geometry.xMinIn : 0;
  return [member.originIn[0] + left + geometry.widthIn / 2, member.originIn[1]];
}

export function memberAt(house: House, id: string, part: MemberPartId, rotationDeg: Rotation, pointer: Point,
  dimensions?: Member['dimensions']): Member {
  const basis = { part, originIn: [0, 0], rotationDeg, dimensions } satisfies Member;
  const [pivotX, pivotY] = placementHandle(basis);
  const raw: Point = [pointer[0] - pivotX, pointer[1] - pivotY];
  const grid: Point = [snapToGrid(raw[0]), snapToGrid(raw[1])];
  if (rotationDeg) return { ...basis, originIn: grid };
  if (parts[part].category === 'foundation' && Math.abs(raw[1] - groundIn) <= snapDistanceIn) {
    return { ...basis, originIn: [grid[0], groundIn] };
  }

  const free = (otherId: string, socket: string, kind: 'support' | 'seat') => !house.joints.some((joint) => (
    joint[kind][0] === otherId && joint[kind][1] === socket && joint.seat[0] !== id && joint.support[0] !== id
  ));
  let nearest: Point = grid;
  let distance = snapDistanceIn;
  let fallback = grid;
  let heightGap = snapDistanceIn;
  const category = parts[part].category;
  const width = memberGeometry(basis).widthIn;
  function offer(existing: Point, local: Point) {
    const origin: Point = [existing[0] - local[0], existing[1] - local[1]];
    const gap = Math.hypot(origin[0] - raw[0], origin[1] - raw[1]);
    if (gap < distance) {
      distance = gap;
      nearest = origin;
    }
  }
  function offerWallFace(member: Member, face: 'top' | 'bottom', local: Point) {
    const surface = bearingFace(member, face);
    if (surface && grid[0] >= surface.left && grid[0] <= surface.right) offer([grid[0], surface.y], local);
    return !!surface;
  }
  for (const [otherId, existing] of Object.entries(house.members)) {
    if (otherId === id || existing.rotationDeg) continue;
    const existingCategory = parts[existing.part].category;
    if (connectionPreset(existingCategory, part)) {
      const supports = sockets(existing, 'supports');
      const continuous = category === 'wall' && offerWallFace(existing, 'top', [0, 0]);
      const onWall = existingCategory === 'wall' && acceptsWallHeads(part);
      if (!continuous && !onWall) {
        for (const support of supports) {
          if (!free(otherId, support.name, 'support')) continue;
          for (const seat of sockets(basis, 'seats')) offer(support.point, seat.point);
        }
      }
      if (category === 'floor' || category === 'ceiling' || category === 'roof') {
        for (const { point: [x, y] } of supports) {
          const underSpan = x >= grid[0] - snapDistanceIn && x <= grid[0] + width + snapDistanceIn;
          const gap = Math.abs(y - raw[1]);
          if (underSpan && gap < heightGap) {
            fallback = [grid[0], y];
            heightGap = gap;
          }
        }
      }
    }
    if (connectionPreset(parts[part].category, existing.part)) {
      if (category === 'wall' && offerWallFace(existing, 'bottom', sockets(basis, 'supports')[0].point)) continue;
      for (const seat of sockets(existing, 'seats')) {
        if (!free(otherId, seat.name, 'seat')) continue;
        for (const support of sockets(basis, 'supports')) offer(seat.point, support.point);
      }
    }
  }
  return { ...basis, originIn: nearest === grid ? fallback : nearest };
}

export function finishAt(house: House, part: FinishPartId, pointer: Point): Finish | undefined {
  const definition = parts[part];
  const matches = Object.entries(house.members).filter(([, host]) => parts[host.part].category === definition.hostCategory);
  if (!('heightIn' in definition.geometry)) {
    const target = matches.find(([, host]) => containsPoint(outline(host), pointer, gridIn / 4));
    return target ? { part, host: target[0] } : undefined;
  }
  let best: Finish | undefined;
  let distance = Infinity;
  for (const [id, wall] of matches) {
    const [x, y] = worldToLocal(wall, pointer);
    const geometry = memberGeometry(wall);
    if (!('heightIn' in geometry) || Math.abs(x) > geometry.depthIn / 2 || y < 0 || y > geometry.heightIn) continue;
    if (Math.abs(x) >= distance) continue;
    distance = Math.abs(x);
    const u = snapToGrid(x + (geometry.depthIn - definition.geometry.widthIn) / 2);
    const baseY = part === 'wood-door' ? 0 : snapToGrid(y - definition.geometry.heightIn / 2);
    best = { part, host: id, wallFaceOriginIn: [u, baseY] };
  }
  return best;
}

export function figureAt(house: House, pointer: Point) {
  const supported = supportedMembers(house);
  let highest = -Infinity;
  let placement: House['figure'] = null;
  for (const id of Object.keys(house.members)) {
    for (const room of roomsOnFloor(house, id, supported)) {
      if (pointer[1] < room.floorY - gridIn / 4 || pointer[1] > room.ceilingY || room.floorY <= highest) continue;
      if (!figureFits(room, [pointer[0], room.floorY])) continue;
      const gridFeet: Point = [snapToGrid(pointer[0]), room.floorY];
      highest = room.floorY;
      placement = { floor: id, feetIn: figureFits(room, gridFeet) ? gridFeet : [pointer[0], room.floorY] };
    }
  }
  return placement;
}

export function objectAt(house: House, pointer: Point) {
  if (house.figure) {
    const [x, y] = house.figure.feetIn;
    if (Math.abs(x - pointer[0]) <= rules.figure.collisionWidthIn / 2
      && pointer[1] >= y && pointer[1] <= y + rules.figure.heightIn) return 'figure';
  }
  for (const [id, finish] of Object.entries(house.finishes).reverse()) {
    if (containsPoint(finishOutline(house, finish), pointer, 1)) return id;
  }
  return Object.entries(house.members).reverse().find(([, member]) => containsPoint(outline(member), pointer, 2))?.[0];
}
