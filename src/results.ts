import rules from '../game-data/rules.json';
import { houseCost } from './house';
import type { House, Point } from './house';
import { parts } from './catalog';
import { memberVerticesIn } from './physics';
import type { StructuralPhysics } from './physics';

export type MemberMotion = { speedFtPerS: number; angularSpeedDegPerS: number };
export type SettlementResult = {
  settled: boolean;
  maximumSpeedFtPerS: number;
  maximumAngularSpeedDegPerS: number;
  unsettledMemberIds: string[];
};

export class FinalSettlementWindow {
  private readonly requiredSteps = Math.round(rules.houseOutcome.finalSettledWindowS * rules.physics.stepsPerSecond);
  private readonly samples: ReadonlyMap<string, MemberMotion>[] = [];

  record(motionByMember: ReadonlyMap<string, MemberMotion>) {
    this.samples.push(new Map(motionByMember));
    if (this.samples.length > this.requiredSteps) this.samples.shift();
  }

  evaluate(memberIds: readonly string[]): SettlementResult {
    const unsettled = new Set<string>();
    let maximumSpeedFtPerS = 0;
    let maximumAngularSpeedDegPerS = 0;
    if (this.samples.length < this.requiredSteps || memberIds.length === 0) {
      memberIds.forEach((id) => unsettled.add(id));
    }
    for (const sample of this.samples) {
      for (const id of memberIds) {
        const motion = sample.get(id);
        if (!motion) {
          unsettled.add(id);
          continue;
        }
        maximumSpeedFtPerS = Math.max(maximumSpeedFtPerS, motion.speedFtPerS);
        maximumAngularSpeedDegPerS = Math.max(maximumAngularSpeedDegPerS, motion.angularSpeedDegPerS);
        if (motion.speedFtPerS > rules.houseOutcome.maxSettledSpeedFtPerS
          || motion.angularSpeedDegPerS > rules.houseOutcome.maxSettledAngularSpeedDegPerS) {
          unsettled.add(id);
        }
      }
    }
    return {
      settled: unsettled.size === 0,
      maximumSpeedFtPerS,
      maximumAngularSpeedDegPerS,
      unsettledMemberIds: [...unsettled],
    };
  }
}

export type ScoreBreakdown = {
  memberPoints: number;
  finishPoints: number;
  costPenaltyPoints: number;
  netPoints: number;
  magnitude: number;
  unroundedScore: number;
  score: number;
};

function assertCount(name: string, count: number) {
  if (!Number.isInteger(count) || count < 0) throw new RangeError(`${name} must be a non-negative whole-number count.`);
}

export function calculateScore(intactMemberCount: number, eligibleFinishCount: number, originalCostUsd: number, magnitude: number): ScoreBreakdown {
  assertCount('Intact member count', intactMemberCount);
  assertCount('Eligible finish count', eligibleFinishCount);
  if (!Number.isFinite(originalCostUsd) || originalCostUsd < 0) throw new RangeError('Original cost must be finite and non-negative.');
  if (!Number.isFinite(magnitude) || magnitude <= 0) throw new RangeError('Magnitude must be finite and positive.');
  const memberPoints = intactMemberCount * rules.scoring.pointsPerIntactMember;
  const finishPoints = eligibleFinishCount * rules.scoring.pointsPerEligibleFinish;
  const costPenaltyPoints = originalCostUsd / rules.scoring.costUsdPerPenaltyPoint;
  const netPoints = memberPoints + finishPoints - costPenaltyPoints;
  const unroundedScore = netPoints * magnitude;
  const score = Math.sign(unroundedScore) * Math.floor(Math.abs(unroundedScore) + 0.5);
  return { memberPoints, finishPoints, costPenaltyPoints, netPoints, magnitude, unroundedScore, score };
}

export type HouseEvaluation = {
  passed: boolean;
  failureReasons: string[];
  intactMemberIds: string[];
  failedMemberIds: string[];
  eligibleFinishIds: string[];
  score: ScoreBreakdown;
  settlement: SettlementResult | null;
};

export type SettlementEvaluator = (memberIds: readonly string[]) => SettlementResult;

