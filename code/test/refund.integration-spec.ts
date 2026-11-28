import 'reflect-metadata';

import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';

import { ConfigService } from '@nestjs/config';
import { OutboxWriter } from '@sellgar/outbox';
import { DataSource } from 'typeorm';

import { PaymentDatabaseOptions } from '../src/database/payment-database.options';
import { PaymentEventsRepository } from '../src/integration/outbox/payment-events.repository';
import { RefundEventsRepository } from '../src/integration/outbox/refund-events.repository';
import { PAYMENT_OUTBOX_OPTIONS } from '../src/integration/outbox/payment-outbox.options';
import { PaymentRepository } from '../src/payment/repository/payment.repository';
import { PaymentService } from '../src/payment/service/payment.service';
import { PaymentStateMachine } from '../src/payment/service/payment-state-machine';
import { PaymentStatus } from '../src/payment/enum/payment-status.enum';
import { TestPaymentProvider } from '../src/provider/test-payment-provider';
import { TestRefundProvider } from '../src/provider/test-refund-provider';
import { RefundRepository } from '../src/refund/repository/refund.repository';
import { RefundService } from '../src/refund/service/refund.service';
import { RefundStateMachine } from '../src/refund/service/refund-state-machine';
import { RefundStatus } from '../src/refund/enum/refund-status.enum';

