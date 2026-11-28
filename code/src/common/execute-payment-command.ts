import { ConflictException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { requestHash } from './request-hash';

export function executePaymentCommand<T extends object>(
  source: DataSource,
  type: string,
  input: { commandId: string },
  effect: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  const hash = requestHash({ type, input });
  return source.transaction(async (manager) => {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `payment-command:${input.commandId}`,
    ]);
    const [receipt] = await manager.query(
      'SELECT command_type,request_hash,result FROM command_request WHERE command_id=$1',
      [input.commandId],
    );
    if (receipt) {
      if (receipt.command_type !== type || receipt.request_hash !== hash)
        throw new ConflictException('Payment command differs');
      return receipt.result as T;
    }

    const result = await effect(manager);
    await manager.query(
      'INSERT INTO command_request(command_id,command_type,request_hash,result) VALUES ($1,$2,$3,$4)',
      [input.commandId, type, hash, JSON.stringify(result)],
    );
    return result;
  });
}
