import { BoxShape, PolygonShape, Vec2, WeldJoint, World } from 'planck';
import type { Body, Joint as PhysicsJoint } from 'planck';
import rules from '../game-data/rules.json';
import { connectionPreset, connectionPresets, partWeightLbf, parts } from './catalog';
import type { House, Member, Point } from './house';
import { jointPoint, memberGeometry } from './house';

const metresPerFoot = 0.3048;
const metresPerInch = metresPerFoot / 12;
const newtonsPerLbf = 4.4482216152605;
const kilogramsPerSlug = 14.59390293720636;
const newtonMetresPerLbfFoot = newtonsPerLbf * metresPerFoot;
const fixedTimeStepS = 1 / rules.physics.stepsPerSecond;
const groundHalfHeightM = 0.5;

export const physicsUnits = {
  inchesToMetres: (inches: number) => inches * metresPerInch,
  metresToInches: (metres: number) => metres / metresPerInch,
  poundsForceToNewtons: (poundsForce: number) => poundsForce * newtonsPerLbf,
  newtonsToPoundsForce: (newtons: number) => newtons / newtonsPerLbf,
  poundFeetToNewtonMetres: (poundFeet: number) => poundFeet * newtonMetresPerLbfFoot,
  newtonMetresToPoundFeet: (newtonMetres: number) => newtonMetres / newtonMetresPerLbfFoot,
  poundsForceToKilograms: (poundsForce: number) => poundsForce / rules.physics.gravityFtPerS2 * kilogramsPerSlug,
  kilogramsToPoundsForce: (kilograms: number) => kilograms / kilogramsPerSlug * rules.physics.gravityFtPerS2,
};

type LoadAxis = 'x' | 'y';
type SupportId = 'ground' | string;
type Preset = (typeof connectionPresets)[keyof typeof connectionPresets];

export type ConnectionCapacity = Pick<Preset, 'axialLbf' | 'shearLbf' | 'momentLbfFt'>;
export type ConnectionDemand = { axialLbf: number; shearLbf: number; momentLbfFt: number };
export type ConnectionReaction = ConnectionDemand & {
  id: string;
  supportId: SupportId;
  seatId: string;
  forceLbf: Point;
  momentLbfFtSigned: number;
  utilization: number;
};

type BodyDefinition = {
  id: string;
  originIn: Point;
  verticesIn: Point[];
  weightLbf: number;
  loadAxis: LoadAxis;
  angleRad?: number;
  gravityScale?: number;
};

type ConnectionDefinition = {
  id: string;
  supportId: SupportId;
  seatId: string;
  anchorIn: Point;
  presetId: string;
  loadAxis: LoadAxis;
};

type ConnectionRecord = {
  joint: PhysicsJoint;
  supportId: SupportId;
  seatId: string;
  seat: Body;
  loadAxis: LoadAxis;
  capacity: ConnectionCapacity;
};

export type BrokenConnection = {
  id: string;
  supportId: SupportId;
  seatId: string;
  pointIn: Point;
  utilization: number;
};

function assertFinite(name: string, value: number) {
  if (!Number.isFinite(value)) throw new Error(`Non-finite physics value for ${name}.`);
}

export class ConnectionFailureExposure {
  private readonly exposureSteps = new Map<string, number>();
  private readonly brokenIds = new Set<string>();
  private readonly requiredSteps = Math.ceil(
    rules.physics.connectionFailure.continuousOverloadS * rules.physics.stepsPerSecond - 1e-9,
  );

  update(id: string, utilization: number) {
    assertFinite(`${id} connection utilization`, utilization);
    if (utilization < 0) throw new RangeError('Connection utilization must not be negative.');
    if (this.brokenIds.has(id)) return false;
    if (utilization < rules.physics.connectionFailure.utilizationRatio) {
      this.exposureSteps.delete(id);
      return false;
    }
    const steps = (this.exposureSteps.get(id) ?? 0) + 1;
    if (steps < this.requiredSteps) {
      this.exposureSteps.set(id, steps);
      return false;
    }
    this.exposureSteps.delete(id);
    this.brokenIds.add(id);
    return true;
  }
}

