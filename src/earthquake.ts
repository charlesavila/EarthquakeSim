import rules from '../game-data/rules.json';
import { FinalSettlementWindow } from './results';
import type { MemberMotion, SettlementResult } from './results';
import { StructuralPhysics } from './physics';
import type { BrokenConnection, FigureOutcome } from './physics';

const dt = 1 / rules.physics.stepsPerSecond;
const earthquake = rules.earthquake;

export const earthquakeMagnitudes = Array.from(
  { length: earthquake.maximumMagnitude - earthquake.minimumMagnitude + 1 },
  (_, index) => earthquake.minimumMagnitude + index,
);

export type EarthquakeSample = {
  displacementFt: number;
  velocityFtPerS: number;
  accelerationFtPerS2: number;
};

function deterministicPhases() {
  let state = earthquake.seed >>> 0;
  return earthquake.waveform.components.map(() => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000 * Math.PI * 2;
  });
}

export class EarthquakeWaveform {
  readonly targetPeakGroundAccelerationFtPerS2: number;
  readonly shakingS = earthquake.shakingS;
  private readonly phases = deterministicPhases();
  private readonly scale: number;

  constructor(readonly magnitude: number) {
    if (!Number.isInteger(magnitude) || magnitude < earthquake.minimumMagnitude || magnitude > earthquake.maximumMagnitude) {
      throw new RangeError(`Unsupported earthquake magnitude: ${magnitude} (${rules.units.magnitude}).`);
    }
    const target = earthquake.referencePeakGroundAccelerationFtPerS2
      * earthquake.amplitudeMultiplierPerMagnitude ** (magnitude - earthquake.referenceMagnitude);
    this.targetPeakGroundAccelerationFtPerS2 = target;

    let previousVelocity = 0;
    let peakAcceleration = 0;
    const steps = Math.round(this.shakingS * rules.physics.stepsPerSecond);
    for (let step = 0; step <= steps; step += 1) {
      const start = step * dt;
      const velocity = (this.rawDisplacement(start + dt) - this.rawDisplacement(start)) / dt;
      peakAcceleration = Math.max(peakAcceleration, Math.abs((velocity - previousVelocity) / dt));
      previousVelocity = velocity;
    }
    if (!Number.isFinite(peakAcceleration) || peakAcceleration <= 0) {
      throw new Error('Earthquake waveform has no finite acceleration peak.');
    }
    this.scale = target / peakAcceleration;
  }

  sample(timeS: number): EarthquakeSample {
    if (!Number.isFinite(timeS)) throw new RangeError('Earthquake time must be finite.');
    if (timeS < 0 || timeS >= this.shakingS) {
      return { displacementFt: 0, velocityFtPerS: 0, accelerationFtPerS2: 0 };
    }
    const angle = Math.PI * timeS / this.shakingS;
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const power = earthquake.waveform.envelopeSinePower;
    const angularRate = Math.PI / this.shakingS;
    const envelope = sine ** power;
    const envelopeVelocity = power * sine ** (power - 1) * cosine * angularRate;
    const envelopeAcceleration = (power * (power - 1) * sine ** (power - 2) * cosine ** 2
      - power * sine ** power) * angularRate ** 2;
    let carrier = 0;
    let carrierVelocity = 0;
    let carrierAcceleration = 0;
    earthquake.waveform.components.forEach(({ frequencyHz, relativeDisplacementAmplitude }, index) => {
      const frequency = 2 * Math.PI * frequencyHz;
      const phase = frequency * timeS + this.phases[index];
      carrier += relativeDisplacementAmplitude * Math.sin(phase);
      carrierVelocity += relativeDisplacementAmplitude * frequency * Math.cos(phase);
      carrierAcceleration -= relativeDisplacementAmplitude * frequency ** 2 * Math.sin(phase);
    });
    return {
      displacementFt: envelope * carrier * this.scale,
      velocityFtPerS: (envelopeVelocity * carrier + envelope * carrierVelocity) * this.scale,
      accelerationFtPerS2: (envelopeAcceleration * carrier + 2 * envelopeVelocity * carrierVelocity
        + envelope * carrierAcceleration) * this.scale,
    };
  }

  private rawDisplacement(timeS: number) {
    if (timeS < 0 || timeS >= this.shakingS) return 0;
    const envelope = Math.sin(Math.PI * timeS / this.shakingS) ** earthquake.waveform.envelopeSinePower;
    const carrier = earthquake.waveform.components.reduce((sum, component, index) =>
      sum + component.relativeDisplacementAmplitude
        * Math.sin(2 * Math.PI * component.frequencyHz * timeS + this.phases[index]), 0);
    return envelope * carrier;
  }
}

