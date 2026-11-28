import { RefundStatus } from '../enum/refund-status.enum';

export interface RefundRow {
  uuid: string;
  payment_uuid: string;
  order_uuid: string;
  amount: string;
  currency_code: string;
  status: RefundStatus;
  provider: string;
  provider_reference: string | null;
  version: string;
}