function polygonAreaM2(verticesIn: Point[]) {
  let twiceAreaIn2 = 0;
  for (let index = 0; index < verticesIn.length; index += 1) {
    const [x, y] = verticesIn[index];
    const [nextX, nextY] = verticesIn[(index + 1) % verticesIn.length];
    twiceAreaIn2 += x * nextY - nextX * y;
  }
  return Math.abs(twiceAreaIn2 / 2) * metresPerInch ** 2;
}

export function memberVerticesIn(member: Member) {
  const shape = memberGeometry(member);
  if ('riseIn' in shape) {
    return [[0, 0], [shape.widthIn, 0], [shape.widthIn / 2, shape.riseIn]] satisfies Point[];
  }
  const left = 'xMinIn' in shape ? shape.xMinIn : 0;
  return [[left, 0], [left + shape.widthIn, 0], [left + shape.widthIn, shape.heightIn],
    [left, shape.heightIn]] satisfies Point[];
}

function loadAxisFor(part: Member['part']): LoadAxis {
  const axis = parts[part].loadAxis;
  if (axis !== 'x' && axis !== 'y') throw new Error(`Part ${part} has an invalid load axis.`);
  return axis;
}

export function connectionUtilization(demand: ConnectionDemand, capacity: ConnectionCapacity) {
  for (const [name, value] of Object.entries(demand)) {
    assertFinite(name, value);
    if (value < 0) throw new RangeError(`${name} must not be negative.`);
  }
  const capacities = [
    ['axial capacity', capacity.axialLbf],
    ['shear capacity', capacity.shearLbf],
    ['moment capacity', capacity.momentLbfFt],
  ] as const;
  for (const [name, value] of capacities) {
    assertFinite(name, value);
    if (value <= 0) throw new RangeError(`${name} must be positive.`);
  }
  return Math.max(
    demand.axialLbf / capacity.axialLbf,
    demand.shearLbf / capacity.shearLbf,
    demand.momentLbfFt / capacity.momentLbfFt,
  );
}

export class StructuralPhysics {
  private readonly world: World;
  private readonly ground: Body;
  private readonly bodies = new Map<string, Body>();
  private readonly connections = new Map<string, ConnectionRecord>();
  private readonly groundAnchoredBodies = new Set<Body>();
  private readonly broken = new Map<string, BrokenConnection>();
  private readonly failureExposure = new ConnectionFailureExposure();
  private groundMotionEnabled = false;
  private currentDriftConnectionId = '';
  maximumJointDriftIn = 0;

  constructor(gravityEnabled = true) {
    const gravityMPerS2 = rules.physics.gravityFtPerS2 * metresPerFoot;
    this.world = new World({ gravity: new Vec2(0, gravityEnabled ? -gravityMPerS2 : 0) });
    this.ground = this.world.createBody({
      type: 'static',
      position: new Vec2(0, -groundHalfHeightM),
    });
    this.ground.createFixture(new BoxShape(100, groundHalfHeightM), { friction: 0.8 });
  }

  addBody(definition: BodyDefinition) {
    const { id, originIn, verticesIn, weightLbf, loadAxis } = definition;
    if (!id || id === 'ground' || this.bodies.has(id)) throw new Error(`Invalid or duplicate physics body ID: ${id}.`);
    for (const [axis, value] of [['origin x', originIn[0]], ['origin y', originIn[1]],
      ...verticesIn.flatMap(([x, y], index) => [[`vertex ${index} x`, x], [`vertex ${index} y`, y]])] as [string, number][]) {
      assertFinite(`${id} ${axis}`, value);
    }
    if (verticesIn.length < 3 || polygonAreaM2(verticesIn) <= 0) throw new Error(`Physics body ${id} needs a non-zero polygon.`);
    assertFinite(`${id} weight`, weightLbf);
    if (weightLbf <= 0) throw new RangeError(`Physics body ${id} needs a positive weight.`);
    const angleRad = definition.angleRad ?? 0;
    const gravityScale = definition.gravityScale ?? 1;
    assertFinite(`${id} angle`, angleRad);
    assertFinite(`${id} gravity scale`, gravityScale);

    const body = this.world.createDynamicBody({
      position: new Vec2(originIn[0] * metresPerInch, originIn[1] * metresPerInch),
      angle: angleRad,
      gravityScale,
    });
    const verticesM = verticesIn.map(([x, y]) => new Vec2(x * metresPerInch, y * metresPerInch));
    const densityKgPerM2 = physicsUnits.poundsForceToKilograms(weightLbf) / polygonAreaM2(verticesIn);
    body.createFixture(new PolygonShape(verticesM), { density: densityKgPerM2, friction: 0.6, restitution: 0 });
    body.setUserData(id);
    this.bodies.set(id, body);
    return id;
  }

