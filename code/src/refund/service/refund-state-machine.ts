import { ConflictException, Injectable } from '@nestjs/common';

import { RefundStatus } from '../enum/refund-status.enum';

@Injectable()
export class RefundStateMachine {
  complete(current: RefundStatus, outcome: RefundStatus.SUCCEEDED | RefundStatus.FAILED): RefundStatus {
    if (current === RefundStatus.PROCESSING || current === outcome) return outcome;
    throw new ConflictException('Refund already has another terminal outcome');
  }
}
