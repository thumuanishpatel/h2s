import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  geminiApiKey: string;
  geminiModel: string;
  handoverSecret: string;
  isTest: boolean;
}

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function loadDotEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

export function loadConfig(): AppConfig {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    loadDotEnvIfPresent();
  }

  const parsedPort = Number.parseInt(process.env.PORT ?? '8080', 10);
  return {
    port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 8080,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    geminiModel: (process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim(),
    handoverSecret: (process.env.HANDOVER_TOKEN_SECRET ?? '').trim() || EPHEMERAL_SECRET,
    isTest: process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)
  };
}