  connect(definition: ConnectionDefinition) {
    const { id, supportId, seatId, anchorIn, presetId, loadAxis } = definition;
    if (!id || this.connections.has(id)) throw new Error(`Invalid or duplicate physics joint ID: ${id}.`);
    const support = supportId === 'ground' ? this.ground : this.requireBody(supportId);
    const seat = this.requireBody(seatId);
    const preset = Object.hasOwn(connectionPresets, presetId)
      ? connectionPresets[presetId as keyof typeof connectionPresets]
      : undefined;
    if (!preset) throw new Error(`Unknown connection preset: ${presetId}.`);
    assertFinite(`${id} anchor x`, anchorIn[0]);
    assertFinite(`${id} anchor y`, anchorIn[1]);
    const anchor = new Vec2(anchorIn[0] * metresPerInch, anchorIn[1] * metresPerInch);
    const joint = this.world.createJoint(new WeldJoint({
      frequencyHz: preset.frequencyHz,
      dampingRatio: preset.dampingRatio,
    }, support, seat, anchor));
    if (!joint) throw new Error(`Physics engine rejected connection ${id}.`);
    this.connections.set(id, { joint, supportId, seatId, seat, loadAxis, capacity: preset });
    if (supportId === 'ground') this.groundAnchoredBodies.add(seat);
    return id;
  }

  setGroundVelocityFtPerS(velocityFtPerS: number) {
    assertFinite('ground velocity', velocityFtPerS);
    if (!this.groundMotionEnabled) {
      this.ground.setType('kinematic');
      for (const body of this.groundAnchoredBodies) body.setType('kinematic');
      this.groundMotionEnabled = true;
    }
    const velocity = new Vec2(velocityFtPerS * metresPerFoot, 0);
    this.ground.setLinearVelocity(velocity);
    for (const body of this.groundAnchoredBodies) body.setLinearVelocity(velocity);
  }

  get groundSurfacePositionIn(): Point {
    const position = this.ground.getPosition();
    return [position.x / metresPerInch, (position.y + groundHalfHeightM) / metresPerInch];
  }

  applyForceLbf(id: string, forceLbf: Point, pointIn: Point) {
    const body = this.requireBody(id);
    forceLbf.forEach((value, index) => assertFinite(`force component ${index}`, value));
    pointIn.forEach((value, index) => assertFinite(`force position component ${index}`, value));
    body.applyForce(
      new Vec2(physicsUnits.poundsForceToNewtons(forceLbf[0]), physicsUnits.poundsForceToNewtons(forceLbf[1])),
      new Vec2(pointIn[0] * metresPerInch, pointIn[1] * metresPerInch),
      true,
    );
  }

