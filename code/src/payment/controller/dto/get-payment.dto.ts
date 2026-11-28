import { IsUUID } from 'class-validator';

export class GetPaymentDto {
  @IsUUID() paymentUuid: string;
  @IsUUID() orderUuid: string;
}
