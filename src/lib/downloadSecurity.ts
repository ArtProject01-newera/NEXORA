import type { DownloadFileKind, FileVerificationResult } from '../types/installer';

const SENSITIVE_QUERY_KEYS = /token|key|sig|signature|auth|password|secret|credential|session|cookie|jwt/i;

/**
 * Strips credentials and sensitive query parameters before displaying or logging URLs.
 */
export function sanitizeUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.username = '';
    parsed.password = '';
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.test(key)) {
        parsed.searchParams.set(key, '[redacted]');
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim().slice(0, 120);
  }
}

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl: string;
  sanitizedUrl: string;
  isHttps: boolean;
  fileName: string;
  kind: DownloadFileKind;
  warning?: string;
  error?: string;
}

const SUSPICIOUS_DOUBLE_EXT = /\.(pdf|docx?|xlsx?|png|jpe?g|txt|zip|mp3|mp4)\.(exe|msi|scr|bat|cmd|vbs|ps1)$/i;
const DANGEROUS_EXT = /\.(scr|bat|cmd|vbs|ps1|pif|hta|js)$/i;

export function detectFileKind(fileName: string, mimeType = ''): DownloadFileKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.exe')) return 'exe';
  if (lower.endsWith('.msi')) return 'msi';
  if (lower.endsWith('.zip')) return 'zip';
  const m = mimeType.toLowerCase();
  if (m.includes('x-msdownload') || m.includes('x-msdos-program') || m.includes('vnd.microsoft.portable-executable')) {
    return 'exe';
  }
  if (m.includes('x-msi') || m.includes('x-ole-storage')) return 'msi';
  if (m.includes('application/zip') || m.includes('x-zip-compressed')) return 'zip';
  return 'other';
}

