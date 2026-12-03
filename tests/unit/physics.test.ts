import { describe, expect, it } from 'vitest';
import references from '../../game-data/reference-designs.json';
import type { House } from '../../src/house';
import { ConnectionFailureExposure, connectionUtilization, createHousePhysics, FigureSurvivalMonitor, physicsUnits,
  settleHouseUnderGravity, settlePhysicsUnderGravity, StructuralPhysics } from '../../src/physics';

function fixture(name: keyof typeof references.designs) {
  return structuredClone(references.designs[name]) as unknown as House;
}

describe('structural physics', () => {
  it('simulates separately jointed figure limbs and keeps ordinary floor support safe', () => {
    const simulation = createHousePhysics(fixture('stable-anchored'));
    const initialPose = simulation.figurePose();
    expect(initialPose?.segments).toHaveLength(11);
    settlePhysicsUnderGravity(simulation);
    expect(simulation.figureOutcome()).toEqual({ survived: true, deathReason: null });
    const settledPose = simulation.figurePose();
    for (let step = 0; step < 30; step += 1) simulation.step(10);
    const shakenPose = simulation.figurePose();
    expect(shakenPose?.segments).toHaveLength(11);
    expect(shakenPose?.segments).not.toEqual(settledPose?.segments);
    if (!settledPose || !shakenPose) throw new Error('Physics simulation did not return a figure pose.');
    const angularChange = Math.max(...shakenPose.segments.map((segment, index) => {
      const before = settledPose.segments[index];
      if (!before) return 0;
      const angle = Math.atan2(segment.endIn[1] - segment.startIn[1], segment.endIn[0] - segment.startIn[0]);
      const previousAngle = Math.atan2(before.endIn[1] - before.startIn[1], before.endIn[0] - before.startIn[0]);
      return Math.abs(Math.atan2(Math.sin(angle - previousAngle), Math.cos(angle - previousAngle)));
    }));
    expect(angularChange).toBeGreaterThan(0.01);
  });

  it('applies the configured fatal impact and sustained crush thresholds', () => {
    const impact = new FigureSurvivalMonitor();
    impact.recordImpact(19.99, 3);
    impact.recordImpact(20, 2.99);
    expect(impact.result()).toEqual({ survived: true, deathReason: null });
    impact.recordImpact(20, 3);
    expect(impact.result()).toEqual({ survived: false, deathReason: 'fatal head/torso impact' });

    const crush = new FigureSurvivalMonitor();
    for (let step = 0; step < 59; step += 1) crush.updateCrushing(true);
    expect(crush.result().survived).toBe(true);
    crush.updateCrushing(false);
    for (let step = 0; step < 60; step += 1) crush.updateCrushing(true);
    expect(crush.result()).toEqual({ survived: false, deathReason: 'sustained crushing contact' });
  });

  it('round-trips customary lengths, forces, moments, and weight-based mass at the conversion boundary', () => {
    expect(physicsUnits.metresToInches(physicsUnits.inchesToMetres(120))).toBeCloseTo(120, 10);
    expect(physicsUnits.newtonsToPoundsForce(physicsUnits.poundsForceToNewtons(100))).toBeCloseTo(100, 10);
    expect(physicsUnits.newtonMetresToPoundFeet(physicsUnits.poundFeetToNewtonMetres(1000))).toBeCloseTo(1000, 10);
    expect(physicsUnits.kilogramsToPoundsForce(physicsUnits.poundsForceToKilograms(150))).toBeCloseTo(150, 10);
  });

  it('balances a 100 lbf gravity load at a grounded support', () => {
    const simulation = new StructuralPhysics();
    simulation.addBody({
      id: 'load',
      originIn: [0, 6],
      verticesIn: [[-6, -6], [6, -6], [6, 6], [-6, 6]],
      weightLbf: 100,
      loadAxis: 'y',
    });
    simulation.connect({
      id: 'support',
      supportId: 'ground',
      seatId: 'load',
      anchorIn: [0, 0],
      presetId: 'ground-anchor',
      loadAxis: 'y',
    });
    for (let step = 0; step < 360; step += 1) simulation.step();
    expect(Math.abs(Math.abs(simulation.connectionReactions()[0].forceLbf[1]) - 100) / 100).toBeLessThan(0.05);
    expect(Math.abs(simulation.groundSupportReactionLbf() - 100) / 100).toBeLessThan(0.05);
  });

  it('keeps the foundation fixed to the ground when its reaction exceeds the breakable-joint capacity', () => {
    const simulation = new StructuralPhysics(false);
    simulation.addBody({
      id: 'foundation',
      originIn: [0, 6],
      verticesIn: [[-6, -6], [6, -6], [6, 6], [-6, 6]],
      weightLbf: 100,
      loadAxis: 'x',
      gravityScale: 0,
    });
    simulation.connect({
      id: 'ground-anchor',
      supportId: 'ground',
      seatId: 'foundation',
      anchorIn: [0, 0],
      presetId: 'ground-anchor',
      loadAxis: 'x',
    });

    for (let step = 0; step < 30; step += 1) {
      simulation.applyForceLbf('foundation', [100000, 0], [0, 6]);
      simulation.step();
    }

    expect(simulation.connectionReactions()[0].utilization).toBeGreaterThan(1);
    expect(simulation.brokenConnections()).toEqual([]);
    expect(simulation.anchoredBodyIds()).toContain('foundation');
  });

  it('moves the foundation in lockstep with the kinematic ground', () => {
    const simulation = new StructuralPhysics(false);
    simulation.addBody({
      id: 'foundation',
      originIn: [0, 0],
      verticesIn: [[-6, -6], [6, -6], [6, 6], [-6, 6]],
      weightLbf: 100,
      loadAxis: 'x',
      gravityScale: 0,
    });
    simulation.connect({
      id: 'ground-anchor',
      supportId: 'ground',
      seatId: 'foundation',
      anchorIn: [0, 0],
      presetId: 'ground-anchor',
      loadAxis: 'x',
    });

    for (const velocityFtPerS of [120, -50000, 80000, 0]) {
      simulation.step(velocityFtPerS);
      expect(simulation.bodyState('foundation').positionIn).toEqual(simulation.groundSurfacePositionIn);
    }

    expect(simulation.brokenConnections()).toEqual([]);
    expect(simulation.anchoredBodyIds()).toContain('foundation');
  });

  it('measures 100 lbf shear and 1,000 lbf·ft moment at a 10 ft cantilever support', () => {
    const simulation = new StructuralPhysics(false);
    simulation.addBody({
      id: 'beam',
      originIn: [0, 0],
      verticesIn: [[0, 0], [120, 0], [120, 4], [0, 4]],
      weightLbf: 1,
      loadAxis: 'x',
      gravityScale: 0,
    });
    simulation.connect({
      id: 'fixed-end',
      supportId: 'ground',
      seatId: 'beam',
      anchorIn: [0, 2],
      presetId: 'ground-anchor',
      loadAxis: 'x',
    });
    for (let step = 0; step < 600; step += 1) {
      simulation.applyForceLbf('beam', [0, -100], [120, 2]);
      simulation.step();
    }
    const reaction = simulation.connectionReactions()[0];
    expect(Math.abs(Math.abs(reaction.forceLbf[1]) - 100) / 100).toBeLessThan(0.05);
    expect(Math.abs(Math.abs(reaction.momentLbfFtSigned) - 1000) / 1000).toBeLessThan(0.05);
  });

  it('produces less cantilever rotation with the stiffer roof-tie preset', () => {
    function loadedAngle(presetId: string) {
      const simulation = new StructuralPhysics(false);
      simulation.addBody({
        id: 'beam',
        originIn: [0, 0],
        verticesIn: [[0, 0], [120, 0], [120, 4], [0, 4]],
        weightLbf: 1,
        loadAxis: 'x',
        gravityScale: 0,
      });
      simulation.connect({
        id: 'fixed-end',
        supportId: 'ground',
        seatId: 'beam',
        anchorIn: [0, 2],
        presetId,
        loadAxis: 'x',
      });
      for (let step = 0; step < 240; step += 1) {
        simulation.applyForceLbf('beam', [0, -100], [120, 2]);
        simulation.step();
      }
      return Math.abs(simulation.bodyState('beam').angleRad);
    }

    expect(loadedAngle('roof-tie')).toBeLessThan(loadedAngle('weak-roof-tie'));
  });

  it('measures connection demand against capacity without changing the preset', () => {
    const capacity = { axialLbf: 10000, shearLbf: 100, momentLbfFt: 10000 };
    expect(connectionUtilization({ axialLbf: 0, shearLbf: 90, momentLbfFt: 0 }, capacity)).toBeCloseTo(0.9);
    expect(connectionUtilization({ axialLbf: 0, shearLbf: 110, momentLbfFt: 0 }, capacity)).toBeCloseTo(1.1);
    expect(connectionUtilization({ axialLbf: 0, shearLbf: 100, momentLbfFt: 0 }, capacity)).toBe(1);
  });

  it('breaks at or above capacity only after continuous overload and resets exposure below capacity', () => {
    const exposure = new ConnectionFailureExposure();
    for (let step = 0; step < 6; step += 1) expect(exposure.update('equality', 1)).toBe(step === 5);
    for (let step = 0; step < 100; step += 1) expect(exposure.update('below', 0.9)).toBe(false);
    for (let step = 0; step < 3; step += 1) expect(exposure.update('reset', 1.1)).toBe(false);
    expect(exposure.update('reset', 0.99)).toBe(false);
    for (let step = 0; step < 5; step += 1) expect(exposure.update('reset', 1.1)).toBe(false);
    expect(exposure.update('reset', 1.1)).toBe(true);
    expect(() => exposure.update('invalid', Number.NaN)).toThrow('Non-finite physics value');
  });

  it('settles the stable reference under gravity and detects the unsupported reference', () => {
    const stable = settleHouseUnderGravity(fixture('stable-anchored'));
    expect(stable.failureReasons).toEqual([]);
    expect(stable.groundSupportReactionLbf).toBeCloseTo(16955.48, 0);
    expect(stable.maximumJointDriftIn).toBeLessThan(12);
    expect(stable.finalMaximumSpeedFtPerS).toBeLessThan(0.1);
    expect(stable.finalMaximumAngularSpeedDegPerS).toBeLessThan(5);
    const decorated = settleHouseUnderGravity(fixture('decorated'));
    expect(decorated.groundSupportReactionLbf).toBeCloseTo(17361.73, 0);

    const unsupported = settleHouseUnderGravity(fixture('unsupported'));
    expect(unsupported.unanchoredMemberIds.length).toBeGreaterThan(0);
    expect(unsupported.maximumUnanchoredDropIn).toBeGreaterThan(1);
    expect(unsupported.failureReasons.join(' ')).toContain('No ground load path');
  });
});
