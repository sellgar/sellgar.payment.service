import { IsEmail, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class StartPaymentDto {
  @IsUUID() commandId: string;
  @IsUUID() paymentUuid: string;
  @IsUUID() orderUuid: string;
  @IsString() @Matches(/^(0|[1-9]\d*)\.\d{2}$/) amount: string;
  @IsString() @Matches(/^[A-Z]{3}$/) currencyCode: string;
  @IsEmail() @MaxLength(254) email: string;
}
