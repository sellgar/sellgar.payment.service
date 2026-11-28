import { IsString, IsUUID, Matches } from 'class-validator';

import { GetRefundDto } from './get-refund.dto';

export class StartRefundDto extends GetRefundDto {
  @IsUUID() commandId: string;
  @IsString() @Matches(/^(?:[1-9]\d*\.\d{2}|0\.(?:[1-9]\d|0[1-9]))$/) amount: string;
  @IsString() @Matches(/^[A-Z]{3}$/) currencyCode: string;
}
