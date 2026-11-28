import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRefunds1795910000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE refunds (
      uuid uuid PRIMARY KEY, payment_uuid uuid NOT NULL REFERENCES payments(uuid), order_uuid uuid NOT NULL,
      amount numeric NOT NULL CHECK(amount>0 AND scale(amount)<=2),
      currency_code varchar(3) NOT NULL CHECK(currency_code ~ '^[A-Z]{3}$'),
      status text NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','succeeded','failed')),
      provider text NOT NULL, provider_reference text UNIQUE,
      version bigint NOT NULL DEFAULT 1 CHECK(version>0), created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query('CREATE INDEX refunds_payment_idx ON refunds(payment_uuid,uuid)');
    await runner.query(`CREATE INDEX refunds_test_pending_idx ON refunds(created_at,uuid)
      WHERE status='processing' AND provider='test'`);
  }

  async down(runner: QueryRunner): Promise<void> {
    const [row] = await runner.query('SELECT EXISTS(SELECT 1 FROM refunds) present');
    if (row.present) throw new Error('Cannot remove existing refund operations');
    await runner.query('DROP TABLE refunds');
  }
}
