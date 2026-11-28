import { IsIn, IsUUID } from 'class-validator';

import { RefundStatus } from '../../enum/refund-status.enum';
import { GetRefundDto } from './get-refund.dto';

export class TestRefundResultDto extends GetRefundDto {
  @IsUUID() commandId: string;
  @IsIn([RefundStatus.SUCCEEDED, RefundStatus.FAILED]) outcome: RefundStatus.SUCCEEDED | RefundStatus.FAILED;
}
