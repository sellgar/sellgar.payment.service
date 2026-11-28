import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { RefundRepository } from '../repository/refund.repository';
import { RefundService } from '../service/refund.service';
import { GetRefundDto } from './dto/get-refund.dto';
import { StartRefundDto } from './dto/start-refund.dto';
import { TestRefundResultDto } from './dto/test-refund-result.dto';

@Controller()
export class RefundController {
  constructor(
    private readonly refunds: RefundService,
    private readonly queries: RefundRepository,
  ) {}

  @MessagePattern({ cmd: 'payment.refund' })
  start(@Payload() input: StartRefundDto) {
    return this.refunds.start(input);
  }

  @MessagePattern({ cmd: 'payment.refund.get' })
  get(@Payload() input: GetRefundDto) {
    return this.queries.get(input);
  }

  @MessagePattern({ cmd: 'payment.refund.test.result' })
  testResult(@Payload() input: TestRefundResultDto) {
    return this.refunds.testResult(input);
  }
}
