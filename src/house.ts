import rules from '../game-data/rules.json';
import { connectionPreset, parts } from './catalog';
import type { FinishPartId, MemberPartId } from './catalog';
import { INCHES_PER_FOOT } from './viewport';

export type Point = readonly [x: number, y: number];
export type Rotation = 0 | 90;
export type Member = { part: MemberPartId; originIn: Point; rotationDeg?: Rotation };
export type Finish = { part: FinishPartId; host: string; wallFaceOriginIn?: Point };
export type Figure = { floor: string; feetIn: Point };
type Socket = readonly [member: string, socket: string];
export type Joint = { support: Socket | readonly ['ground']; seat: Socket; preset?: string };
export type House = {
  members: Record<string, Member>;
  finishes: Record<string, Finish>;
  joints: Joint[];
  figure: Figure | null;
};
export type Issue = { message: string; objectId?: string };
export const groundIn = rules.editor.groundYIn;
export const gridIn = rules.editor.gridSpacingIn;
export const FIGURE_ID = 'figure';

const bounds = rules.editor.playableBoundsFt;
const epsilon = 1e-6;

export function emptyHouse(): House {
  return { members: {}, finishes: {}, joints: [], figure: null };
}

export function localToWorld(member: Member, [x, y]: Point): Point {
  const [ox, oy] = member.originIn;
  return member.rotationDeg === 90 ? [ox - y, oy + x] : [ox + x, oy + y];
}

export function worldToLocal(member: Member, [x, y]: Point): Point {
  const [ox, oy] = member.originIn;
  return member.rotationDeg === 90 ? [y - oy, ox - x] : [x - ox, y - oy];
}

function rectangle(x: number, y: number, width: number, height: number): Point[] {
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
}

export function outline(member: Member): Point[] {
  const geometry = parts[member.part].geometry;
  const points: Point[] = 'riseIn' in geometry
    ? [[0, 0], [geometry.widthIn, 0], [geometry.widthIn / 2, geometry.riseIn]]
    : rectangle(geometry.xMinIn, 0, geometry.widthIn, geometry.heightIn);
  return points.map((point) => localToWorld(member, point));
}

export function finishOutline(house: House, finish: Finish) {
  const host = house.members[finish.host];
  const geometry = parts[finish.part].geometry;
  if (!('heightIn' in geometry) || !finish.wallFaceOriginIn) return outline(host);
  const [u, y] = finish.wallFaceOriginIn;
  return rectangle(u - parts[host.part].geometry.depthIn / 2, y, geometry.widthIn, geometry.heightIn)
    .map((point) => localToWorld(host, point));
}

export function containsPoint(polygon: Point[], point: Point, tolerance = 0) {
  return polygon.every(([x, y], index) => {
    const [nextX, nextY] = polygon[(index + 1) % polygon.length];
    const dx = nextX - x;
    const dy = nextY - y;
    return dx * (point[1] - y) - dy * (point[0] - x) >= -tolerance * Math.hypot(dx, dy);
  });
}

function overlaps(first: Point[], second: Point[]) {
  return [first, second].every((polygon) => polygon.every(([x, y], index) => {
    const [nextX, nextY] = polygon[(index + 1) % polygon.length];
    const project = ([px, py]: Point) => (y - nextY) * px + (nextX - x) * py;
    const a = first.map(project);
    const b = second.map(project);
    return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) > epsilon;
  }));
}

export function memberIssue(house: House, id: string, member: Member): Issue | undefined {
  const pointList = outline(member);
  if (pointList.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) {
    return { objectId: id, message: 'The part must have finite coordinates.' };
  }
  if (pointList.some(([, y]) => y < groundIn - epsilon)) {
    return { objectId: id, message: 'Keep the entire part above the ground line.' };
  }
  if (pointList.some(([x, y]) => x < bounds.minX * INCHES_PER_FOOT - epsilon
    || x > bounds.maxX * INCHES_PER_FOOT + epsilon || y > bounds.maxY * INCHES_PER_FOOT + epsilon)) {
    return { objectId: id, message: 'Keep the entire part inside the construction grid.' };
  }
  const collision = Object.entries(house.members).find(([otherId, other]) => otherId !== id && overlaps(pointList, outline(other)));
  if (collision) return { objectId: collision[0], message: `This overlaps the ${parts[collision[1].part].name.toLowerCase()}.` };
}

