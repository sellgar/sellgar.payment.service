import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RefundRepository } from '../refund/repository/refund.repository';

@Injectable()
export class TestRefundWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TestRefundWorkerService.name);

  private timer?: ReturnType<typeof setInterval>;

  private pending?: Promise<void>;

  constructor(
    private readonly refunds: RefundRepository,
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

    this.pending = this.refunds
      .completeDueTestRefunds()
      .catch(() => this.logger.warn('Test refund completion will retry'))
      .finally(() => {
        this.pending = undefined;
      });
  }
}
