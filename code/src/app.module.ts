import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxModule } from '@sellgar/outbox';

import { HealthController } from './health/health.controller';
import { PAYMENT_OUTBOX_OPTIONS } from './integration/outbox/payment-outbox.options';
import { PaymentController } from './payment/controller/payment.controller';
import { PaymentDatabaseOptions } from './database/payment-database.options';
import { PaymentEventsRepository } from './integration/outbox/payment-events.repository';
import { PaymentProvider } from './provider/payment-provider';
import { PaymentRepository } from './payment/repository/payment.repository';
import { PaymentService } from './payment/service/payment.service';
import { PaymentStateMachine } from './payment/service/payment-state-machine';
import { RefundController } from './refund/controller/refund.controller';
import { RefundEventsRepository } from './integration/outbox/refund-events.repository';
import { RefundProvider } from './provider/refund-provider';
import { RefundRepository } from './refund/repository/refund.repository';
import { RefundService } from './refund/service/refund.service';
import { RefundStateMachine } from './refund/service/refund-state-machine';
import { TestPaymentProvider } from './provider/test-payment-provider';
import { TestPaymentWorkerService } from './provider/test-payment-worker.service';
import { TestRefundProvider } from './provider/test-refund-provider';
import { TestRefundWorkerService } from './provider/test-refund-worker.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: (env) => {
        if (env.PAYMENT_PROVIDER !== 'test')
          throw new Error('Only the explicit test integration is implemented: PAYMENT_PROVIDER=test');
        return env;
      },
    }),
    TypeOrmModule.forRootAsync({ useFactory: () => PaymentDatabaseOptions.create(process.env) }),
    ClientsModule.registerAsync({
      isGlobal: true,
      clients: [
        {
          name: PAYMENT_OUTBOX_OPTIONS.eventClientToken,
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            transport: Transport.RMQ,
            options: {
              urls: [
                {
                  hostname: config.getOrThrow('AMQP_HOSTNAME'),
                  port: Number(config.get('AMQP_PORT', 5672)),
                  username: config.getOrThrow('AMQP_USERNAME'),
                  password: config.getOrThrow('AMQP_PASSWORD'),
                },
              ],
              queue: '',
              queueOptions: { durable: false, autoDelete: true },
              persistent: true,
              exchange: config.getOrThrow('AMQP_EVENTS_EXCHANGE'),
              exchangeType: 'topic',
              wildcards: true,
            },
          }),
        },
      ],
    }),
    OutboxModule.forRoot(PAYMENT_OUTBOX_OPTIONS),
  ],
  controllers: [PaymentController, RefundController, HealthController],
  providers: [
    PaymentEventsRepository,
    RefundEventsRepository,
    RefundRepository,
    RefundService,
    RefundStateMachine,
    { provide: RefundProvider, useClass: TestRefundProvider },
    TestRefundWorkerService,
    PaymentRepository,
    PaymentService,
    PaymentStateMachine,
    { provide: PaymentProvider, useClass: TestPaymentProvider },
    TestPaymentWorkerService,
  ],
})
export class AppModule {}
