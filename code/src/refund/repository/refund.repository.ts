import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { executePaymentCommand } from '../../common/execute-payment-command';
import { queryRows } from '../../common/query-rows';
import { RefundEventsRepository } from '../../integration/outbox/refund-events.repository';
import { PaymentRow } from '../../payment/entity/payment-row.entity';
import { PaymentStatus } from '../../payment/enum/payment-status.enum';
import { GetRefundDto } from '../controller/dto/get-refund.dto';
import { StartRefundDto } from '../controller/dto/start-refund.dto';
import { TestRefundResultDto } from '../controller/dto/test-refund-result.dto';
import { RefundRow } from '../entity/refund-row.entity';
import { RefundEntity } from '../entity/refund.entity';
import { RefundStatus } from '../enum/refund-status.enum';
import { RefundStateMachine } from '../service/refund-state-machine';

@Injectable()
export class RefundRepository {
  constructor(
    @InjectDataSource() private readonly source: DataSource,
    private readonly events: RefundEventsRepository,
    private readonly states: RefundStateMachine,
  ) {}

  start(input: StartRefundDto, provider: string): Promise<RefundEntity> {
    if (!/^(?:[1-9]\d*\.\d{2}|0\.(?:[1-9]\d|0[1-9]))$/.test(input.amount))
      throw new BadRequestException('Refund amount must be a positive decimal string');

    return executePaymentCommand(this.source, 'payment.refund', input, async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `refund:${input.refundUuid}`,
      ]);
      const [payment]: PaymentRow[] = await manager.query(
        'SELECT * FROM payments WHERE uuid=$1 AND order_uuid=$2 FOR UPDATE',
        [input.paymentUuid, input.orderUuid],
      );
      if (!payment) throw new NotFoundException('Original payment not found');
      if (payment.status !== PaymentStatus.SUCCEEDED || payment.provider_reference === null)
        throw new ConflictException('Only a successful payment can be refunded');
      if (payment.provider !== provider || payment.currency_code !== input.currencyCode)
        throw new ConflictException('Refund provider or currency differs from the original payment');

      const [existing]: RefundRow[] = await manager.query('SELECT * FROM refunds WHERE uuid=$1', [
        input.refundUuid,
      ]);
      if (existing) {
        if (
          existing.payment_uuid !== input.paymentUuid ||
          existing.order_uuid !== input.orderUuid ||
          existing.amount !== input.amount ||
          existing.currency_code !== input.currencyCode ||
          existing.provider !== provider
        )
          throw new ConflictException('Refund has another agreement');
        return this.view(existing);
      }

      const [budget] = await manager.query(
        `SELECT COALESCE(sum(amount),0)+$2::numeric <= $3::numeric AS allowed FROM refunds
        WHERE payment_uuid=$1 AND status IN ('processing','succeeded')`,
        [input.paymentUuid, input.amount, payment.amount],
      );
      if (!budget.allowed) throw new ConflictException('Refund exceeds the remaining payment amount');

      const [row]: RefundRow[] = await manager.query(
        `INSERT INTO refunds(uuid,payment_uuid,order_uuid,amount,currency_code,provider)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [input.refundUuid, input.paymentUuid, input.orderUuid, input.amount, input.currencyCode, provider],
      );
      await this.events.changed(manager, row);
      return this.view(row);
    });
  }

  async get(input: GetRefundDto): Promise<RefundEntity> {
    const [row]: RefundRow[] = await this.source.query(
      'SELECT * FROM refunds WHERE uuid=$1 AND payment_uuid=$2 AND order_uuid=$3',
      [input.refundUuid, input.paymentUuid, input.orderUuid],
    );
    if (!row) throw new NotFoundException('Refund not found');
    return this.view(row);
  }

  async paymentReference(input: GetRefundDto): Promise<string> {
    const [payment]: PaymentRow[] = await this.source.query(
      'SELECT * FROM payments WHERE uuid=$1 AND order_uuid=$2',
      [input.paymentUuid, input.orderUuid],
    );
    if (!payment?.provider_reference) throw new ConflictException('Original payment reference is missing');
    return payment.provider_reference;
  }

  async attachProvider(input: GetRefundDto, reference: string): Promise<RefundEntity> {
    const [row] = queryRows<RefundRow>(
      await this.source.query(
        `UPDATE refunds SET provider_reference=$4 WHERE uuid=$1 AND payment_uuid=$2 AND order_uuid=$3
        AND (provider_reference IS NULL OR provider_reference=$4) RETURNING *`,
        [input.refundUuid, input.paymentUuid, input.orderUuid, reference],
      ),
    );
    if (!row) throw new ConflictException('Refund provider reference differs or scope is invalid');
    return this.view(row);
  }

  complete(input: TestRefundResultDto): Promise<RefundEntity> {
    return executePaymentCommand(this.source, 'payment.refund.test.result', input, async (manager) => {
      const [current]: RefundRow[] = await manager.query(
        'SELECT * FROM refunds WHERE uuid=$1 AND payment_uuid=$2 AND order_uuid=$3 FOR UPDATE',
        [input.refundUuid, input.paymentUuid, input.orderUuid],
      );
      if (!current) throw new NotFoundException('Refund not found');
      if (current.provider !== 'test') throw new ConflictException('Refund belongs to another provider');
      return this.finish(manager, current, input.outcome);
    });
  }

  async completeDueTestRefunds(): Promise<void> {
    await this.source.transaction(async (manager) => {
      const refunds: RefundRow[] = await manager.query(
        `SELECT * FROM refunds WHERE provider='test' AND status='processing'
        AND provider_reference IS NOT NULL AND created_at <= now()-interval '10 seconds'
        ORDER BY created_at,uuid LIMIT 100 FOR UPDATE SKIP LOCKED`,
      );
      for (const refund of refunds) await this.finish(manager, refund, RefundStatus.SUCCEEDED);
    });
  }

  private async finish(
    manager: EntityManager,
    current: RefundRow,
    outcome: RefundStatus.SUCCEEDED | RefundStatus.FAILED,
  ): Promise<RefundEntity> {
    const status = this.states.complete(current.status, outcome);
    if (current.status === status) return this.view(current);

    const [row] = queryRows<RefundRow>(
      await manager.query('UPDATE refunds SET status=$2,version=version+1 WHERE uuid=$1 RETURNING *', [
        current.uuid,
        status,
      ]),
    );
    await this.events.changed(manager, row);
    return this.view(row);
  }

  private view(row: RefundRow): RefundEntity {
    return {
      uuid: row.uuid,
      paymentUuid: row.payment_uuid,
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
