export type Phase = 'editing' | 'preparing' | 'simulating' | 'results';

export interface TestRunner {
  prepare(): Promise<void>;
  simulate(): Promise<void>;
}

export function createRunFlow(showPhase: (phase: Phase) => void) {
  let phase: Phase = 'editing';

  function changePhase(next: Phase) {
    phase = next;
    showPhase(phase);
  }

  return {
    async start(runner: TestRunner | null) {
      if (phase !== 'editing' || runner === null) return;

      changePhase('preparing');
      try {
        await runner.prepare();
        changePhase('simulating');
        await runner.simulate();
        changePhase('results');
      } catch (error) {
        changePhase('editing');
        throw error;
      }
    },
    edit() {
      if (phase === 'results') changePhase('editing');
    },
  };
}
