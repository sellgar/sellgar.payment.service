import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePayments1795851000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE payments(
      uuid uuid PRIMARY KEY,order_uuid uuid NOT NULL,amount numeric NOT NULL CHECK(amount>=0 AND scale(amount)<=2),
      currency_code varchar(3) NOT NULL CHECK(currency_code ~ '^[A-Z]{3}$'),email text NOT NULL,
      status text NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','succeeded','failed')),
      provider text NOT NULL,provider_reference text UNIQUE,version bigint NOT NULL DEFAULT 1 CHECK(version>0),created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(`CREATE INDEX payments_order_idx ON payments(order_uuid,uuid)`);
    await runner.query(
      `CREATE TABLE command_request(command_id uuid PRIMARY KEY,command_type text NOT NULL,request_hash text NOT NULL,result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now())`,
    );
    await runner.query(`CREATE TABLE outbox_event(
      uuid uuid PRIMARY KEY,aggregate_type text NOT NULL,aggregate_uuid uuid NOT NULL,aggregate_version bigint NOT NULL,
      event_type text NOT NULL,schema_version integer NOT NULL DEFAULT 1,payload jsonb NOT NULL,occurred_at timestamptz NOT NULL DEFAULT now(),
      status text NOT NULL DEFAULT 'pending',attempts integer NOT NULL DEFAULT 0,next_attempt_at timestamptz DEFAULT now(),
      processing_started_at timestamptz,published_at timestamptz,last_error text
    )`);
    await runner.query('CREATE INDEX outbox_event_pending_idx ON outbox_event(status,next_attempt_at)');
    await runner.query(
      'CREATE UNIQUE INDEX outbox_event_aggregate_version_uq ON outbox_event(aggregate_type,aggregate_uuid,aggregate_version)',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    const [row] = await runner.query('SELECT EXISTS(SELECT 1 FROM payments) present');
    if (row.present) throw new Error('Cannot remove existing payment operations');
    await runner.query('DROP TABLE outbox_event,command_request,payments');
  }
}
