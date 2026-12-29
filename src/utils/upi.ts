/**
 * UPI Payment Link & QR Helper (India UPI standard)
 */
export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim().slice(0, 40),
    am: String(Math.max(0, Number(params.amount) || 0)),
    cu: 'INR',
    tn: params.note.trim().slice(0, 60),
  });
  return `upi://pay?${qs.toString()}`;
}

/**
 * Generates a deterministic scannable-style QR fallback URL via QuickChart / SVG fallback
 * when an item owner provided a UPI ID without uploading their own QR screenshot.
 * Always prefer the owner's uploaded `upiQrDataUrl` image first.
 */
export function buildFallbackUpiQrUrl(upiDeepLink: string): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(
    upiDeepLink
  )}`;
}
