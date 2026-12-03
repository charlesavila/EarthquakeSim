import { describe, expect, it } from 'vitest';
import rules from '../../game-data/rules.json';
import references from '../../game-data/reference-designs.json';
import type { House } from '../../src/house';
import { EarthquakeSimulation } from '../../src/earthquake';
import { createHousePhysics, settlePhysicsUnderGravity } from '../../src/physics';
import { calculateScore, evaluateHouseOutcome, FinalSettlementWindow } from '../../src/results';

function fixture(name: keyof typeof references.designs) {
  return structuredClone(references.designs[name]) as unknown as House;
}

describe('Stage F results', () => {
  it('matches the documented score examples and rounds negative halves away from zero', () => {
    expect(calculateScore(10, 4, 2000, 6).score).toBe(600);
    expect(calculateScore(10, 4, 3000, 6).score).toBe(540);
    expect(calculateScore(8, 4, 2000, 6).score).toBe(480);
    expect(calculateScore(0, 0, 137.5, 4).score).toBe(-6);
    expect(() => calculateScore(-1, 0, 0, 4)).toThrow('non-negative whole-number count');
  });

  it('checks every member sample in the final settling window and passes equality', () => {
    const window = new FinalSettlementWindow();
    const requiredSteps = rules.houseOutcome.finalSettledWindowS * rules.physics.stepsPerSecond;
    for (let step = 0; step < requiredSteps; step += 1) {
      window.record(new Map([['floor', {
        speedFtPerS: rules.houseOutcome.maxSettledSpeedFtPerS,
        angularSpeedDegPerS: rules.houseOutcome.maxSettledAngularSpeedDegPerS,
      }]]));
    }
    expect(window.evaluate(['floor']).settled).toBe(true);
    window.record(new Map([['floor', { speedFtPerS: 0.11, angularSpeedDegPerS: 0 }]]));
    expect(window.evaluate(['floor'])).toMatchObject({ settled: false, unsettledMemberIds: ['floor'] });
  });

  it('passes the stable sheltered reference and awards finishes only on intact hosts', () => {
    const house = fixture('stable-anchored');
    const physics = createHousePhysics(house);
    const gravity = settlePhysicsUnderGravity(physics);
    expect(gravity.failureReasons).toEqual([]);
    expect(physics.figureSupportedBy('floor')).toBe(true);
    const simulation = new EarthquakeSimulation(physics, 4);
    while (!simulation.complete) simulation.step();
    const result = evaluateHouseOutcome(house, physics, 4, (memberIds) => simulation.finalSettlementFor(memberIds));
    expect(result.failureReasons).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.intactMemberIds).toHaveLength(6);

    const decorated = fixture('decorated');
    const decoratedPhysics = createHousePhysics(decorated);
    settlePhysicsUnderGravity(decoratedPhysics);
    const decoratedSimulation = new EarthquakeSimulation(decoratedPhysics, 4);
    while (!decoratedSimulation.complete) decoratedSimulation.step();
    const decoratedResult = evaluateHouseOutcome(decorated, decoratedPhysics, 4,
      (memberIds) => decoratedSimulation.finalSettlementFor(memberIds));
    expect(decoratedResult.eligibleFinishIds).toHaveLength(3);
  });
});