  step(groundVelocityFtPerS?: number) {
    if (groundVelocityFtPerS !== undefined) this.setGroundVelocityFtPerS(groundVelocityFtPerS);
    this.world.step(fixedTimeStepS, rules.physics.velocityIterations, rules.physics.positionIterations);
    const reactions = this.connectionReactions();
    const overloadedConnections = new Set(reactions
      .filter(({ utilization, supportId }) => supportId !== 'ground'
        && utilization >= rules.physics.connectionFailure.utilizationRatio)
      .map(({ id }) => id));
    const driftByConnection = new Map([...this.connections].map(([id, { joint }]) => [id, this.jointDriftIn(joint)]));
    this.maximumJointDriftIn = Math.max(this.maximumJointDriftIn, ...driftByConnection.values());
    const breaking = reactions.filter((reaction) => {
      if (reaction.supportId === 'ground') return false;
      const overloadedLongEnough = this.failureExposure.update(reaction.id, reaction.utilization);
      return overloadedLongEnough || (driftByConnection.get(reaction.id) ?? 0) > rules.physics.maxJointDriftIn;
    });
    for (const reaction of breaking) this.breakConnection(reaction);
    this.assertValidState(reactions, overloadedConnections);
    return reactions;
  }

  bodyState(id: string) {
    const body = this.requireBody(id);
    const position = body.getPosition();
    const velocity = body.getLinearVelocity();
    const speedFtPerS = Math.hypot(velocity.x, velocity.y) / metresPerFoot;
    const angularSpeedDegPerS = Math.abs(body.getAngularVelocity()) * 180 / Math.PI;
    const state = {
      positionIn: [position.x / metresPerInch, position.y / metresPerInch] as Point,
      angleRad: body.getAngle(),
      speedFtPerS,
      angularSpeedDegPerS,
    };
    for (const [name, value] of Object.entries({ x: state.positionIn[0], y: state.positionIn[1],
      angle: state.angleRad, speed: speedFtPerS, angularSpeed: angularSpeedDegPerS })) {
      assertFinite(`${id} ${name}`, value);
    }
    return state;
  }

  bodyIds() {
    return [...this.bodies.keys()];
  }

  worldPointIn(id: string, localPointIn: Point): Point {
    const point = this.requireBody(id).getWorldPoint(new Vec2(
      localPointIn[0] * metresPerInch, localPointIn[1] * metresPerInch,
    ));
    return [point.x / metresPerInch, point.y / metresPerInch];
  }

  brokenConnections() {
    return [...this.broken.values()];
  }

  failedMemberIds() {
    return new Set([...this.broken.values()].map(({ seatId }) => seatId));
  }

  memberConnectionUtilization() {
    const utilization = new Map<string, number>();
    for (const reaction of this.connectionReactions()) {
      for (const id of [reaction.supportId, reaction.seatId]) {
        if (id !== 'ground') utilization.set(id, Math.max(utilization.get(id) ?? 0, reaction.utilization));
      }
    }
    for (const broken of this.broken.values()) {
      for (const id of [broken.supportId, broken.seatId]) {
        if (id !== 'ground') utilization.set(id, Math.max(utilization.get(id) ?? 0, broken.utilization));
      }
    }
    return utilization;
  }

  anchoredBodyIds() {
    const anchored = new Set<string>();
    let added = true;
    while (added) {
      added = false;
      for (const { supportId, seatId } of this.connections.values()) {
        if ((supportId === 'ground' || anchored.has(supportId)) && !anchored.has(seatId)) {
          anchored.add(seatId);
          added = true;
        }
      }
    }
    return anchored;
  }

  connectionReactions() {
    return [...this.connections].map(([id, record]) => {
      const { joint, supportId, seatId, seat, loadAxis, capacity } = record;
      const forceN = joint.getReactionForce(1 / fixedTimeStepS);
      const forceLbf: Point = [physicsUnits.newtonsToPoundsForce(forceN.x), physicsUnits.newtonsToPoundsForce(forceN.y)];
      const momentLbfFtSigned = physicsUnits.newtonMetresToPoundFeet(joint.getReactionTorque(1 / fixedTimeStepS));
      const angle = seat.getAngle() + (loadAxis === 'y' ? Math.PI / 2 : 0);
      const axialAxis: Point = [Math.cos(angle), Math.sin(angle)];
      const shearAxis: Point = [-axialAxis[1], axialAxis[0]];
      const demand = {
        axialLbf: Math.abs(forceLbf[0] * axialAxis[0] + forceLbf[1] * axialAxis[1]),
        shearLbf: Math.abs(forceLbf[0] * shearAxis[0] + forceLbf[1] * shearAxis[1]),
        momentLbfFt: Math.abs(momentLbfFtSigned),
      };
      return {
        id,
        supportId,
        seatId,
        forceLbf,
        momentLbfFtSigned,
        ...demand,
        utilization: connectionUtilization(demand, capacity),
      };
    });
  }