export function finishIssue(house: House, id: string, finish: Finish): Issue | undefined {
  const host = house.members[finish.host];
  const part = parts[finish.part];
  if (!host || part.hostCategory !== parts[host.part].category) {
    return { objectId: id, message: `Attach the ${part.name.toLowerCase()} to a ${part.hostCategory}.` };
  }
  const onHost = Object.entries(house.finishes).filter(([otherId, other]) => otherId !== id && other.host === finish.host);
  if ('heightIn' in part.geometry) {
    const shape = parts[host.part].geometry;
    if (!finish.wallFaceOriginIn || !('heightIn' in shape)) return { objectId: id, message: 'Choose a position on the wall face.' };
    const [u, y] = finish.wallFaceOriginIn;
    if (!Number.isFinite(u) || !Number.isFinite(y) || u < 0 || y < 0
      || u + part.geometry.widthIn > shape.depthIn || y + part.geometry.heightIn > shape.heightIn) {
      return { objectId: finish.host, message: `Keep the whole ${part.name.toLowerCase()} within the wall face.` };
    }
    for (const [otherId, other] of onHost) {
      if (overlaps(finishOutline(house, finish), finishOutline(house, other))) {
        return { objectId: otherId, message: 'Finishes on the same wall cannot overlap.' };
      }
    }
  } else if (onHost.length) {
    return { objectId: onHost[0][0], message: 'This roof already has a finish.' };
  }
}

export function sockets(member: Member, kind: 'seats' | 'supports') {
  const entries = Object.entries(parts[member.part][kind]);
  return entries.map(([name, coordinates]) => ({ name, point: localToWorld(member, coordinates as unknown as Point) }));
}

function samePoint(a: Point, b: Point) {
  return Math.abs(a[0] - b[0]) <= epsilon && Math.abs(a[1] - b[1]) <= epsilon;
}

function sameSocket(a: readonly string[], b: readonly string[]) {
  return a[0] === b[0] && a[1] === b[1];
}

export function jointPoint(house: House, joint: Joint) {
  return sockets(house.members[joint.seat[0]], 'seats').find((socket) => socket.name === joint.seat[1])!.point;
}

function reconnect(house: House, affected: Set<string>): Joint[] {
  const members = Object.entries(house.members);
  const next = house.joints.filter(({ seat, support }) => !affected.has(seat[0]) && !affected.has(support[0]));
  const seatTaken = (id: string, name: string) => next.some(({ seat }) => sameSocket(seat, [id, name]));
  const supportTaken = (id: string, name: string) => next.some(({ support }) => sameSocket(support, [id, name]));
  function add(support: Joint['support'], seat: Socket, member: Member) {
    const from = support[0] === 'ground' ? 'ground' : parts[house.members[support[0]].part].category;
    const previous = house.joints.find((joint) => sameSocket(joint.support, support) && sameSocket(joint.seat, seat));
    const preset = connectionPreset(from, member.part, previous?.preset);
    if (preset) next.push({ support, seat, preset });
  }
  for (const [id, member] of members) {
    if (member.rotationDeg) continue;
    for (const seat of sockets(member, 'seats')) {
      if (seatTaken(id, seat.name)) continue;
      if (affected.has(id) && seat.name === 'ground-center' && Math.abs(seat.point[1] - groundIn) <= epsilon) {
        add(['ground'], [id, seat.name], member);
      }
      for (const [otherId, other] of members) {
        if (id === otherId || other.rotationDeg || (!affected.has(id) && !affected.has(otherId))) continue;
        if (!connectionPreset(parts[other.part].category, member.part)) continue;
        const support = sockets(other, 'supports').find((socket) => samePoint(socket.point, seat.point)
          && !supportTaken(otherId, socket.name));
        if (!support || seatTaken(id, seat.name)) continue;
        add([otherId, support.name], [id, seat.name], member);
      }
    }
  }
  return next;
}

