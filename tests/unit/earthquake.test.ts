import { describe, expect, it } from 'vitest';
import rules from '../../game-data/rules.json';
import references from '../../game-data/reference-designs.json';
import type { House } from '../../src/house';
import { earthquakeMagnitudes, EarthquakeSimulation, EarthquakeWaveform } from '../../src/earthquake';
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
    anchoredMemberIds: [...physics.anchoredBodyIds()],
    finalStates: physics.bodyIds().map((id) => [id, physics.bodyState(id)]),
  };
}

describe('earthquake simulation', () => {
  it('scales the deterministic waveform tenfold per magnitude step', () => {
    const dt = 1 / rules.physics.stepsPerSecond;
    const peaks: number[] = [];
    for (const magnitude of earthquakeMagnitudes) {
      const target = rules.earthquake.referencePeakGroundAccelerationFtPerS2
        * rules.earthquake.amplitudeMultiplierPerMagnitude ** (magnitude - rules.earthquake.referenceMagnitude);
      const waveform = new EarthquakeWaveform(magnitude);
      const repeated = new EarthquakeWaveform(magnitude);
      let peak = 0;
      for (let step = 0; step <= waveform.shakingS * rules.physics.stepsPerSecond; step += 1) {
        const timeS = step * dt;
        const sample = waveform.sample(timeS);
        expect(sample).toEqual(repeated.sample(timeS));
        peak = Math.max(peak, Math.abs(sample.accelerationFtPerS2));
      }
      expect(Math.abs(peak - target) / target).toBeLessThan(0.01);
      expect(waveform.sample(waveform.shakingS).displacementFt).toBe(0);
      peaks.push(waveform.targetPeakGroundAccelerationFtPerS2);
    }
    expect(peaks.slice(1).map((peak, index) => peak / peaks[index])).toEqual(
      Array(earthquakeMagnitudes.length - 1).fill(rules.earthquake.amplitudeMultiplierPerMagnitude),
    );
    expect(() => new EarthquakeWaveform(10)).toThrow('Unsupported earthquake magnitude');
  });

  it('measures the configured peak from the driven ground velocity at every magnitude', () => {
    for (const magnitude of earthquakeMagnitudes) {
      const target = rules.earthquake.referencePeakGroundAccelerationFtPerS2
        * rules.earthquake.amplitudeMultiplierPerMagnitude ** (magnitude - rules.earthquake.referenceMagnitude);
      const simulation = new EarthquakeSimulation(new StructuralPhysics(false), magnitude);
      while (!simulation.complete) simulation.step();
      const result = simulation.result();
      expect(result.durationS).toBe(rules.earthquake.shakingS + rules.earthquake.postShakeSettlingS);
      expect(Math.abs(result.measuredPeakGroundAccelerationFtPerS2 - target) / target).toBeLessThan(0.01);
      expect(result.maximumGroundDisplacementIn).toBeGreaterThan(0);
      expect(simulation.currentGroundDisplacementIn).toBe(0);
    }
  });

  it('keeps the foundation anchored at magnitude 9 and replays weak-design failures deterministically', () => {
    const stableAtFour = runDesign('stable-anchored', 4);
    const stable = runDesign('stable-anchored', 9);
    const weak = runDesign('weak-connections', 9);
    const repeatedWeak = runDesign('weak-connections', 9);
    expect(stableAtFour.result.brokenConnections).toHaveLength(0);
    expect(stableAtFour.anchoredMemberIds).toHaveLength(6);
    expect(stable.anchoredMemberIds).toContain('foundation');
    expect(stable.anchoredMemberIds.length).toBeLessThan(6);
    expect(stable.result.brokenConnections.every(({ supportId }) => supportId !== 'ground')).toBe(true);
    expect(weak.result.brokenConnections.length).toBeGreaterThan(0);
    expect(weak.result.brokenConnections.map(({ id }) => id)).toEqual(repeatedWeak.result.brokenConnections.map(({ id }) => id));
    expect(weak.result.failedMemberIds).toEqual(repeatedWeak.result.failedMemberIds);
    expect(new Set(weak.result.failedMemberIds).size).toBe(weak.result.failedMemberIds.length);
    expect(weak.finalStates).toEqual(repeatedWeak.finalStates);
  });
});
