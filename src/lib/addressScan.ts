/**
 * Helpers for the camera address scanner (#1166).
 *
 * Pure functions (parse + validate) are kept apart from the camera glue so
 * they can be unit tested in Node.
 */
import { validateStellarAddress } from "@/lib/addressValidation";

/**
 * Extracts a candidate address from a scanned QR payload. Accepts a bare
 * address or a SEP-7 `web+stellar:pay?destination=...` URI. Returns null when
 * nothing usable is found.
 */
export function extractAddressFromScan(raw: string): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  if (/^web\+stellar:/i.test(text)) {
    const query = text.slice(text.indexOf("?") + 1);
    if (!text.includes("?")) return null;
    const destination = new URLSearchParams(query).get("destination");
    return destination ? destination.trim() : null;
  }
  return text;
}

export type ScanResult = { ok: true; address: string } | { ok: false; error: string };

/** Parses and validates a scanned payload before it is allowed to fill a field. */
export function resolveScannedAddress(raw: string): ScanResult {
  const candidate = extractAddressFromScan(raw);
  if (!candidate) return { ok: false, error: "That QR code does not contain a Stellar address." };
  const result = validateStellarAddress(candidate);
  if (result.error) return { ok: false, error: result.error };
  return { ok: true, address: candidate };
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}

/** True when the browser can open a camera and detect QR codes natively. */
export function isCameraScanSupported(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  const hasCamera = typeof navigator.mediaDevices?.getUserMedia === "function";
  const hasDetector = typeof (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector === "function";
  return hasCamera && hasDetector;
}

/** Creates a QR-only BarcodeDetector, or null when unsupported. */
export function createQrDetector(): BarcodeDetectorLike | null {
  if (!isCameraScanSupported()) return null;
  const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
  return new Ctor({ formats: ["qr_code"] });
}