export function incompatibleContact(house: House, id: string, member: Member): Issue | undefined {
  if (member.rotationDeg) return undefined;
  for (const [otherId, other] of Object.entries(house.members)) {
    if (otherId === id || other.rotationDeg) continue;
    const incoming = sockets(member, 'seats').some((seat) => sockets(other, 'supports').some((support) => samePoint(seat.point, support.point)));
    const outgoing = sockets(member, 'supports').some((support) => sockets(other, 'seats').some((seat) => samePoint(support.point, seat.point)));
    if ((incoming && !connectionPreset(parts[other.part].category, member.part))
      || (outgoing && !connectionPreset(parts[member.part].category, other.part))) {
      return { objectId: otherId, message: `These sockets cannot connect to the ${parts[other.part].name.toLowerCase()}.` };
    }
  }
}

export function putMember(house: House, id: string, member: Member) {
  const next = { ...house, members: { ...house.members, [id]: member } };
  const figure = house.figure;
  if (figure?.floor === id) {
    const old = house.members[id];
    const oldTop = sockets(old, 'supports')[0].point[1];
    const newTop = sockets(member, 'supports')[0].point[1];
    next.figure = { floor: id, feetIn: [figure.feetIn[0] + member.originIn[0] - old.originIn[0], figure.feetIn[1] + newTop - oldTop] };
  }
  next.joints = reconnect(next, new Set([id]));
  return next;
}

export function changeMemberMaterial(house: House, id: string, part: MemberPartId) {
  const previous = house.members[id];
  const member = { ...previous, part };
  const oldSupports = sockets(previous, 'supports');
  const newSupports = sockets(member, 'supports');
  const rise = oldSupports.length ? newSupports[0].point[1] - oldSupports[0].point[1] : 0;
  const affected = new Set([id]);
  if (rise) {
    for (const supportId of affected) {
      for (const joint of house.joints) {
        if (joint.support[0] === supportId) affected.add(joint.seat[0]);
      }
    }
  }
  const members = { ...house.members, [id]: member };
  for (const dependent of affected) {
    if (dependent === id) continue;
    const [x, y] = members[dependent].originIn;
    members[dependent] = { ...members[dependent], originIn: [x, y + rise] };
  }
  const next = { ...house, members };
  for (const changed of affected) {
    const issue = memberIssue(next, changed, members[changed]) ?? incompatibleContact(next, changed, members[changed]);
    if (issue) return { issue };
  }
  if (next.figure && affected.has(next.figure.floor)) {
    const [x, y] = next.figure.feetIn;
    next.figure = { ...next.figure, feetIn: [x, y + rise] };
  }
  next.joints = reconnect(next, affected);
  return { house: next };
}

export function removeObject(house: House, id: string): House {
  const { [id]: _member, ...members } = house.members;
  const finishes = Object.fromEntries(Object.entries(house.finishes).filter(([key, finish]) => key !== id && finish.host !== id));
  return {
    members, finishes,
    joints: house.joints.filter(({ seat, support }) => seat[0] !== id && support[0] !== id),
    figure: id === FIGURE_ID || house.figure?.floor === id ? null : house.figure,
  };
}

export function houseCost(house: House) {
  return [...Object.values(house.members), ...Object.values(house.finishes)]
    .reduce((total, object) => total + parts[object.part].priceUsdPerPlacement, 0);
}

export function supportedMembers(house: House) {
  const supported = new Set(['ground']);
  let added = true;
  while (added) {
    added = false;
    for (const [id, member] of Object.entries(house.members)) {
      if (supported.has(id)) continue;
      const seats = sockets(member, 'seats');
      const seated = seats.every(({ name }) => house.joints.some(({ support, seat }) => sameSocket(seat, [id, name])
        && supported.has(support[0])));
      if (seated) {
        supported.add(id);
        added = true;
      }
    }
  }
  return supported;
}

