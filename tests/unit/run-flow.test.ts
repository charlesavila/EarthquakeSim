import { describe, expect, it, vi } from 'vitest';
import { createRunFlow } from '../../src/run-flow';
import type { Phase } from '../../src/run-flow';

describe('test run flow', () => {
  it('keeps editing available while there is no runner', async () => {
    const showPhase = vi.fn();
    const flow = createRunFlow(showPhase);
    await flow.start(null);
    flow.edit();
    expect(showPhase).not.toHaveBeenCalled();
  });

  it('prepares, simulates, shows results and returns to editing without overlapping runs', async () => {
    const phases: Phase[] = [];
    const flow = createRunFlow((phase) => phases.push(phase));
    const runner = { prepare: vi.fn(async () => {}), simulate: vi.fn(async () => {}) };
    const first = flow.start(runner);
    expect(phases).toEqual(['preparing']);
    flow.edit();
    await flow.start(runner);
    await first;
    expect(phases).toEqual(['preparing', 'simulating', 'results']);
    expect(runner.prepare).toHaveBeenCalledOnce();
    expect(runner.simulate).toHaveBeenCalledOnce();
    flow.edit();
    expect(phases.at(-1)).toBe('editing');
  });

  it('returns to editing when a run fails', async () => {
    const showPhase = vi.fn();
    const flow = createRunFlow(showPhase);
    const prepare = vi.fn().mockRejectedValue(new Error('Preparation failed'));
    const simulate = vi.fn();
    await expect(flow.start({ prepare, simulate })).rejects.toThrow('Preparation failed');
    expect(showPhase.mock.calls).toEqual([['preparing'], ['editing']]);
    expect(simulate).not.toHaveBeenCalled();
  });

  it('retries from results with a fresh runner and a complete phase sequence', async () => {
    const phases: Phase[] = [];
    const flow = createRunFlow((phase) => phases.push(phase));
    const first = { prepare: vi.fn(async () => {}), simulate: vi.fn(async () => {}) };
    const retry = { prepare: vi.fn(async () => {}), simulate: vi.fn(async () => {}) };
    await flow.start(first);
    await flow.retry(retry);
    expect(phases).toEqual([
      'preparing', 'simulating', 'results',
      'preparing', 'simulating', 'results',
    ]);
    expect(first.prepare).toHaveBeenCalledOnce();
    expect(retry.prepare).toHaveBeenCalledOnce();
    expect(retry.simulate).toHaveBeenCalledOnce();
  });
});
