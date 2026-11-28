import { randomUUID } from 'node:crypto';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { StartRefundDto } from './start-refund.dto';

describe('Refund input', () => {
  const valid = {
    commandId: randomUUID(),
    refundUuid: randomUUID(),
    paymentUuid: randomUUID(),
    orderUuid: randomUUID(),
    amount: '0.01',
    currencyCode: 'RUB',
  };
  const errors = (value: object) =>
    validate(plainToInstance(StartRefundDto, value), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

  it('accepts a positive decimal string and identifiers', async () => {
    expect(await errors(valid)).toHaveLength(0);
  });

  it.each(['0.00', '-1.00', '1', '01.00', '1.001', '1e3', 1, null])(
    'rejects invalid amount %s',
    async (amount) => {
      expect((await errors({ ...valid, amount })).length).toBeGreaterThan(0);
    },
  );

  it('rejects missing scope and caller-supplied provider state', async () => {
    expect((await errors({ ...valid, paymentUuid: undefined })).length).toBeGreaterThan(0);
    expect((await errors({ ...valid, status: 'succeeded' })).length).toBeGreaterThan(0);
  });
});
