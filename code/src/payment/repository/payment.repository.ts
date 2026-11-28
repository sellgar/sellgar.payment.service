import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { requestHash } from '../../common/request-hash';
import { queryRows } from '../../common/query-rows';
import { PaymentEventsRepository } from '../../integration/outbox/payment-events.repository';
import { GetPaymentDto } from '../controller/dto/get-payment.dto';
import { StartPaymentDto } from '../controller/dto/start-payment.dto';
import { TestPaymentResultDto } from '../controller/dto/test-payment-result.dto';
import { PaymentEntity } from '../entity/payment.entity';
import { PaymentRow } from '../entity/payment-row.entity';
import { PaymentStatus } from '../enum/payment-status.enum';
import { PaymentStateMachine } from '../service/payment-state-machine';

@Injectable()
export class PaymentRepository {
  constructor(
    @InjectDataSource() private readonly source: DataSource,
    private readonly events: PaymentEventsRepository,
    private readonly states: PaymentStateMachine,
  ) {}

  start(input: StartPaymentDto, provider: string): Promise<PaymentEntity> {
    return this.command('payment.start', input, async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `payment:${input.paymentUuid}`,
      ]);
      const [existing]: PaymentRow[] = await manager.query(
        'SELECT * FROM payments WHERE uuid=$1 FOR UPDATE',
        [input.paymentUuid],
      );
      if (existing) {
        if (
          existing.order_uuid !== input.orderUuid ||
          existing.amount !== input.amount ||
          existing.currency_code !== input.currencyCode ||
          existing.email !== input.email ||
          existing.provider !== provider
        )
          throw new ConflictException('Payment has another agreement');
        return this.view(existing);
      }
      const [row]: PaymentRow[] = await manager.query(
        `INSERT INTO payments(uuid,order_uuid,amount,currency_code,email,provider)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [input.paymentUuid, input.orderUuid, input.amount, input.currencyCode, input.email, provider],
      );
      await this.events.changed(manager, row);
      return this.view(row);
    });
  }

  async get(input: GetPaymentDto): Promise<PaymentEntity> {
    const [row]: PaymentRow[] = await this.source.query(
      'SELECT * FROM payments WHERE uuid=$1 AND order_uuid=$2',
      [input.paymentUuid, input.orderUuid],
    );
    if (!row) throw new NotFoundException('Payment not found');
    return this.view(row);
  }

  async attachProvider(payment: GetPaymentDto, reference: string): Promise<PaymentEntity> {
    const result = queryRows<PaymentRow>(
      await this.source.query(
        `UPDATE payments SET provider_reference=$3
      WHERE uuid=$1 AND order_uuid=$2 AND (provider_reference IS NULL OR provider_reference=$3) RETURNING *`,
        [payment.paymentUuid, payment.orderUuid, reference],
      ),
    );
    if (!result[0]) throw new ConflictException('Payment provider reference differs');
    return this.view(result[0]);
  }

  complete(input: TestPaymentResultDto): Promise<PaymentEntity> {
    return this.command('payment.test.result', input, async (manager) => {
      const [current]: PaymentRow[] = await manager.query(
        'SELECT * FROM payments WHERE uuid=$1 AND order_uuid=$2 FOR UPDATE',
        [input.paymentUuid, input.orderUuid],
      );
      if (!current) throw new NotFoundException('Payment not found');
      const status = this.states.complete(current.status, input.outcome);
      if (current.status === status) return this.view(current);
      const [row] = queryRows<PaymentRow>(
        await manager.query('UPDATE payments SET status=$2,version=version+1 WHERE uuid=$1 RETURNING *', [
          current.uuid,
          status,
        ]),
      );
      await this.events.changed(manager, row);
      return this.view(row);
    });
  }

  async completeDueTestPayments(): Promise<void> {
    await this.source.transaction(async (manager) => {
      const payments: PaymentRow[] = await manager.query(
        `SELECT * FROM payments
        WHERE provider='test' AND status='processing' AND provider_reference IS NOT NULL
          AND created_at <= now() - interval '10 seconds'
        ORDER BY created_at,uuid LIMIT 100 FOR UPDATE SKIP LOCKED`,
      );

      for (const payment of payments) {
        const status = this.states.complete(payment.status, PaymentStatus.SUCCEEDED);
        const [row] = queryRows<PaymentRow>(
          await manager.query('UPDATE payments SET status=$2,version=version+1 WHERE uuid=$1 RETURNING *', [
            payment.uuid,
            status,
          ]),
        );
        await this.events.changed(manager, row);
      }
    });
  }

  private command<T extends object>(
    type: string,
    input: { commandId: string },
    effect: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    const hash = requestHash({ type, input });
    return this.source.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `payment-command:${input.commandId}`,
      ]);
      const [receipt] = await manager.query(
        'SELECT command_type,request_hash,result FROM command_request WHERE command_id=$1',
        [input.commandId],
      );
      if (receipt) {
        if (receipt.command_type !== type || receipt.request_hash !== hash)
          throw new ConflictException('Payment command differs');
        return receipt.result as T;
      }
      const result = await effect(manager);
      await manager.query(
        'INSERT INTO command_request(command_id,command_type,request_hash,result) VALUES ($1,$2,$3,$4)',
        [input.commandId, type, hash, JSON.stringify(result)],
      );
      return result;
    });
  }

  private view(row: PaymentRow): PaymentEntity {
    return {
      uuid: row.uuid,
      orderUuid: row.order_uuid,
      amount: row.amount,
      currencyCode: row.currency_code,
      status: row.status,
      provider: row.provider,
      providerReference: row.provider_reference,
      version: row.version,
    };
  }
}
