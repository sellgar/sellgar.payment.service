import { ConfigService } from '@nestjs/config';

import { PaymentRepository } from '../payment/repository/payment.repository';
import { TestPaymentWorkerService } from './test-payment-worker.service';

describe('Automatic test payment worker', () => {
  afterEach(() => jest.useRealTimers());

  it('runs only for the explicitly selected test provider', async () => {
    jest.useFakeTimers();
    const completeDueTestPayments = jest.fn().mockResolvedValue(undefined);
    const payments = { completeDueTestPayments } as unknown as PaymentRepository;
    const disabled = new TestPaymentWorkerService(payments, new ConfigService());
    disabled.onModuleInit();
    await jest.advanceTimersByTimeAsync(1000);
    expect(completeDueTestPayments).not.toHaveBeenCalled();
    await disabled.onModuleDestroy();

    const enabled = new TestPaymentWorkerService(payments, new ConfigService({ PAYMENT_PROVIDER: 'test' }));
    enabled.onModuleInit();
    await jest.advanceTimersByTimeAsync(1000);
    expect(completeDueTestPayments).toHaveBeenCalledTimes(2);
    await enabled.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(2000);
    expect(completeDueTestPayments).toHaveBeenCalledTimes(2);
  });
});
