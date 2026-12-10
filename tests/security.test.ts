import { describe, expect, it } from 'vitest';
import { signHandoverToken, verifyHandoverToken } from '../server/security.js';

describe('Handover Token Security', () => {
  const secret = 'unit-test-secret-32-chars-minimum!';

  it('verifies valid signed handover tokens', () => {
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const token = signHandoverToken(
      { matchId: 'match_123', handoverCode: 'ABC234', expiresAt },
      secret
    );
    const verified = verifyHandoverToken(token, secret);
    expect(verified.valid).toBe(true);
    expect(verified.payload?.handoverCode).toBe('ABC234');
  });

  it('rejects tampered or wrong-secret tokens', () => {
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const token = signHandoverToken(
      { matchId: 'match_123', handoverCode: 'ABC234', expiresAt },
      secret
    );
    const tampered = `${token.slice(0, -1)}X`;
    expect(verifyHandoverToken(tampered, secret).valid).toBe(false);
    expect(verifyHandoverToken(token, 'wrong-secret').valid).toBe(false);
  });

  it('rejects expired tokens', () => {
    const expired = new Date(Date.now() - 10_000).toISOString();
    const token = signHandoverToken(
      { matchId: 'match_123', handoverCode: 'ABC234', expiresAt: expired },
      secret
    );
    expect(verifyHandoverToken(token, secret).valid).toBe(false);
  });
});
