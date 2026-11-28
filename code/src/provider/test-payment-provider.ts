import { Injectable } from '@nestjs/common';

import { PaymentProvider } from './payment-provider';

@Injectable()
export class TestPaymentProvider extends PaymentProvider {
  readonly name = 'test' as const;

  async start(paymentUuid: string): Promise<{ reference: string }> {
    return { reference: `test:${paymentUuid}` };
  }
}
