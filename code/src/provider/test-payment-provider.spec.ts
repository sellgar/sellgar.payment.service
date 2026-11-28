import { randomUUID } from 'node:crypto';

import { TestPaymentProvider } from './test-payment-provider';

describe('Test payment integration', () => {
  it('creates a stable test reference and does not invent a successful bank result', async () => {
    const provider = new TestPaymentProvider();
    const uuid = randomUUID();
    const a = await provider.start(uuid),
      b = await provider.start(uuid);
    expect(a).toEqual(b);
    expect(a.reference).toBe(`test:${uuid}`);
    expect(a).not.toHaveProperty('status');
  });
});
