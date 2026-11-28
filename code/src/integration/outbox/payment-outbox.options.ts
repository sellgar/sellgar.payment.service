import { OutboxModuleOptions } from '@sellgar/outbox';

export const PAYMENT_OUTBOX_OPTIONS: OutboxModuleOptions = {
  producer: 'payment_srv',
  eventClientToken: 'PAYMENT_EVENT_CLIENT',
  aggregateIdField: 'aggregateUuid',
  storage: { aggregateIdColumn: 'aggregate_uuid', hasProducerColumn: false, exhaustedStatus: 'dead' },
};
