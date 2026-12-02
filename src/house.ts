import rules from '../game-data/rules.json';
import { connectionPreset, partPriceUsd, parts } from './catalog';
import type { FinishPartId, MemberPartId } from './catalog';
import { INCHES_PER_FOOT } from './viewport';

export type Point = readonly [x: number, y: number];
export type Rotation = 0 | 90;
export type Member = { part: MemberPartId; originIn: Point; rotationDeg?: Rotation;
  dimensions?: { widthIn?: number; heightIn?: number; riseIn?: number } };
export type Finish = { part: FinishPartId; host: string; wallFaceOriginIn?: Point };
export type Figure = { floor: string; feetIn: Point };
type Socket = readonly [member: string, socket: string];
export type Joint = { support: Socket | readonly ['ground']; seat: Socket; preset?: string;
  surfaceXIn?: number; seatXIn?: number };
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

export function snapToGrid(value: number) {
  const step = Math.round(value / gridIn);
  return step === 0 ? 0 : step * gridIn;
}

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

export function memberGeometry(member: Member) {
  const geometry = parts[member.part].geometry;
  const size = member.dimensions;
  const widthIn = size?.widthIn ?? geometry.widthIn;
  return 'riseIn' in geometry
    ? { ...geometry, widthIn, riseIn: size?.riseIn ?? geometry.riseIn }
    : { ...geometry, widthIn, heightIn: size?.heightIn ?? geometry.heightIn };
}

