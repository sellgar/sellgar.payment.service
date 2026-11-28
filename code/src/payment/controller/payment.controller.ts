import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { PaymentRepository } from '../repository/payment.repository';
import { PaymentService } from '../service/payment.service';
import { GetPaymentDto } from './dto/get-payment.dto';
import { StartPaymentDto } from './dto/start-payment.dto';
import { TestPaymentResultDto } from './dto/test-payment-result.dto';

@Controller()
export class PaymentController {
  constructor(
    private readonly payments: PaymentService,
    private readonly queries: PaymentRepository,
  ) {}

  @MessagePattern({ cmd: 'payment.start' })
  start(@Payload() input: StartPaymentDto) {
    return this.payments.start(input);
  }

  @MessagePattern({ cmd: 'payment.get' })
  get(@Payload() input: GetPaymentDto) {
    return this.queries.get(input);
  }

  @MessagePattern({ cmd: 'payment.test.result' })
  testResult(@Payload() input: TestPaymentResultDto) {
    return this.payments.testResult(input);
  }
}
