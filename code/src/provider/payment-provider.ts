export abstract class PaymentProvider {
  abstract readonly name: string;
  abstract start(paymentUuid: string): Promise<{ reference: string }>;
}
