import 'reflect-metadata';

import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';

import { ConfigService } from '@nestjs/config';
import { OutboxWriter } from '@sellgar/outbox';
import { DataSource } from 'typeorm';

import { PaymentDatabaseOptions } from '../src/database/payment-database.options';
import { PaymentEventsRepository } from '../src/integration/outbox/payment-events.repository';
import { PAYMENT_OUTBOX_OPTIONS } from '../src/integration/outbox/payment-outbox.options';
import { PaymentRepository } from '../src/payment/repository/payment.repository';
import { PaymentService } from '../src/payment/service/payment.service';
import { PaymentStateMachine } from '../src/payment/service/payment-state-machine';
import { PaymentStatus } from '../src/payment/enum/payment-status.enum';
import { TestPaymentProvider } from '../src/provider/test-payment-provider';

describe('Payment test integration persistence', () => {
  const schema = `payment_test_${randomUUID().replace(/-/g, '')}`;
  let db: DataSource, repository: PaymentRepository, service: PaymentService, events: PaymentEventsRepository;
  const provider = new TestPaymentProvider();
  const input = () => ({
    commandId: randomUUID(),
    paymentUuid: randomUUID(),
    orderUuid: randomUUID(),
    amount: '251.00',
    currencyCode: 'RUB',
    email: 'buyer@example.org',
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
    events = new PaymentEventsRepository(new OutboxWriter(PAYMENT_OUTBOX_OPTIONS));
    repository = new PaymentRepository(db, events, new PaymentStateMachine());
    service = new PaymentService(repository, provider, new ConfigService({ PAYMENT_PROVIDER: 'test' }));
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

  it('starts one test operation and reuses its provider reference', async () => {
    const request = input();
    const [a, b] = await Promise.all([service.start(request), service.start(request)]);
    expect(a).toEqual(b);
    expect(a.status).toBe('processing');
    expect(a.provider).toBe('test');
    expect(a.providerReference).toBe(`test:${request.paymentUuid}`);
    expect((await db.query('SELECT count(*)::int n FROM payments'))[0].n).toBe(1);
    await expect(service.start({ ...request, commandId: randomUUID(), amount: '1.00' })).rejects.toThrow(
      'another agreement',
    );
  });

  it('persists intent before calling the provider and recovers a lost provider response', async () => {
    const request = input();
    jest.spyOn(provider, 'start').mockImplementationOnce(async () => {
      expect((await repository.get(request)).status).toBe('processing');
      throw new Error('Injected response loss');
    });
    await expect(service.start(request)).rejects.toThrow('response loss');
    expect((await repository.get(request)).providerReference).toBeNull();
    expect((await service.start(request)).providerReference).toBe(`test:${request.paymentUuid}`);
  });

  it('applies and publishes the explicit result once, including redelivery with a new command', async () => {
    const request = input();
    await service.start(request);
    const result = {
      commandId: randomUUID(),
      paymentUuid: request.paymentUuid,
      orderUuid: request.orderUuid,
      outcome: PaymentStatus.SUCCEEDED as const,
    };
    const a = await service.testResult(result);
    expect(await service.testResult(result)).toEqual(a);
    expect(await service.testResult({ ...result, commandId: randomUUID() })).toEqual(a);
    expect(
      (await db.query("SELECT count(*)::int n FROM outbox_event WHERE event_type='payment.succeeded'"))[0].n,
    ).toBe(1);
    await expect(
      service.testResult({ ...result, commandId: randomUUID(), outcome: PaymentStatus.FAILED }),
    ).rejects.toThrow('terminal');
    expect((await service.start(request)).status).toBe('succeeded');
  });

  it('automatically succeeds after ten seconds and recovers pending payments after restart', async () => {
    const request = input();
    await service.start(request);
    await db.query("UPDATE payments SET created_at=now()-interval '9 seconds' WHERE uuid=$1", [
      request.paymentUuid,
    ]);
    await repository.completeDueTestPayments();
    expect((await repository.get(request)).status).toBe(PaymentStatus.PROCESSING);

    await db.query("UPDATE payments SET created_at=now()-interval '11 seconds' WHERE uuid=$1", [
      request.paymentUuid,
    ]);
    const restarted = new PaymentRepository(db, events, new PaymentStateMachine());
    await Promise.all([repository.completeDueTestPayments(), restarted.completeDueTestPayments()]);
    await restarted.completeDueTestPayments();
    expect((await repository.get(request)).status).toBe(PaymentStatus.SUCCEEDED);
    expect(
      (await db.query("SELECT count(*)::int n FROM outbox_event WHERE event_type='payment.succeeded'"))[0].n,
    ).toBe(1);
  });

  it('does not automatically succeed failed, unstarted or other-provider payments', async () => {
    const failed = input();
    await service.start(failed);
    await service.testResult({ ...failed, commandId: randomUUID(), outcome: PaymentStatus.FAILED });
    const unstarted = input();
    await repository.start(unstarted, 'test');
    const external = input();
    await repository.start(external, 'external');
    await repository.attachProvider(external, 'external-reference');
    await db.query("UPDATE payments SET created_at=now()-interval '11 seconds'");

    await repository.completeDueTestPayments();

    expect((await repository.get(failed)).status).toBe(PaymentStatus.FAILED);
    expect((await repository.get(unstarted)).status).toBe(PaymentStatus.PROCESSING);
    expect((await repository.get(external)).status).toBe(PaymentStatus.PROCESSING);
  });

  it('retries automatic completion when persisting its event fails', async () => {
    const request = input();
    await service.start(request);
    await db.query("UPDATE payments SET created_at=now()-interval '11 seconds' WHERE uuid=$1", [
      request.paymentUuid,
    ]);
    jest.spyOn(events, 'changed').mockRejectedValueOnce(new Error('Injected outbox failure'));

    await expect(repository.completeDueTestPayments()).rejects.toThrow('Injected');
    expect((await repository.get(request)).status).toBe(PaymentStatus.PROCESSING);

    await repository.completeDueTestPayments();
    expect((await repository.get(request)).status).toBe(PaymentStatus.SUCCEEDED);
  });

  it('rejects an incorrect order and disabled test callbacks', async () => {
    const request = input();
    await service.start(request);
    await expect(repository.get({ ...request, orderUuid: randomUUID() })).rejects.toThrow('not found');
    const disabled = new PaymentService(repository, provider, new ConfigService());
    await expect(
      Promise.resolve().then(() => disabled.testResult({ ...request, outcome: PaymentStatus.FAILED })),
    ).rejects.toThrow('disabled');
  });

  it('rolls back state and the command receipt when result outbox write fails', async () => {
    const request = input();
    await service.start(request);
    const result = { ...request, commandId: randomUUID(), outcome: PaymentStatus.SUCCEEDED as const };
    jest.spyOn(events, 'changed').mockRejectedValueOnce(new Error('Injected outbox failure'));
    await expect(service.testResult(result)).rejects.toThrow('Injected');
    expect((await repository.get(request)).status).toBe('processing');
    expect(
      (
        await db.query('SELECT count(*)::int n FROM command_request WHERE command_id=$1', [result.commandId])
      )[0].n,
    ).toBe(0);
  });
});
