import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RefundProvider } from '../../provider/refund-provider';
import { StartRefundDto } from '../controller/dto/start-refund.dto';
import { TestRefundResultDto } from '../controller/dto/test-refund-result.dto';
import { RefundStatus } from '../enum/refund-status.enum';
import { RefundRepository } from '../repository/refund.repository';

@Injectable()
export class RefundService {
  constructor(
    private readonly repository: RefundRepository,
    private readonly provider: RefundProvider,
    private readonly config: ConfigService,
  ) {}

  async start(input: StartRefundDto) {
    await this.repository.start(input, this.provider.name);
    const current = await this.repository.get(input);
    if (current.provider !== this.provider.name)
      throw new ConflictException('Refund belongs to another provider');
    if (current.providerReference !== null || current.status !== RefundStatus.PROCESSING) return current;

    const paymentReference = await this.repository.paymentReference(input);
    const result = await this.provider.start(
      input.refundUuid,
      paymentReference,
      input.amount,
      input.currencyCode,
    );
    return this.repository.attachProvider(input, result.reference);
  }

  testResult(input: TestRefundResultDto) {
    if (this.config.get('PAYMENT_PROVIDER') !== 'test')
      throw new ForbiddenException('Test integration is disabled');
    return this.repository.complete(input);
  }
}
