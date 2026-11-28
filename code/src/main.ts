import 'reflect-metadata';

import { ConfigService } from '@nestjs/config';

import { createPaymentApplication } from './bootstrap';

async function main(): Promise<void> {
  const app = await createPaymentApplication();
  await app.listen(Number(app.get(ConfigService).get('PORT', 8080)));
}

void main();
