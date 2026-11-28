export abstract class RefundProvider {
  abstract readonly name: string;
  abstract start(
    refundUuid: string,
    paymentReference: string,
    amount: string,
    currencyCode: string,
  ): Promise<{ reference: string }>;
}
