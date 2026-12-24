import { describe, expect, it } from 'vitest';
import { view } from './bank-transactions.service.js';

const row = (raw: unknown) => ({ id: 1, provider: 'SEPAY', providerTxId: '92704', amount: 3_250_000, content: 'tien phong', accountNumber: '1017588888',
  receivedAt: new Date('2026-11-29T11:42:00Z'), status: 'UNMATCHED', note: null, handledAt: null, invoice: null, raw }) as Parameters<typeof view>[0];

describe('BANK-11 sender hints', () => {
  it('returns the bank description and reference code, never the rest of raw', () => {
    const result = view(row({ description: ' NGUYEN VAN A chuyen tien ', referenceCode: 'FT24012345678', accumulated: 105_000_000 }));
    expect(result).toMatchObject({ description: 'NGUYEN VAN A chuyen tien', referenceCode: 'FT24012345678' });
    expect(result).not.toHaveProperty('raw');
    expect(JSON.stringify(result)).not.toContain('105000000');
  });

  it.each([[{}], [{ description: '', referenceCode: ' ' }], [{ description: 5, referenceCode: null }], [null], [[]]])('missing or unusable fields become null: %j', raw => {
    expect(view(row(raw))).toMatchObject({ description: null, referenceCode: null });
  });
});
