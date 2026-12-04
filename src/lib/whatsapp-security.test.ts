import { describe, expect, it } from 'vitest';
import { decryptRecipient, encryptRecipient, hmacSha256 } from './whatsapp-security';

describe('WhatsApp server secrets', () => {
  it('uses a stable HMAC and keeps recipient identifiers encrypted', async () => {
    const key=Buffer.alloc(32,7).toString('base64'),first=await hmacSha256('5511999999999','phone-secret');
    expect(first).toHaveLength(64);expect(first).toBe(await hmacSha256('5511999999999','phone-secret'));
    const encrypted=await encryptRecipient('5511999999999',key);
    expect(encrypted).not.toContain('5511999999999');expect(await decryptRecipient(encrypted,key)).toBe('5511999999999');
  });
});