function lowestYAtX(polygon: Point[], x: number) {
  const intersections: number[] = [];
  for (let index = 0; index < polygon.length; index += 1) {
    const [startX, startY] = polygon[index];
    const [endX, endY] = polygon[(index + 1) % polygon.length];
    if (x < Math.min(startX, endX) || x > Math.max(startX, endX)) continue;
    if (startX === endX) {
      intersections.push(startY, endY);
    } else {
      const proportion = (x - startX) / (endX - startX);
      intersections.push(startY + proportion * (endY - startY));
    }
  }
  return intersections.length ? Math.min(...intersections) : undefined;
}

function coveredByAnchoredShelter(house: House, physics: StructuralPhysics, anchoredIds: Set<string>,
  intactMemberIds: Set<string>) {
  const pose = physics.figurePose();
  if (!pose) return false;
  const centerXIn = pose.head.centerIn[0];
  const figureTopIn = pose.head.centerIn[1] + pose.head.radiusIn;
  const sampleXIn = [centerXIn - pose.head.radiusIn, centerXIn, centerXIn + pose.head.radiusIn];
  return Object.entries(house.members).some(([id, member]) => {
    const category = parts[member.part].category;
    if ((category !== 'ceiling' && category !== 'roof') || !anchoredIds.has(id) || !intactMemberIds.has(id)) return false;
    const polygon = memberVerticesIn(member).map((point) => physics.worldPointIn(id, point));
    return sampleXIn.every((x) => {
      const lowestYIn = lowestYAtX(polygon, x);
      return lowestYIn !== undefined && lowestYIn > figureTopIn;
    });
  });
}

export function evaluateHouseOutcome(house: House, physics: StructuralPhysics, magnitude: number,
  evaluateSettlement?: SettlementEvaluator, additionalFailureReasons: string[] = []): HouseEvaluation {
  const memberIds = Object.keys(house.members);
  const anchoredIds = physics.anchoredBodyIds();
  const failedSeats = physics.failedMemberIds();
  const intactMemberIds = memberIds.filter((id) => anchoredIds.has(id) && !failedSeats.has(id));
  const intactSet = new Set(intactMemberIds);
  const failedMemberIds = memberIds.filter((id) => !intactSet.has(id));
  const eligibleFinishIds = Object.entries(house.finishes)
    .filter(([, finish]) => intactSet.has(finish.host))
    .map(([id]) => id);
  const failureReasons = [...additionalFailureReasons];
  const intactRatio = memberIds.length ? intactMemberIds.length / memberIds.length : 0;
  if (intactRatio < rules.houseOutcome.minIntactAnchoredRatio) {
    failureReasons.push(`Only ${intactMemberIds.length} of ${memberIds.length} structural members remained intact and anchored; `
      + `at least ${rules.houseOutcome.minIntactAnchoredRatio * 100}% are required.`);
  }

  const floorId = house.figure?.floor;
  if (!floorId || !intactSet.has(floorId) || !physics.figureSupportedBy(floorId)) {
    failureReasons.push('The figure is not supported by its intact, anchored floor.');
  }
  if (!coveredByAnchoredShelter(house, physics, anchoredIds, intactSet)) {
    failureReasons.push('No intact, anchored ceiling or roof geometrically shelters the figure.');
  }

  const settlement = evaluateSettlement?.(intactMemberIds) ?? null;
  if (evaluateSettlement && settlement && !settlement.settled) {
    failureReasons.push(`The primary structure exceeded the final ${rules.houseOutcome.finalSettledWindowS} s settling limits `
      + `(${settlement.maximumSpeedFtPerS.toFixed(2)} ft/s maximum speed; `
      + `${settlement.maximumAngularSpeedDegPerS.toFixed(2)} deg/s maximum angular speed).`);
  } else if (!evaluateSettlement && additionalFailureReasons.length === 0) {
    failureReasons.push('The final earthquake settling window was not available.');
  }

  return {
    passed: failureReasons.length === 0,
    failureReasons,
    intactMemberIds,
    failedMemberIds,
    eligibleFinishIds,
    score: calculateScore(intactMemberIds.length, eligibleFinishIds.length, houseCost(house), magnitude),
    settlement,
  };
}
