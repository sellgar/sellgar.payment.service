import { PaymentStatus } from '../enum/payment-status.enum';

export interface PaymentRow {
  uuid: string;
  order_uuid: string;
  amount: string;
  currency_code: string;
  email: string;
  status: PaymentStatus;
  provider_reference: string | null;
  provider: string;
  version: string;
}
