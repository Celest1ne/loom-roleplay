import { safeStorage } from 'electron';

/**
 * API keys are encrypted with the OS keychain/DPAPI through Electron
 * safeStorage. They are stored as an opaque string and never logged.
 */
export function encryptSecret(plain: string): string {
  const trimmed = plain.trim();
  if (!trimmed) return '';
  if (safeStorage.isEncryptionAvailable()) {
    return `safe:${safeStorage.encryptString(trimmed).toString('base64')}`;
  }
  // Last-resort portable fallback (still never written to logs).
  return `b64:${Buffer.from(trimmed, 'utf8').toString('base64')}`;
}

export function decryptSecret(blob: string | null | undefined): string {
  if (!blob) return '';
  try {
    if (blob.startsWith('safe:')) {
      if (!safeStorage.isEncryptionAvailable()) return '';
      return safeStorage.decryptString(Buffer.from(blob.slice(5), 'base64'));
    }
    if (blob.startsWith('b64:')) {
      return Buffer.from(blob.slice(4), 'base64').toString('utf8');
    }
  } catch {
    return '';
  }
  return '';
}

export function hasStoredSecret(blob: string | null | undefined): boolean {
  return Boolean(blob && blob.length > 4);
}

export function maskSecret(plain: string): string {
  if (!plain) return '';
  if (plain.length <= 8) return '••••••••';
  return `${plain.slice(0, 3)}••••••${plain.slice(-4)}`;
}
