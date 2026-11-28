import { existsSync } from 'node:fs';

import { DataSource } from 'typeorm';

import { PaymentDatabaseOptions } from './payment-database.options';

if (existsSync('.env')) process.loadEnvFile('.env');
export default new DataSource(PaymentDatabaseOptions.create(process.env));
