"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createQrDetector, isCameraScanSupported, resolveScannedAddress } from "@/lib/addressScan";

interface AddressScanButtonProps {
  /** Called with a validated address only. */
  onAddress: (address: string) => void;
  disabled?: boolean;
}

/**
 * Camera QR scanner for destination fields (#1166). Uses the native
 * BarcodeDetector + getUserMedia; renders nothing when unsupported so the
 * paste flow remains the fallback. The camera is requested only on tap.
 */
export function AddressScanButton({ onAddress, disabled }: AddressScanButtonProps) {
  const [supported, setSupported] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stopRef = useRef(false);

  useEffect(() => setSupported(isCameraScanSupported()), []);

  const stop = useCallback(() => {
    stopRef.current = true;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    setError(null);
    const detector = createQrDetector();
    if (!detector) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      stopRef.current = false;
      setScanning(true);
      // Wait a tick so the <video> element is mounted.
      await new Promise((r) => setTimeout(r, 0));
      const video = videoRef.current;
      if (!video) return stop();
      video.srcObject = stream;
      await video.play();
      while (!stopRef.current) {
        const codes = await detector.detect(video).catch(() => []);
        for (const code of codes) {
          const result = resolveScannedAddress(code.rawValue);
          if (result.ok) {
            onAddress(result.address);
            stop();
            return;
          }
          setError(result.error);
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    } catch {
      setError("Camera unavailable or permission denied. Paste the address instead.");
      stop();
    }
  }, [onAddress, stop]);

  if (!supported) return null;

  return (
    <div>
      <button
        type="button"
        onClick={scanning ? stop : start}
        disabled={disabled}
        data-testid="address-scan-button"
        style={{ minHeight: "44px", padding: "0 12px" }}
      >
        {scanning ? "Stop scanning" : "Scan QR"}
      </button>
      {scanning && <video ref={videoRef} muted playsInline aria-label="Camera preview" style={{ width: "100%", maxWidth: 320 }} />}
      {error && <p role="alert" style={{ color: "#ef4444", fontSize: 12 }}>{error}</p>}
    </div>
  );
}

export default AddressScanButton;