  groundSupportReactionLbf() {
    const verticalSupportLbf = this.connectionReactions()
      .filter(({ supportId }) => supportId === 'ground')
      .reduce((sum, { forceLbf }) => sum + forceLbf[1], 0);
    return Math.abs(verticalSupportLbf);
  }

  maximumDriftIn(exemptDriftIds: ReadonlySet<string> = new Set()) {
    let maximum = 0;
    let observedMaximum = 0;
    for (const [id, { joint }] of this.connections) {
      const driftIn = this.jointDriftIn(joint);
      observedMaximum = Math.max(observedMaximum, driftIn);
      if (!exemptDriftIds.has(id) && driftIn > maximum) {
        maximum = driftIn;
        this.currentDriftConnectionId = id;
      }
    }
    this.maximumJointDriftIn = Math.max(this.maximumJointDriftIn, observedMaximum);
    return maximum;
  }

  private jointDriftIn(joint: PhysicsJoint) {
    const anchorA = joint.getAnchorA();
    const anchorB = joint.getAnchorB();
    const driftIn = Math.hypot(anchorA.x - anchorB.x, anchorA.y - anchorB.y) / metresPerInch;
    assertFinite('joint drift', driftIn);
    return driftIn;
  }

  private breakConnection(reaction: ConnectionReaction) {
    const connection = this.connections.get(reaction.id);
    if (!connection) return;
    const anchorA = connection.joint.getAnchorA();
    const anchorB = connection.joint.getAnchorB();
    const pointIn: Point = [
      (anchorA.x + anchorB.x) / (2 * metresPerInch),
      (anchorA.y + anchorB.y) / (2 * metresPerInch),
    ];
    this.world.destroyJoint(connection.joint);
    this.connections.delete(reaction.id);
    this.broken.set(reaction.id, {
      id: reaction.id,
      supportId: connection.supportId,
      seatId: connection.seatId,
      pointIn,
      utilization: reaction.utilization,
    });
  }

  private requireBody(id: string) {
    const body = this.bodies.get(id);
    if (!body) throw new Error(`Missing physics body: ${id}.`);
    return body;
  }

  private assertValidState(reactions: ConnectionReaction[], exemptDriftIds: ReadonlySet<string>) {
    for (const id of this.bodies.keys()) this.bodyState(id);
    for (const reaction of reactions) {
      assertFinite(`${reaction.id} axial reaction`, reaction.axialLbf);
      assertFinite(`${reaction.id} shear reaction`, reaction.shearLbf);
      assertFinite(`${reaction.id} moment reaction`, reaction.momentLbfFt);
      assertFinite(`${reaction.id} utilization`, reaction.utilization);
    }
    const driftIn = this.maximumDriftIn(exemptDriftIds);
    if (driftIn > rules.physics.maxJointDriftIn) {
      throw new Error(`Physics joint drift for ${this.currentDriftConnectionId} reached ${driftIn} in, `
        + `exceeding ${rules.physics.maxJointDriftIn} in.`);
    }
  }
}

