import { ConflictException, Injectable } from '@nestjs/common';

import { PaymentStatus } from '../enum/payment-status.enum';

@Injectable()
export class PaymentStateMachine {
  complete(current: PaymentStatus, outcome: PaymentStatus.SUCCEEDED | PaymentStatus.FAILED): PaymentStatus {
    if (current === PaymentStatus.PROCESSING || current === outcome) return outcome;
    throw new ConflictException('Payment already has another terminal outcome');
  }
}
