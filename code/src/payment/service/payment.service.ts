import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PaymentProvider } from '../../provider/payment-provider';
import { StartPaymentDto } from '../controller/dto/start-payment.dto';
import { TestPaymentResultDto } from '../controller/dto/test-payment-result.dto';
import { PaymentRepository } from '../repository/payment.repository';
import { PaymentStatus } from '../enum/payment-status.enum';

@Injectable()
export class PaymentService {
  constructor(
    private readonly repository: PaymentRepository,
    private readonly provider: PaymentProvider,
    private readonly config: ConfigService,
  ) {}

  async start(input: StartPaymentDto) {
    await this.repository.start(input, this.provider.name);
    const current = await this.repository.get(input);
    if (current.provider !== this.provider.name)
      throw new ConflictException('Payment belongs to another provider');
    if (current.providerReference !== null || current.status !== PaymentStatus.PROCESSING) return current;
    const result = await this.provider.start(input.paymentUuid);
    return this.repository.attachProvider(input, result.reference);
  }

  testResult(input: TestPaymentResultDto) {
    if (this.config.get('PAYMENT_PROVIDER') !== 'test')
      throw new ForbiddenException('Test integration is disabled');
    return this.repository.complete(input);
  }
}
