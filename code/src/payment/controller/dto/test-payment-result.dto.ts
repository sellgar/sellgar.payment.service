import { IsIn, IsUUID } from 'class-validator';

import { PaymentStatus } from '../../enum/payment-status.enum';

export class TestPaymentResultDto {
  @IsUUID() commandId: string;
  @IsUUID() paymentUuid: string;
  @IsUUID() orderUuid: string;
  @IsIn([PaymentStatus.SUCCEEDED, PaymentStatus.FAILED]) outcome:
    PaymentStatus.SUCCEEDED | PaymentStatus.FAILED;
}