export function createHousePhysics(house: House, gravityEnabled = true) {
  const simulation = new StructuralPhysics(gravityEnabled);
  const addedWeights = new Map<string, number>();
  for (const [id, finish] of Object.entries(house.finishes)) {
    const weight = finish.part === 'asphalt-roof-finish'
      ? partWeightLbf(finish.part, memberGeometry(house.members[finish.host]))
      : partWeightLbf(finish.part);
    addedWeights.set(finish.host, (addedWeights.get(finish.host) ?? 0) + weight);
  }
  for (const [id, member] of Object.entries(house.members)) {
    const shape = memberGeometry(member);
    const weightLbf = partWeightLbf(member.part, shape) + (addedWeights.get(id) ?? 0);
    simulation.addBody({
      id,
      originIn: member.originIn,
      verticesIn: memberVerticesIn(member),
      weightLbf,
      loadAxis: loadAxisFor(member.part),
      angleRad: (member.rotationDeg ?? 0) * Math.PI / 180,
    });
  }
  house.joints.forEach((joint, index) => {
    const seat = house.members[joint.seat[0]];
    const supportCategory = joint.support[0] === 'ground' ? 'ground' : parts[house.members[joint.support[0]].part].category;
    const presetId = connectionPreset(supportCategory, seat.part, joint.preset);
    if (!presetId) throw new Error(`Connection ${index + 1} has no compatible strength preset.`);
    simulation.connect({
      id: `connection-${index + 1}`,
      supportId: joint.support[0],
      seatId: joint.seat[0],
      anchorIn: jointPoint(house, joint),
      presetId,
      loadAxis: loadAxisFor(seat.part),
    });
  });
  return simulation;
}

export type GravityResult = {
  steps: number;
  durationS: number;
  anchoredMemberCount: number;
  totalMemberCount: number;
  groundSupportReactionLbf: number;
  maximumJointDriftIn: number;
  maximumConnectionUtilization: number;
  finalMaximumSpeedFtPerS: number;
  finalMaximumAngularSpeedDegPerS: number;
  unanchoredMemberIds: string[];
  failureReasons: string[];
  maximumUnanchoredDropIn: number;
};

export function settlePhysicsUnderGravity(simulation: StructuralPhysics): GravityResult {
  const ids = simulation.bodyIds();
  const initialY = new Map(ids.map((id) => [id, simulation.bodyState(id).positionIn[1]]));
  const steps = Math.round(rules.physics.initialSettlingS * rules.physics.stepsPerSecond);
  let maximumConnectionUtilization = 0;
  let reactions = simulation.connectionReactions();
  for (let step = 0; step < steps; step += 1) {
    reactions = simulation.step();
    for (const reaction of reactions) maximumConnectionUtilization = Math.max(maximumConnectionUtilization, reaction.utilization);
  }
  const anchored = simulation.anchoredBodyIds();
  const unanchoredMemberIds = ids.filter((id) => !anchored.has(id));
  const finalStates = ids.map((id) => simulation.bodyState(id));
  const failureReasons: string[] = [];
  if (unanchoredMemberIds.length) {
    failureReasons.push(`No ground load path for ${unanchoredMemberIds.join(', ')}; the structure cannot support its own weight.`);
  }
  if (maximumConnectionUtilization >= 1) {
    failureReasons.push('Self-weight reached or exceeded a connection capacity.');
  }
  const finalMaximumSpeedFtPerS = Math.max(0, ...finalStates.map(({ speedFtPerS }) => speedFtPerS));
  const finalMaximumAngularSpeedDegPerS = Math.max(0, ...finalStates.map(({ angularSpeedDegPerS }) => angularSpeedDegPerS));
  const maximumUnanchoredDropIn = Math.max(0, ...unanchoredMemberIds.map((id) =>
    (initialY.get(id) ?? 0) - simulation.bodyState(id).positionIn[1]));
  return {
    steps,
    durationS: steps / rules.physics.stepsPerSecond,
    anchoredMemberCount: anchored.size,
    totalMemberCount: ids.length,
    groundSupportReactionLbf: simulation.groundSupportReactionLbf(),
    maximumJointDriftIn: simulation.maximumJointDriftIn,
    maximumConnectionUtilization,
    finalMaximumSpeedFtPerS,
    finalMaximumAngularSpeedDegPerS,
    unanchoredMemberIds,
    failureReasons,
    maximumUnanchoredDropIn,
  };
}

export function settleHouseUnderGravity(house: House): GravityResult {
  return settlePhysicsUnderGravity(createHousePhysics(house));
}
