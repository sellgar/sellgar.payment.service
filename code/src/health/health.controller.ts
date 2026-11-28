import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Controller('health')
export class HealthController {
  private consumerConnected = false;

  constructor(@InjectDataSource() private readonly source: DataSource) {}

  setConsumerConnected(connected: boolean): void {
    this.consumerConnected = connected;
  }

  @Get()
  async get() {
    if (!this.consumerConnected)
      throw new ServiceUnavailableException('Payment command consumer is unavailable');
    await this.source.query('SELECT 1');
    return { service: 'payment_srv', status: 'ok' };
  }
}