describe('Refund persistence and test integration', () => {
  const schema = `refund_test_${randomUUID().replace(/-/g, '')}`;
  const config = new ConfigService({ PAYMENT_PROVIDER: 'test' });
  const provider = new TestRefundProvider();
  let db: DataSource, payments: PaymentService, paymentRepository: PaymentRepository;
  let refunds: RefundService, repository: RefundRepository, events: RefundEventsRepository;

  const paymentInput = () => ({
    commandId: randomUUID(),
    paymentUuid: randomUUID(),
    orderUuid: randomUUID(),
    amount: '1000.00',
    currencyCode: 'RUB',
    email: 'buyer@example.org',
  });
  const paid = async () => {
    const input = paymentInput();
    await payments.start(input);
    await payments.testResult({ ...input, commandId: randomUUID(), outcome: PaymentStatus.SUCCEEDED });
    return input;
  };
  const request = (payment: { paymentUuid: string; orderUuid: string }, amount = '100.00') => ({
    commandId: randomUUID(),
    refundUuid: randomUUID(),
    paymentUuid: payment.paymentUuid,
    orderUuid: payment.orderUuid,
    amount,
    currencyCode: 'RUB',
  });

  beforeAll(async () => {
    const path = process.env.PAYMENT_TEST_ENV_FILE;
    const env = { ...(path ? parseEnv(readFileSync(path, 'utf8')) : {}), ...process.env };
    const control = await new DataSource({
      ...PaymentDatabaseOptions.create(env),
      migrations: [],
      entities: [],
    }).initialize();
    try {
      await control.query(`CREATE SCHEMA "${schema}"`);
    } finally {
      await control.destroy();
    }
    db = await new DataSource(
      PaymentDatabaseOptions.create({ ...env, PAYMENT_DATABASE_SCHEMA: schema }),
    ).initialize();
    await db.runMigrations();
    await db.undoLastMigration();
    await db.runMigrations();
    const writer = new OutboxWriter(PAYMENT_OUTBOX_OPTIONS);
    paymentRepository = new PaymentRepository(
      db,
      new PaymentEventsRepository(writer),
      new PaymentStateMachine(),
    );
    payments = new PaymentService(paymentRepository, new TestPaymentProvider(), config);
    events = new RefundEventsRepository(writer);
    repository = new RefundRepository(db, events, new RefundStateMachine());
    refunds = new RefundService(repository, provider, config);
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
    await db.query('TRUNCATE refunds,payments,command_request,outbox_event');
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA "${schema}" CASCADE`);
      await db.destroy();
    }
  });

  it('starts one partial refund, repeats safely and leaves the original successful payment intact', async () => {
    const payment = await paid();
    const input = request(payment);
    const original = await paymentRepository.get(payment);
    const [first, duplicate] = await Promise.all([refunds.start(input), refunds.start(input)]);
    expect(first).toEqual(duplicate);
    expect(first).toMatchObject({
      status: 'processing',
      amount: '100.00',
      providerReference: `test:refund:${input.refundUuid}`,
    });
    const result = { ...input, commandId: randomUUID(), outcome: RefundStatus.SUCCEEDED as const };
    const completed = await refunds.testResult(result);
    expect(await refunds.testResult(result)).toEqual(completed);
    expect(await refunds.testResult({ ...result, commandId: randomUUID() })).toEqual(completed);
    expect((await refunds.start({ ...input, commandId: randomUUID() })).status).toBe('succeeded');
    expect((await db.query('SELECT count(*)::int n FROM refunds'))[0].n).toBe(1);
    expect(
      (
        await db.query("SELECT count(*)::int n FROM outbox_event WHERE event_type='payment.refund.succeeded'")
      )[0].n,
    ).toBe(1);
    expect(await paymentRepository.get(payment)).toEqual(original);
  });

  it('serializes competing refunds and counts both pending and successful amounts', async () => {
    const payment = await paid();
    const results = await Promise.allSettled([
      refunds.start(request(payment, '750.00')),
      refunds.start(request(payment, '750.00')),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const [row] = await db.query('SELECT * FROM refunds');
    await refunds.testResult({
      commandId: randomUUID(),
      refundUuid: row.uuid,
      paymentUuid: payment.paymentUuid,
      orderUuid: payment.orderUuid,
      outcome: RefundStatus.SUCCEEDED,
    });
    await refunds.start(request(payment, '250.00'));
    await expect(refunds.start(request(payment, '0.01'))).rejects.toThrow('remaining');
  });

  it('allows a new attempt after a definitive failure, without changing the old refund', async () => {
    const payment = await paid();
    const input = request(payment, '1000.00');
    await refunds.start(input);
    await refunds.testResult({ ...input, commandId: randomUUID(), outcome: RefundStatus.FAILED });
    expect((await refunds.start(input)).status).toBe('failed');
    await expect(
      refunds.testResult({ ...input, commandId: randomUUID(), outcome: RefundStatus.SUCCEEDED }),
    ).rejects.toThrow('terminal');
    expect((await refunds.start(request(payment, '1000.00'))).status).toBe('processing');
  });

  it('rejects changed command payload, reused refund identity and wrong scope', async () => {
    const payment = await paid();
    const input = request(payment);
    await refunds.start(input);
    await expect(refunds.start({ ...input, amount: '101.00' })).rejects.toThrow('command differs');
    await expect(refunds.start({ ...input, commandId: randomUUID(), amount: '101.00' })).rejects.toThrow(
      'another agreement',
    );
    const otherPayment = await paid();
    await expect(refunds.start({ ...input, ...otherPayment, commandId: randomUUID() })).rejects.toThrow(
      'another agreement',
    );
    await expect(repository.get({ ...input, orderUuid: randomUUID() })).rejects.toThrow('not found');
    await expect(repository.get({ ...input, paymentUuid: randomUUID() })).rejects.toThrow('not found');
    await expect(
      refunds.testResult({
        ...input,
        commandId: randomUUID(),
        orderUuid: randomUUID(),
        outcome: RefundStatus.SUCCEEDED,
      }),
    ).rejects.toThrow('not found');
    await expect(repository.attachProvider({ ...input, paymentUuid: randomUUID() }, 'fake')).rejects.toThrow(
      'scope',
    );
    await expect(repository.attachProvider(input, 'different')).rejects.toThrow('reference differs');
  });

  it('rejects unsuccessful payments, wrong currency/provider, zero and negative amounts', async () => {
    const pending = paymentInput();
    await payments.start(pending);
    await expect(refunds.start(request(pending))).rejects.toThrow('successful');
    await payments.testResult({ ...pending, commandId: randomUUID(), outcome: PaymentStatus.FAILED });
    await expect(refunds.start(request(pending))).rejects.toThrow('successful');
    const payment = await paid();
    await expect(refunds.start({ ...request(payment), currencyCode: 'USD' })).rejects.toThrow('currency');
    await expect(repository.start(request(payment), 'external')).rejects.toThrow('provider');
    await expect(Promise.resolve().then(() => refunds.start(request(payment, '0.00')))).rejects.toThrow(
      'positive',
    );
    await expect(Promise.resolve().then(() => refunds.start(request(payment, '-1.00')))).rejects.toThrow(
      'positive',
    );
    const disabled = new RefundService(repository, provider, new ConfigService());
    await expect(
      Promise.resolve().then(() =>
        disabled.testResult({ ...request(payment), outcome: RefundStatus.FAILED }),
      ),
    ).rejects.toThrow('disabled');
  });

  it('persists intent before provider invocation and recovers lost provider response', async () => {
    const input = request(await paid());
    jest.spyOn(provider, 'start').mockImplementationOnce(async () => {
      expect((await repository.get(input)).status).toBe('processing');
      throw new Error('Injected response loss');
    });
    await expect(refunds.start(input)).rejects.toThrow('response loss');
    expect((await repository.get(input)).providerReference).toBeNull();
    expect((await refunds.start(input)).providerReference).toBe(`test:refund:${input.refundUuid}`);
  });

  it('recovers automatic success after restart, at ten seconds, with one event', async () => {
    const input = request(await paid());
    await refunds.start(input);
    await db.query("UPDATE refunds SET created_at=now()-interval '9 seconds'");
    await repository.completeDueTestRefunds();
    expect((await repository.get(input)).status).toBe('processing');
    await db.query("UPDATE refunds SET created_at=now()-interval '11 seconds'");
    const restarted = new RefundRepository(db, events, new RefundStateMachine());
    await Promise.all([repository.completeDueTestRefunds(), restarted.completeDueTestRefunds()]);
    await restarted.completeDueTestRefunds();
    expect((await repository.get(input)).status).toBe('succeeded');
    const [event] = await db.query("SELECT * FROM outbox_event WHERE event_type='payment.refund.succeeded'");
    expect(event.aggregate_type).toBe('refund');
    expect(event.payload).toEqual({
      refundUuid: input.refundUuid,
      paymentUuid: input.paymentUuid,
      orderUuid: input.orderUuid,
      amount: input.amount,
      currencyCode: 'RUB',
      status: 'succeeded',
      provider: 'test',
    });
    expect(
      (
        await db.query("SELECT count(*)::int n FROM outbox_event WHERE event_type='payment.refund.succeeded'")
      )[0].n,
    ).toBe(1);
  });

  it('rolls back intent or completion together with the outbox, and retries', async () => {
    const input = request(await paid());
    jest.spyOn(events, 'changed').mockRejectedValueOnce(new Error('Injected outbox failure'));
    await expect(refunds.start(input)).rejects.toThrow('Injected');
    expect((await db.query('SELECT count(*)::int n FROM refunds'))[0].n).toBe(0);
    expect(
      (
        await db.query('SELECT count(*)::int n FROM command_request WHERE command_id=$1', [input.commandId])
      )[0].n,
    ).toBe(0);
    await refunds.start(input);
    const result = { ...input, commandId: randomUUID(), outcome: RefundStatus.SUCCEEDED as const };
    jest.spyOn(events, 'changed').mockRejectedValueOnce(new Error('Injected result outbox failure'));
    await expect(refunds.testResult(result)).rejects.toThrow('Injected');
    expect((await repository.get(input)).status).toBe('processing');
    expect(
      (
        await db.query('SELECT count(*)::int n FROM command_request WHERE command_id=$1', [result.commandId])
      )[0].n,
    ).toBe(0);
    await db.query("UPDATE refunds SET created_at=now()-interval '11 seconds'");
    jest.spyOn(events, 'changed').mockRejectedValueOnce(new Error('Injected worker outbox failure'));
    await expect(repository.completeDueTestRefunds()).rejects.toThrow('Injected');
    expect((await repository.get(input)).status).toBe('processing');
    await repository.completeDueTestRefunds();
    expect((await repository.get(input)).status).toBe('succeeded');
  });

  it('does not automatically complete failed, unstarted or foreign-provider refunds', async () => {
    const payment = await paid();
    const failed = request(payment);
    await refunds.start(failed);
    await refunds.testResult({ ...failed, commandId: randomUUID(), outcome: RefundStatus.FAILED });
    const unstarted = request(payment);
    await repository.start(unstarted, 'test');
    const external = request(payment);
    await refunds.start(external);
    await db.query("UPDATE refunds SET provider='external' WHERE uuid=$1", [external.refundUuid]);
    await db.query("UPDATE refunds SET created_at=now()-interval '11 seconds'");
    await repository.completeDueTestRefunds();
    expect((await repository.get(failed)).status).toBe('failed');
    expect((await repository.get(unstarted)).status).toBe('processing');
    expect((await repository.get(external)).status).toBe('processing');
    await expect(
      refunds.testResult({ ...external, commandId: randomUUID(), outcome: RefundStatus.SUCCEEDED }),
    ).rejects.toThrow('another provider');
  });

  it('preserves persisted refund operations on migration rollback', async () => {
    await refunds.start(request(await paid()));
    await expect(db.undoLastMigration()).rejects.toThrow('Cannot remove existing refund');
  });
});
