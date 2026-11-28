import { Injectable } from '@nestjs/common';
import { OutboxWriter } from '@sellgar/outbox';
import { EntityManager } from 'typeorm';

import { PaymentRow } from '../../payment/entity/payment-row.entity';

@Injectable()
export class PaymentEventsRepository {
  constructor(private readonly writer: OutboxWriter) {}

  async changed(manager: EntityManager, row: PaymentRow): Promise<void> {
    await this.writer.add(manager, {
      eventType: `payment.${row.status}`,
      aggregateType: 'payment',
      aggregateId: row.uuid,
      aggregateVersion: row.version,
      payload: {
        paymentUuid: row.uuid,
        orderUuid: row.order_uuid,
        amount: row.amount,
        currencyCode: row.currency_code,
        status: row.status,
        provider: row.provider,
      },
    });
  }
}
