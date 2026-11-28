import { randomUUID } from 'node:crypto';

import { ValidationPipe } from '@nestjs/common';

import { StartPaymentDto } from './start-payment.dto';

describe('Payment monetary boundary', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const input = () => ({
    commandId: randomUUID(),
    paymentUuid: randomUUID(),
    orderUuid: randomUUID(),
    amount: '251.00',
    currencyCode: 'RUB',
    email: 'buyer@example.org',
  });
  const check = (value: object) => pipe.transform(value, { type: 'body', metatype: StartPaymentDto });

  it('accepts exact decimal strings without converting to float', async () => {
    const value = { ...input(), amount: '21474836469978525163.53' };
    expect((await check(value)).amount).toBe(value.amount);
  });

  it.each([251, 1.01, '-1.00', '1.001', '1e3', '01.00', '1.0'])(
    'rejects noncanonical amount %s',
    async (amount) => {
      await expect(check({ ...input(), amount })).rejects.toThrow();
    },
  );

  it('rejects a missing email and client-controlled provider selection', async () => {
    await expect(check({ ...input(), email: undefined })).rejects.toThrow();
    await expect(check({ ...input(), provider: 'another' })).rejects.toThrow();
  });
});
