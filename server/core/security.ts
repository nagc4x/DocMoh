import crypto from 'node:crypto';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : EPHEMERAL_FALLBACK_SECRET;
}

export function validatePasswordStrength(password: string): { valid: boolean; message?: string } {
  if (password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long.' };
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include uppercase, lowercase, and at least one number.',
    };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export interface JwtPayload {
  sub: number;
  role: 'patient' | 'doctor' | 'hospital_admin' | 'super_admin';
  email: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replaceAll('-', '+').replaceAll('_', '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

export function signAccessToken(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  ttlSeconds = 3600,
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest(),
  );
  return `${header}.${body}.${signature}`;
}

export function verifyAccessToken(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest(),
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body)) as JwtPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Generates a short-lived HMAC-signed download token bound to reportId and userId.
 */
export function signReportDownloadToken(reportId: number, userId: number, ttlSeconds = 120): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${reportId}:${userId}:${exp}`;
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(payload).digest(),
  );
  return `${base64UrlEncode(payload)}.${sig}`;
}

export function verifyReportDownloadToken(
  token: string,
  expectedReportId: number,
): { userId: number; exp: number } | null {
  try {
    const [encodedPayload, sig] = token.split('.');
    if (!encodedPayload || !sig) return null;
    const payload = base64UrlDecode(encodedPayload);
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', getJwtSecret()).update(payload).digest(),
    );
    if (
      sig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    ) {
      return null;
    }
    const [reportIdStr, userIdStr, expStr] = payload.split(':');
    const reportId = Number(reportIdStr);
    const userId = Number(userIdStr);
    const exp = Number(expStr);
    if (reportId !== expectedReportId || !Number.isInteger(userId) || exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { userId, exp };
  } catch {
    return null;
  }
}

export function resolveSafeStoragePath(baseDir: string, fileKey: string): string {
  const normalizedBase = path.resolve(baseDir);
  const safeKey = path.basename(fileKey);
  const resolved = path.resolve(normalizedBase, safeKey);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error('Invalid storage path traversal attempt.');
  }
  return resolved;
}

export function validateUploadedFileSignature(
  buffer: Buffer,
  mimeType: string,
): { safe: boolean; reason?: string } {
  if (buffer.length === 0) {
    return { safe: false, reason: 'Empty file is not permitted.' };
  }
  if (buffer.length > 10 * 1024 * 1024) {
    return { safe: false, reason: 'File exceeds 10 MB maximum upload size.' };
  }

  // Basic signature checks + executable/script rejection
  const headAscii = buffer.subarray(0, 64).toString('utf8');
  if (mimeType === 'application/pdf') {
    if (!headAscii.startsWith('%PDF-')) {
      return { safe: false, reason: 'File header does not match a valid PDF document.' };
    }
  } else if (mimeType === 'image/png') {
    if (buffer.length < 8 || buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4e || buffer[3] !== 0x47) {
      return { safe: false, reason: 'File header does not match a valid PNG image.' };
    }
  } else if (mimeType === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return { safe: false, reason: 'File header does not match a valid JPEG image.' };
    }
  } else if (mimeType === 'image/webp') {
    if (buffer.subarray(0, 4).toString('ascii') !== 'RIFF') {
      return { safe: false, reason: 'File header does not match a valid WebP image.' };
    }
  } else if (mimeType === 'text/plain') {
    if (headAscii.includes('<script') || headAscii.startsWith('MZ') || headAscii.startsWith('\x7fELF')) {
      return { safe: false, reason: 'Unsafe executable or script content rejected.' };
    }
  } else {
    return { safe: false, reason: 'Unsupported file MIME type.' };
  }

  return { safe: true };
}

/**
 * Simple sliding-window in-memory rate limiter for sensitive routes (auth, AI).
 */
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip ?? 'unknown'}:${req.path}`;
    const now = Date.now();
    const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait briefly before trying again.',
      });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}