export function roomOnFloor(house: House, id: string, supported: Set<string>) {
  const floor = house.members[id];
  if (!floor || !supported.has(id)) return undefined;
  const floorCategory = parts[floor.part].category;
  if (floorCategory !== 'floor' && floorCategory !== 'foundation') return undefined;
  const [left, right] = sockets(floor, 'supports');
  const walls = [left, right].map(({ name }) => house.joints.find(({ seat, support }) => sameSocket(support, [id, name])
    && parts[house.members[seat[0]].part].category === 'wall')?.seat[0]);
  if (!walls[0] || !walls[1] || walls[0] === walls[1]) return undefined;
  const [leftWall, rightWall] = walls as [string, string];
  const overhead = house.joints.find(({ support, seat }) => {
    if (support[0] !== leftWall || !supported.has(seat[0])) return false;
    const category = parts[house.members[seat[0]].part].category;
    return (category === 'ceiling' || category === 'roof' || category === 'floor')
      && house.joints.some((joint) => joint.support[0] === rightWall && joint.seat[0] === seat[0]);
  });
  if (!overhead) return undefined;
  const leftShape = parts[house.members[leftWall].part].geometry;
  const rightShape = parts[house.members[rightWall].part].geometry;
  return {
    left: left.point[0] + leftShape.widthIn / 2,
    right: right.point[0] - rightShape.widthIn / 2,
    floorY: left.point[1],
    ceilingY: jointPoint(house, overhead)[1],
  };
}

export function figureFits(room: NonNullable<ReturnType<typeof roomOnFloor>>, [x, y]: Point) {
  const halfWidth = rules.figure.collisionWidthIn / 2;
  return Number.isFinite(x) && Math.abs(room.floorY - y) <= epsilon && x - halfWidth >= room.left
    && x + halfWidth <= room.right && y + rules.figure.heightIn <= room.ceilingY;
}

function checkJoints(house: House): Issue | undefined {
  const occupiedSeats = new Set<string>();
  const occupiedSupports = new Set<string>();
  for (const { seat, support, preset } of house.joints) {
    const [id, seatName] = seat;
    const member = house.members[id];
    const target = member && !member.rotationDeg && sockets(member, 'seats').find(({ name }) => name === seatName);
    const fault = { objectId: id, message: 'A connection has misaligned or incompatible sockets. Move the part to reconnect it.' };
    if (!target || occupiedSeats.has(seat.join('/'))) return fault;
    if (support[0] === 'ground') {
      if (seatName !== 'ground-center' || Math.abs(target.point[1] - groundIn) > epsilon
        || !connectionPreset('ground', member.part)) return fault;
    } else {
      const backing = house.members[support[0]];
      const socket = backing && !backing.rotationDeg && sockets(backing, 'supports').find(({ name }) => name === support[1]);
      if (!socket || !samePoint(socket.point, target.point) || occupiedSupports.has(support.join('/'))) return fault;
      const expected = connectionPreset(parts[backing.part].category, member.part, preset);
      if (!expected || (preset && preset !== expected)) return fault;
      occupiedSupports.add(support.join('/'));
    }
    occupiedSeats.add(seat.join('/'));
  }
}

export function validateHouse(house: House): Issue | undefined {
  const entries = Object.entries(house.members);
  if (!entries.length) return { message: 'Place a foundation to start building.' };
  for (const [id, member] of entries) {
    const issue = memberIssue(house, id, member);
    if (issue) return issue;
  }
  const jointIssue = checkJoints(house);
  if (jointIssue) return jointIssue;
  const anchored = house.joints.some(({ support }) => support[0] === 'ground');
  if (!anchored) {
    const foundation = entries.find(([, member]) => parts[member.part].category === 'foundation');
    return { objectId: foundation?.[0] ?? entries[0][0], message: 'The house needs a foundation anchored to the ground.' };
  }
  const supported = supportedMembers(house);
  const unsupported = entries.filter(([id]) => !supported.has(id));
  if (unsupported.length) {
    const [id, member] = unsupported.find(([key, part]) => sockets(part, 'seats').some(({ name }) => !house.joints
      .some(({ seat }) => sameSocket(seat, [key, name])))) ?? unsupported[0];
    return { objectId: id, message: `Connect every seat of the ${parts[member.part].name.toLowerCase()} to anchored supports.` };
  }
  for (const [id, finish] of Object.entries(house.finishes)) {
    const issue = finishIssue(house, id, finish);
    if (issue) return issue;
  }
  if (!house.figure) return { message: 'Place the figure on a supported floor inside the house.' };
  const room = roomOnFloor(house, house.figure.floor, supported);
  if (!room || !figureFits(room, house.figure.feetIn)) {
    return { objectId: FIGURE_ID, message: 'Move the figure onto an anchored floor between connected walls with shelter above.' };
  }
}
