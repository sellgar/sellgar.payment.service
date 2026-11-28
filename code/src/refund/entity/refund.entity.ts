import { RefundStatus } from '../enum/refund-status.enum';

export interface RefundEntity {
  uuid: string;
  paymentUuid: string;
  orderUuid: string;
  amount: string;
  currencyCode: string;
  status: RefundStatus;
  provider: string;
  providerReference: string | null;
  version: string;
}