export function extractFileNameFromUrl(url: string, contentDisposition?: string | null): string {
  if (contentDisposition) {
    const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (utf8Match?.[1]) {
      try {
        return decodeURIComponent(utf8Match[1]).replace(/[/\\:*?"<>|]/g, '_').trim();
      } catch {
        // Fallback below
      }
    }
    const plainMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
    if (plainMatch?.[1]) {
      return plainMatch[1].replace(/[/\\:*?"<>|]/g, '_').trim();
    }
  }
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split('/').filter(Boolean).pop();
    if (segment) {
      return decodeURIComponent(segment).replace(/[/\\:*?"<>|]/g, '_').trim();
    }
  } catch {
    // Fallback below
  }
  return `download-${Date.now()}`;
}

export function validateDownloadUrl(rawInput: string): UrlValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalizedUrl: '',
      sanitizedUrl: '',
      isHttps: false,
      fileName: '',
      kind: 'other',
      error: 'Please enter a download URL.',
    };
  }

  // Reject unsafe schemes immediately
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('blob:')
  ) {
    return {
      valid: false,
      normalizedUrl: '',
      sanitizedUrl: '',
      isHttps: false,
      fileName: '',
      kind: 'other',
      error: 'Unsupported or unsafe URL scheme. Only HTTP/HTTPS links are allowed.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalizedUrl: '',
      sanitizedUrl: '',
      isHttps: false,
      fileName: '',
      kind: 'other',
      error: 'Invalid URL format. Include https:// at the start of the link.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      normalizedUrl: '',
      sanitizedUrl: '',
      isHttps: false,
      fileName: '',
      kind: 'other',
      error: 'Only HTTP and HTTPS downloads are supported.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalizedUrl: '',
      sanitizedUrl: '',
      isHttps: parsed.protocol === 'https:',
      fileName: '',
      kind: 'other',
      error: 'URLs containing embedded username/password credentials are blocked for security.',
    };
  }

  const fileName = extractFileNameFromUrl(parsed.toString());
  if (DANGEROUS_EXT.test(fileName)) {
    return {
      valid: false,
      normalizedUrl: parsed.toString(),
      sanitizedUrl: sanitizeUrlForLog(parsed.toString()),
      isHttps: parsed.protocol === 'https:',
      fileName,
      kind: 'other',
      error: `Blocked potentially dangerous script/executable extension in "${fileName}".`,
    };
  }

  const warnings: string[] = [];
  if (parsed.protocol === 'http:') {
    warnings.push('Unencrypted HTTP link — prefer HTTPS whenever available.');
  }
  if (SUSPICIOUS_DOUBLE_EXT.test(fileName)) {
    warnings.push('Suspicious double extension detected. Verify source carefully before opening.');
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname)) {
    warnings.push('Direct IP address host — ensure you trust the server before running any file.');
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    sanitizedUrl: sanitizeUrlForLog(parsed.toString()),
    isHttps: parsed.protocol === 'https:',
    fileName,
    kind: detectFileKind(fileName),
    warning: warnings.length > 0 ? warnings.join(' ') : undefined,
  };
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle?.digest) return null;
  try {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(hashBuffer);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export async function verifyDownloadedBlob(
  blob: Blob,
  fileName: string,
  mimeType: string,
  expectedSha256?: string
): Promise<FileVerificationResult> {
  const ext = fileName.includes('.') ? `.${fileName.split('.').pop()!.toLowerCase()}` : '';
  const detectedKind = detectFileKind(fileName, mimeType);
  const sizeBytes = blob.size;

  const warnings: string[] = [];
  let headerValid: boolean | null = null;
  let headerNote = 'General file format';
  let corrupted = false;

  if (sizeBytes === 0) {
    corrupted = true;
    headerValid = false;
    headerNote = 'Empty file (0 bytes) — download likely failed or was truncated.';
  } else {
    try {
      const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
      if (detectedKind === 'exe') {
        headerValid = head.length >= 2 && head[0] === 0x4d && head[1] === 0x5a;
        headerNote = headerValid
          ? 'Valid PE/MZ executable signature detected'
          : 'Invalid EXE header (missing MZ signature) — file may be corrupted or an HTML error page';
        if (!headerValid) corrupted = true;
      } else if (detectedKind === 'msi') {
        headerValid =
          head.length >= 4 &&
          head[0] === 0xd0 &&
          head[1] === 0xcf &&
          head[2] === 0x11 &&
          head[3] === 0xe0;
        headerNote = headerValid
          ? 'Valid MSI/OLE compound installer signature detected'
          : 'Invalid MSI header (missing OLE signature) — installer may be corrupted';
        if (!headerValid) corrupted = true;
      } else if (detectedKind === 'zip') {
        headerValid =
          head.length >= 4 &&
          head[0] === 0x50 &&
          head[1] === 0x4b &&
          (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);
        headerNote = headerValid
          ? 'Valid ZIP archive signature (PK) detected'
          : 'Invalid ZIP header — archive may be corrupted';
        if (!headerValid) corrupted = true;
      }
    } catch {
      headerValid = false;
      headerNote = 'Failed to read file header bytes';
    }
  }

  // Flag HTML disguised as binary download
  if (mimeType.toLowerCase().includes('text/html') && (detectedKind === 'exe' || detectedKind === 'msi' || detectedKind === 'zip')) {
    warnings.push('Server returned text/html instead of a binary file (possible login page or broken link).');
    corrupted = true;
  }

  if (SUSPICIOUS_DOUBLE_EXT.test(fileName)) {
    warnings.push('Double file extension detected — inspect origin before executing.');
  }

  // Compute SHA-256 for files up to 150 MB to keep browser RAM safe
  let sha256: string | null = null;
  if (sizeBytes > 0 && sizeBytes <= 150 * 1024 * 1024) {
    sha256 = await computeSha256Hex(await blob.arrayBuffer());
  }

  const normalizedExpected = expectedSha256?.trim().toLowerCase() || '';
  let sha256Matches: boolean | null = null;
  if (normalizedExpected) {
    if (!/^[a-f0-9]{64}$/.test(normalizedExpected)) {
      warnings.push('Expected SHA-256 checksum must be 64 hexadecimal characters.');
      sha256Matches = false;
    } else if (sha256) {
      sha256Matches = sha256 === normalizedExpected;
      if (!sha256Matches) {
        warnings.push('SHA-256 checksum mismatch! Do NOT run this file.');
        corrupted = true;
      }
    } else {
      warnings.push('Could not compute SHA-256 checksum (file too large or Web Crypto unavailable).');
      sha256Matches = null;
    }
  }

  return {
    checkedAt: Date.now(),
    mimeType: mimeType || 'application/octet-stream',
    extension: ext || '(none)',
    detectedKind,
    headerValid,
    headerNote,
    sizeBytes,
    sha256,
    expectedSha256: normalizedExpected || undefined,
    sha256Matches,
    suspiciousWarning: warnings.length > 0 ? warnings.join(' ') : undefined,
    corrupted,
  };
}

export function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return '—';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function formatEta(remainingBytes: number, bytesPerSec: number): string {
  if (remainingBytes <= 0 || bytesPerSec <= 0) return '—';
  const secs = Math.ceil(remainingBytes / bytesPerSec);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const remS = secs % 60;
  if (mins < 60) return `${mins}m ${remS}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}
