import { Injectable } from '@nestjs/common';
import { OutboxWriter } from '@sellgar/outbox';
import { EntityManager } from 'typeorm';

import { RefundRow } from '../../refund/entity/refund-row.entity';

@Injectable()
export class RefundEventsRepository {
  constructor(private readonly writer: OutboxWriter) {}

  async changed(manager: EntityManager, row: RefundRow): Promise<void> {
    await this.writer.add(manager, {
      eventType: `payment.refund.${row.status}`,
      aggregateType: 'refund',
      aggregateId: row.uuid,
      aggregateVersion: row.version,
      payload: {
        refundUuid: row.uuid,
        paymentUuid: row.payment_uuid,
        orderUuid: row.order_uuid,
        amount: row.amount,
        currencyCode: row.currency_code,
        status: row.status,
        provider: row.provider,
      },
    });
  }
}
