import crypto from 'node:crypto';

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Generates an uppercase 6-character alphanumeric handover code avoiding ambiguous chars (0/O, 1/I).
 */
export function generateHandoverCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

/**
 * Creates an HMAC-SHA256 signed handover token bound to a matchId, code, and expiration timestamp.
 */
export function signHandoverToken(
  payload: { matchId: string; handoverCode: string; expiresAt: string },
  secret: string
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyHandoverToken(
  token: string,
  secret: string
): { valid: boolean; payload?: { matchId: string; handoverCode: string; expiresAt: string } } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [encoded, providedSig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      matchId: string;
      handoverCode: string;
      expiresAt: string;
    };
    if (Date.parse(decoded.expiresAt) < Date.now()) {
      return { valid: false };
    }
    return { valid: true, payload: decoded };
  } catch {
    return { valid: false };
  }
}
