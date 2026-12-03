import { describe, expect, it } from 'vitest';
import rules from '../../game-data/rules.json';
import references from '../../game-data/reference-designs.json';
import type { House } from '../../src/house';
import { EarthquakeSimulation, EarthquakeWaveform } from '../../src/earthquake';
import { createHousePhysics, settlePhysicsUnderGravity, StructuralPhysics } from '../../src/physics';

function fixture(name: keyof typeof references.designs) {
  return structuredClone(references.designs[name]) as unknown as House;
}

function runDesign(name: keyof typeof references.designs, magnitude: number) {
  const physics = createHousePhysics(fixture(name));
  const gravity = settlePhysicsUnderGravity(physics);
  expect(gravity.failureReasons).toEqual([]);
  const simulation = new EarthquakeSimulation(physics, magnitude);
  while (!simulation.complete) simulation.step();
  return {
    result: simulation.result(),
    finalStates: physics.bodyIds().map((id) => [id, physics.bodyState(id)]),
  };
}

describe('earthquake simulation', () => {
  it('scales the deterministic waveform to each configured peak acceleration', () => {
    const dt = 1 / rules.physics.stepsPerSecond;
    for (const [magnitude, target] of Object.entries(rules.earthquake.peakGroundAccelerationFtPerS2ByMagnitude)) {
      const waveform = new EarthquakeWaveform(Number(magnitude));
      const repeated = new EarthquakeWaveform(Number(magnitude));
      let peak = 0;
      for (let step = 0; step <= waveform.shakingS * rules.physics.stepsPerSecond; step += 1) {
        const timeS = step * dt;
        const sample = waveform.sample(timeS);
        expect(sample).toEqual(repeated.sample(timeS));
        peak = Math.max(peak, Math.abs(sample.accelerationFtPerS2));
      }
      expect(Math.abs(peak - target) / target).toBeLessThan(0.01);
      expect(waveform.sample(waveform.shakingS).displacementFt).toBe(0);
    }
    expect(() => new EarthquakeWaveform(10)).toThrow('Unsupported earthquake magnitude');
  });

  it('measures the configured peak from the driven ground velocity at every magnitude', () => {
    for (const [magnitude, target] of Object.entries(rules.earthquake.peakGroundAccelerationFtPerS2ByMagnitude)) {
      const simulation = new EarthquakeSimulation(new StructuralPhysics(false), Number(magnitude));
      while (!simulation.complete) simulation.step();
      const result = simulation.result();
      expect(result.durationS).toBe(rules.earthquake.shakingS + rules.earthquake.postShakeSettlingS);
      expect(Math.abs(result.measuredPeakGroundAccelerationFtPerS2 - target) / target).toBeLessThan(0.01);
      expect(result.maximumGroundDisplacementIn).toBeGreaterThan(0);
      expect(simulation.currentGroundDisplacementIn).toBe(0);
    }
  });

  it('breaks weak connections while the standard reference remains connected and replayable', () => {
    const stable = runDesign('stable-anchored', 9);
    const weak = runDesign('weak-connections', 9);
    const repeatedWeak = runDesign('weak-connections', 9);
    expect(stable.result.brokenConnections).toHaveLength(0);
    expect(weak.result.brokenConnections.length).toBeGreaterThan(0);
    expect(weak.result.brokenConnections.map(({ id }) => id)).toEqual(repeatedWeak.result.brokenConnections.map(({ id }) => id));
    expect(weak.result.failedMemberIds).toEqual(repeatedWeak.result.failedMemberIds);
    expect(new Set(weak.result.failedMemberIds).size).toBe(weak.result.failedMemberIds.length);
    expect(weak.finalStates).toEqual(repeatedWeak.finalStates);
  });
});
