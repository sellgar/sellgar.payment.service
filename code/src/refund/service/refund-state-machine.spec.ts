import { RefundStatus } from '../enum/refund-status.enum';
import { RefundStateMachine } from './refund-state-machine';

describe('Refund state machine', () => {
  const machine = new RefundStateMachine();

  it.each([RefundStatus.SUCCEEDED, RefundStatus.FAILED] as const)(
    'accepts processing and duplicate %s',
    (outcome) => {
      expect(machine.complete(RefundStatus.PROCESSING, outcome)).toBe(outcome);
      expect(machine.complete(outcome, outcome)).toBe(outcome);
    },
  );

  it('rejects a conflicting final result', () => {
    expect(() => machine.complete(RefundStatus.SUCCEEDED, RefundStatus.FAILED)).toThrow('terminal');
    expect(() => machine.complete(RefundStatus.FAILED, RefundStatus.SUCCEEDED)).toThrow('terminal');
  });
});
