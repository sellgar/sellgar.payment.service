import { PaymentStatus } from '../enum/payment-status.enum';

export interface PaymentEntity {
  uuid: string;
  orderUuid: string;
  amount: string;
  currencyCode: string;
  status: PaymentStatus;
  provider: string;
  providerReference: string | null;
  version: string;
}
