import { IsUUID } from 'class-validator';

export class GetRefundDto {
  @IsUUID() refundUuid: string;
  @IsUUID() paymentUuid: string;
  @IsUUID() orderUuid: string;
}
