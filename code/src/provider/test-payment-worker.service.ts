import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PaymentRepository } from '../payment/repository/payment.repository';

@Injectable()
export class TestPaymentWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TestPaymentWorkerService.name);

  private timer?: ReturnType<typeof setInterval>;

  private pending?: Promise<void>;

  constructor(
    private readonly payments: PaymentRepository,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.config.get('PAYMENT_PROVIDER') !== 'test') return;

    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);

    await this.pending;
  }

  private tick(): void {
    if (this.pending) return;

    this.pending = this.payments
      .completeDueTestPayments()
      .catch(() => {
        this.logger.warn('Test payment completion will retry');
      })
      .finally(() => {
        this.pending = undefined;
      });
  }
}
