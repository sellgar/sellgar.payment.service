import { PaymentStatus } from '../enum/payment-status.enum';
import { PaymentStateMachine } from './payment-state-machine';

describe('Payment operation FSM', () => {
  const machine = new PaymentStateMachine();

  it.each([PaymentStatus.SUCCEEDED, PaymentStatus.FAILED] as const)(
    'accepts %s once and preserves duplicate outcome',
    (outcome) => {
      expect(machine.complete(PaymentStatus.PROCESSING, outcome)).toBe(outcome);
      expect(machine.complete(outcome, outcome)).toBe(outcome);
    },
  );

  it('does not reverse terminal outcomes', () => {
    expect(() => machine.complete(PaymentStatus.SUCCEEDED, PaymentStatus.FAILED)).toThrow();
    expect(() => machine.complete(PaymentStatus.FAILED, PaymentStatus.SUCCEEDED)).toThrow();
  });
});
