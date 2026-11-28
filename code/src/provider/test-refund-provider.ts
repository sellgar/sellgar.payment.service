import { Injectable } from '@nestjs/common';

import { RefundProvider } from './refund-provider';

@Injectable()
export class TestRefundProvider extends RefundProvider {
  readonly name = 'test' as const;

  async start(
    refundUuid: string,
    _paymentReference: string,
    _amount: string,
    _currencyCode: string,
  ): Promise<{ reference: string }> {
    return { reference: `test:refund:${refundUuid}` };
  }
}