export type EarthquakeResult = {
  magnitude: number;
  durationS: number;
  shakingS: number;
  targetPeakGroundAccelerationFtPerS2: number;
  measuredPeakGroundAccelerationFtPerS2: number;
  maximumGroundDisplacementIn: number;
  maximumJointDriftIn: number;
  maximumConnectionUtilization: number;
  brokenConnections: BrokenConnection[];
  failedMemberIds: string[];
  figureOutcome: FigureOutcome | null;
};

export class EarthquakeSimulation {
  readonly waveform: EarthquakeWaveform;
  readonly totalSteps: number;
  private stepCount = 0;
  private previousVelocityFtPerS = 0;
  private peakGroundAccelerationFtPerS2 = 0;
  private maximumGroundDisplacementIn = 0;
  private maximumConnectionUtilization = 0;
  private readonly settlementWindow = new FinalSettlementWindow();

  constructor(readonly physics: StructuralPhysics, magnitude: number) {
    this.waveform = new EarthquakeWaveform(magnitude);
    this.totalSteps = Math.round((earthquake.shakingS + earthquake.postShakeSettlingS) * rules.physics.stepsPerSecond);
  }

  get currentTimeS() {
    return this.stepCount * dt;
  }

  get complete() {
    return this.stepCount >= this.totalSteps;
  }

  get currentGroundDisplacementIn() {
    return this.waveform.sample(this.currentTimeS).displacementFt * 12;
  }

  get measuredPeakGroundAccelerationFtPerS2() {
    return this.peakGroundAccelerationFtPerS2;
  }

  get failedMemberCount() {
    return this.physics.failedMemberIds().size;
  }

  finalSettlementFor(memberIds: readonly string[]): SettlementResult {
    if (!this.complete) throw new Error('Final settlement results are available after the simulation finishes.');
    return this.settlementWindow.evaluate(memberIds);
  }

  step() {
    if (this.complete) throw new RangeError('Earthquake simulation is already complete.');
    const startTime = this.currentTimeS;
    const velocityFtPerS = (this.waveform.sample(startTime + dt).displacementFt
      - this.waveform.sample(startTime).displacementFt) / dt;
    const accelerationFtPerS2 = (velocityFtPerS - this.previousVelocityFtPerS) / dt;
    const reactions = this.physics.step(velocityFtPerS);
    const motionByMember = new Map<string, MemberMotion>();
    for (const id of this.physics.bodyIds()) {
      const state = this.physics.bodyState(id);
      motionByMember.set(id, {
        speedFtPerS: state.speedFtPerS,
        angularSpeedDegPerS: state.angularSpeedDegPerS,
      });
    }
    this.settlementWindow.record(motionByMember);
    this.previousVelocityFtPerS = velocityFtPerS;
    this.peakGroundAccelerationFtPerS2 = Math.max(
      this.peakGroundAccelerationFtPerS2, Math.abs(accelerationFtPerS2),
    );
    this.maximumGroundDisplacementIn = Math.max(
      this.maximumGroundDisplacementIn, Math.abs(this.currentGroundDisplacementIn),
    );
    for (const reaction of reactions) {
      this.maximumConnectionUtilization = Math.max(this.maximumConnectionUtilization, reaction.utilization);
    }
    this.stepCount += 1;
    return this.currentTimeS;
  }

  result(): EarthquakeResult {
    if (!this.complete) throw new Error('Earthquake results are available after the simulation finishes.');
    return {
      magnitude: this.waveform.magnitude,
      durationS: this.currentTimeS,
      shakingS: earthquake.shakingS,
      targetPeakGroundAccelerationFtPerS2: this.waveform.targetPeakGroundAccelerationFtPerS2,
      measuredPeakGroundAccelerationFtPerS2: this.peakGroundAccelerationFtPerS2,
      maximumGroundDisplacementIn: this.maximumGroundDisplacementIn,
      maximumJointDriftIn: this.physics.maximumJointDriftIn,
      maximumConnectionUtilization: this.maximumConnectionUtilization,
      brokenConnections: this.physics.brokenConnections(),
      failedMemberIds: [...this.physics.failedMemberIds()],
      figureOutcome: this.physics.figureOutcome(),
    };
  }
}