export function outline(member: Member): Point[] {
  const geometry = memberGeometry(member);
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
  const shape = memberGeometry(member);
  if (shape.widthIn <= 0 || ('riseIn' in shape ? shape.riseIn : shape.heightIn) <= 0) {
    return { objectId: id, message: 'Use positive dimensions for the part.' };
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
    const shape = memberGeometry(host);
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
  const template = parts[member.part];
  const shape = memberGeometry(member);
  const widthChange = shape.widthIn - template.geometry.widthIn;
  return Object.entries(template[kind]).map(([name, [x, y]]) => {
    const localX = name === 'ground-center' ? x + widthChange / 2 : name.startsWith('right-') ? x + widthChange : x;
    const localY = kind === 'supports' && 'heightIn' in shape ? shape.heightIn : y;
    return { name, point: localToWorld(member, [localX, localY]) };
  });
}

export function acceptsWallHeads(part: MemberPartId) {
  const category = parts[part].category;
  return category === 'floor' || category === 'ceiling' || category === 'roof';
}

export function bearingFace(member: Member, face: 'top' | 'bottom') {
  const category = parts[member.part].category;
  if (member.rotationDeg) return undefined;
  if (face === 'top' ? category !== 'floor' && category !== 'ceiling' && category !== 'foundation' : !acceptsWallHeads(member.part)) return undefined;
  const shape = memberGeometry(member);
  const [x, y] = member.originIn;
  const left = x + ('xMinIn' in shape ? shape.xMinIn : 0);
  const elevation = face === 'top' && 'heightIn' in shape ? y + shape.heightIn : y;
  return { left, right: left + shape.widthIn, y: elevation };
}

export function bearingSnapPoints(member: Member, face: 'top' | 'bottom'): Point[] {
  const surface = bearingFace(member, face);
  if (!surface) return [];
  const points: Point[] = [];
  for (let x = Math.ceil(surface.left / gridIn) * gridIn; x <= surface.right; x += gridIn) {
    points.push([x === 0 ? 0 : x, surface.y]);
  }
  return points;
}

function withinSpan(surface: NonNullable<ReturnType<typeof bearingFace>>, x: number) {
  return x >= surface.left - epsilon && x <= surface.right + epsilon;
}

function samePoint(a: Point, b: Point) {
  return Math.abs(a[0] - b[0]) <= epsilon && Math.abs(a[1] - b[1]) <= epsilon;
}

function sameSocket(a: readonly string[], b: readonly string[]) {
  return a[0] === b[0] && a[1] === b[1];
}

function jointSeatPoint(member: Member, joint: Joint): Point | undefined {
  if (joint.seat[1] === 'underside' && joint.seatXIn !== undefined) {
    const surface = bearingFace(member, 'bottom');
    const x = member.originIn[0] + joint.seatXIn;
    if (surface && withinSpan(surface, x)) return [x, surface.y];
    return undefined;
  }
  if (joint.seatXIn === undefined) return sockets(member, 'seats').find((socket) => socket.name === joint.seat[1])?.point;
}

export function jointPoint(house: House, joint: Joint) {
  return jointSeatPoint(house.members[joint.seat[0]], joint)!;
}

function reconnect(house: House, affected: Set<string>): Joint[] {
  const members = Object.entries(house.members);
  const next = house.joints.filter(({ seat, support }) => !affected.has(seat[0]) && !affected.has(support[0]));
  const seatTaken = (id: string, name: string) => next.some(({ seat }) => sameSocket(seat, [id, name]));
  const supportTaken = (id: string, name: string, surfaceXIn?: number) => next.some((joint) => sameSocket(joint.support, [id, name])
    && joint.surfaceXIn === surfaceXIn);
  function add(joint: Joint, member: Member) {
    const from = joint.support[0] === 'ground' ? 'ground' : parts[house.members[joint.support[0]].part].category;
    // A wall can keep its bearing while a span resize moves the eave away from it.
    const followsWall = from === 'wall' && acceptsWallHeads(member.part);
    const previous = house.joints.find((old) => old.support[0] === joint.support[0] && old.seat[0] === joint.seat[0]
      && (followsWall || sameSocket(old.seat, joint.seat)));
    const preset = connectionPreset(from, member.part, previous?.preset);
    if (preset) next.push({ ...joint, preset });
  }
  for (const [id, member] of members) {
    if (member.rotationDeg) continue;
    for (const seat of sockets(member, 'seats')) {
      if (seatTaken(id, seat.name)) continue;
      if (affected.has(id) && seat.name === 'ground-center' && Math.abs(seat.point[1] - groundIn) <= epsilon) {
        add({ support: ['ground'], seat: [id, seat.name] }, member);
      }
      for (const [otherId, other] of members) {
        if (id === otherId || other.rotationDeg || (!affected.has(id) && !affected.has(otherId))) continue;
        if (!connectionPreset(parts[other.part].category, member.part)) continue;
        if (seatTaken(id, seat.name)) continue;
        const support = sockets(other, 'supports').find((socket) => samePoint(socket.point, seat.point));
        if (support) {
          if (!supportTaken(otherId, support.name)) add({ support: [otherId, support.name], seat: [id, seat.name] }, member);
          continue;
        }
        const surface = parts[member.part].category === 'wall' ? bearingFace(other, 'top') : undefined;
        if (!surface) continue;
        const [x, y] = seat.point;
        const offset = x - other.originIn[0];
        if (withinSpan(surface, x) && Math.abs(y - surface.y) <= epsilon && !supportTaken(otherId, 'top-surface', offset)) {
          add({ support: [otherId, 'top-surface'], seat: [id, seat.name], surfaceXIn: offset }, member);
        }
      }
    }
    const underside = bearingFace(member, 'bottom');
    if (!underside) continue;
    for (const [wallId, wall] of members) {
      if (wall.rotationDeg || parts[wall.part].category !== 'wall' || (!affected.has(id) && !affected.has(wallId))) continue;
      if (supportTaken(wallId, 'head')) continue;
      const [x, y] = sockets(wall, 'supports')[0].point;
      if (withinSpan(underside, x) && Math.abs(y - underside.y) <= epsilon) {
        add({ support: [wallId, 'head'], seat: [id, 'underside'], seatXIn: x - member.originIn[0] }, member);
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
  return reshapeMember(house, id, { ...house.members[id], part });
}

export function reshapeMember(house: House, id: string, member: Member) {
  const previous = house.members[id];
  const oldSupports = sockets(previous, 'supports');
  const newSupports = sockets(member, 'supports');
  const rise = oldSupports.length ? newSupports[0].point[1] - oldSupports[0].point[1] : 0;
  const carry = !member.rotationDeg && (parts[member.part].category !== 'wall' || rise > 0) ? rise : 0;
  const affected = new Set([id]);
  if (carry) {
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
    members[dependent] = { ...members[dependent], originIn: [x, y + carry] };
  }
  const next = { ...house, members };
  for (const changed of affected) {
    const issue = memberIssue(next, changed, members[changed]) ?? incompatibleContact(next, changed, members[changed]);
    if (issue) return { issue };
  }
  for (const [finishId, finish] of Object.entries(next.finishes)) {
    if (!affected.has(finish.host)) continue;
    const issue = finishIssue(next, finishId, finish);
    if (issue) return { issue };
  }
  if (next.figure && affected.has(next.figure.floor)) {
    const [x, y] = next.figure.feetIn;
    next.figure = { ...next.figure, feetIn: [x, y + carry] };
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
  const members = Object.values(house.members).reduce((sum, member) => sum + partPriceUsd(member.part, memberGeometry(member)), 0);
  const finishes = Object.values(house.finishes).reduce((sum, finish) => sum + partPriceUsd(finish.part,
    finish.part === 'asphalt-roof-finish' ? memberGeometry(house.members[finish.host]) : undefined), 0);
  return Math.round((members + finishes) * 100) / 100;
}

export function supportedMembers(house: House) {
  const supported = new Set(['ground']);
  let added = true;
  while (added) {
    added = false;
    for (const [id, member] of Object.entries(house.members)) {
      if (supported.has(id)) continue;
      const seats = sockets(member, 'seats');
      const bearings = house.joints.filter(({ support, seat }) => seat[0] === id && supported.has(support[0]));
      const seated = seats.every(({ name }) => bearings.some(({ seat }) => seat[1] === name));
      const onWalls = acceptsWallHeads(member.part) && new Set(bearings
        .filter(({ support }) => support[0] !== 'ground' && parts[house.members[support[0]].part].category === 'wall')
        .map(({ support }) => support[0])).size >= 2;
      if (seated || onWalls) {
        supported.add(id);
        added = true;
      }
    }
  }
  return supported;
}

export function roomsOnFloor(house: House, id: string, supported: Set<string>) {
  const floor = house.members[id];
  if (!floor || !supported.has(id)) return [];
  const floorCategory = parts[floor.part].category;
  if (floorCategory !== 'floor' && floorCategory !== 'foundation') return [];
  const wallIds = house.joints.filter(({ support, seat }) => support[0] === id && parts[house.members[seat[0]].part].category === 'wall')
    .map(({ seat }) => seat[0]).sort((a, b) => house.members[a].originIn[0] - house.members[b].originIn[0]);
  const floorY = sockets(floor, 'supports')[0].point[1];
  const rooms = [];
  for (const [overheadId, overhead] of Object.entries(house.members)) {
    const category = parts[overhead.part].category;
    if (!supported.has(overheadId) || (category !== 'roof' && category !== 'ceiling' && category !== 'floor')) continue;
    const bearings = house.joints.filter(({ seat, support }) => seat[0] === overheadId && wallIds.includes(support[0]));
    if (bearings.length < 2) continue;
    const indices = bearings.map(({ support }) => wallIds.indexOf(support[0]));
    const ceilingY = jointPoint(house, bearings[0])[1];
    for (let index = Math.min(...indices); index < Math.max(...indices); index += 1) {
      const leftWall = house.members[wallIds[index]];
      const rightWall = house.members[wallIds[index + 1]];
      rooms.push({
        left: leftWall.originIn[0] + memberGeometry(leftWall).widthIn / 2,
        right: rightWall.originIn[0] - memberGeometry(rightWall).widthIn / 2,
        floorY, ceilingY,
      });
    }
  }
  return rooms;
}

export function figureFits(room: ReturnType<typeof roomsOnFloor>[number], [x, y]: Point) {
  const halfWidth = rules.figure.collisionWidthIn / 2;
  return Number.isFinite(x) && Math.abs(room.floorY - y) <= epsilon && x - halfWidth >= room.left
    && x + halfWidth <= room.right && y + rules.figure.heightIn <= room.ceilingY;
}

function checkJoints(house: House): Issue | undefined {
  const occupiedSeats = new Set<string>();
  const occupiedSupports = new Set<string>();
  for (const joint of house.joints) {
    const { seat, support, preset, surfaceXIn, seatXIn } = joint;
    const [id, seatName] = seat;
    const member = house.members[id];
    const target = member && !member.rotationDeg && jointSeatPoint(member, joint);
    const fault = { objectId: id, message: 'A connection has misaligned or incompatible sockets. Move the part to reconnect it.' };
    const seatKey = seatXIn === undefined ? seat.join('/') : `${seat.join('/')}/${seatXIn}`;
    if (!target || occupiedSeats.has(seatKey)) return fault;
    if (support[0] === 'ground') {
      if (seatName !== 'ground-center' || Math.abs(target[1] - groundIn) > epsilon
        || !connectionPreset('ground', member.part)) return fault;
    } else {
      const backing = house.members[support[0]];
      if (!backing || backing.rotationDeg) return fault;
      if (seatXIn !== undefined && (parts[backing.part].category !== 'wall' || support[1] !== 'head')) return fault;
      const key = surfaceXIn === undefined ? support.join('/') : `${support.join('/')}/${surfaceXIn}`;
      let point: Point | undefined;
      if (support[1] === 'top-surface' && surfaceXIn !== undefined && parts[member.part].category === 'wall') {
        const surface = bearingFace(backing, 'top');
        const x = backing.originIn[0] + surfaceXIn;
        if (surface && withinSpan(surface, x)) point = [x, surface.y];
      } else if (surfaceXIn === undefined) point = sockets(backing, 'supports').find(({ name }) => name === support[1])?.point;
      if (!point || !samePoint(point, target) || occupiedSupports.has(key)) return fault;
      const expected = connectionPreset(parts[backing.part].category, member.part, preset);
      if (!expected || (preset && preset !== expected)) return fault;
      occupiedSupports.add(key);
    }
    occupiedSeats.add(seatKey);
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
    if (acceptsWallHeads(member.part)) {
      const part = parts[member.part];
      const base = part.category === 'floor' ? 'foundation' : 'ceiling';
      return { objectId: id, message: `Support the ${part.name.toLowerCase()} on both ${base} sockets or on at least two anchored wall heads.` };
    }
    return { objectId: id, message: `Connect every seat of the ${parts[member.part].name.toLowerCase()} to anchored supports.` };
  }
  for (const [id, finish] of Object.entries(house.finishes)) {
    const issue = finishIssue(house, id, finish);
    if (issue) return issue;
  }
  if (!house.figure) return { message: 'Place the figure on a supported floor inside the house.' };
  const figure = house.figure;
  if (!roomsOnFloor(house, figure.floor, supported).some((room) => figureFits(room, figure.feetIn))) {
    return { objectId: FIGURE_ID, message: 'Move the figure onto an anchored floor between connected walls with shelter above.' };
  }
}
