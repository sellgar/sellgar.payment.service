import { ConfigService } from '@nestjs/config';

import { RefundRepository } from '../refund/repository/refund.repository';
import { TestRefundWorkerService } from './test-refund-worker.service';

describe('Automatic test refund worker', () => {
  afterEach(() => jest.useRealTimers());

  it('runs only for explicit test provider and stops on shutdown', async () => {
    jest.useFakeTimers();
    const completeDueTestRefunds = jest.fn().mockResolvedValue(undefined);
    const refunds = { completeDueTestRefunds } as unknown as RefundRepository;
    const disabled = new TestRefundWorkerService(refunds, new ConfigService());
    disabled.onModuleInit();
    await jest.advanceTimersByTimeAsync(1000);
    expect(completeDueTestRefunds).not.toHaveBeenCalled();
    await disabled.onModuleDestroy();

    const enabled = new TestRefundWorkerService(refunds, new ConfigService({ PAYMENT_PROVIDER: 'test' }));
    enabled.onModuleInit();
    await jest.advanceTimersByTimeAsync(1000);
    expect(completeDueTestRefunds).toHaveBeenCalledTimes(2);
    await enabled.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(2000);
    expect(completeDueTestRefunds).toHaveBeenCalledTimes(2);
  });
});
