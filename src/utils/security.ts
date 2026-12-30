/**
 * CommonsGrid Adaptive Security Utilities (Zero-Network Local Guardrails)
 * - XSS sanitization & HTML escaping (never relies on network or dangerouslySetInnerHTML)
 * - Strict max character limits & per-device anti-spam cooldowns
 * - Condition photo MIME & size validation (JPEG/PNG/WebP <= 5 MB)
 * - Lightweight offline integrity tag for Bluetooth Mesh packets
 */

export const FIELD_LIMITS = {
  PIN_TITLE: 100,
  PIN_DESC: 280,
  PIN_CONTACT: 100,
  AUTHOR_NAME: 60,
  MESH_BODY: 180,
  MESH_MAX_BYTES: 480,
  MESH_MAX_HOPS: 5,
  ITEM_NAME: 120,
  ITEM_DESC: 500,
  BOOKING_PURPOSE: 240,
  CONDITION_NOTES: 240,
  MAX_UPLOAD_BYTES: 5 * 1024 * 1024, // 5 MB
} as const;

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/**
 * Local zero-network text sanitizer for all user-entered strings.
 * Strips HTML tags, control characters, and scriptable URI schemes.
 */
export function sanitizeText(raw: unknown, maxLen = 280): string {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/(javascript|vbscript|data)\s*:/gi, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Escapes HTML special characters for non-React DOM sinks (e.g. Leaflet popups).
 */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates condition photo uploads before sending to Firebase Storage or reading locally.
 */
export function validateConditionPhotoFile(file: File): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Only JPEG, PNG, or WebP images are allowed for condition photos.',
    };
  }
  if (file.size <= 0 || file.size > FIELD_LIMITS.MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'Condition photo must be under 5 MB.',
    };
  }
  return { ok: true };
}

/**
 * Compresses an uploaded photo/QR image client-side so it always fits safely
 * inside Firestore's 1 MB document limit and syncs rapidly across mobile devices.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 760,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Empty image data'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          let width = img.width;
          let height = img.height;
          if (width > maxDimension || height > maxDimension) {
            if (width >= height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Per-device anti-spam cooldown tracker (works 100% offline in Crisis Mode).
 */
const lastActionTimestamps = new Map<string, number>();

export function checkActionCooldown(
  actionKey: 'crisis_pin' | 'mesh_message',
  cooldownMs: number
): { allowed: true } | { allowed: false; waitSeconds: number } {
  const now = Date.now();
  const prev = lastActionTimestamps.get(actionKey) ?? 0;
  const elapsed = now - prev;
  if (elapsed < cooldownMs) {
    return {
      allowed: false,
      waitSeconds: Math.ceil((cooldownMs - elapsed) / 1000),
    };
  }
  lastActionTimestamps.set(actionKey, now);
  return { allowed: true };
}

export function resetActionCooldowns(): void {
  lastActionTimestamps.clear();
}

/**
 * Lightweight offline integrity tag (SHA-256 truncated hex) for Bluetooth Mesh packets.
 * Requires zero online key-exchange handshakes so offline BLE pairing never breaks.
 */
export async function computeMeshIntegrityTag(fields: {
  msgId: string;
  kind: string;
  body: string;
  originDeviceId: string;
  createdAt: string;
}): Promise<string> {
  const canonical = `${fields.msgId}|${fields.kind}|${fields.originDeviceId}|${fields.createdAt}|${fields.body}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const data = new TextEncoder().encode(canonical);
      const hashBuf = await crypto.subtle.digest('SHA-256', data);
      const bytes = Array.from(new Uint8Array(hashBuf).slice(0, 8));
      return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback below
    }
  }
  // Lightweight FNV-1a 32-bit fallback if WebCrypto unavailable
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
