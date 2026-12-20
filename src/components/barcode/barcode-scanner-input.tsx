"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ScanBarcode } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BarcodeLookupResult } from "@/server/modules/barcode/barcode.service";

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeScannerInputProps {
  warehouseId: string;
  expectedKind?: "PRODUCT" | "LOCATION" | "PACKAGE" | "ANY";
  expectedProductId?: string;
  expectedDeliveryOrderId?: string;
  expectedLocationType?:
    | "RECEIVING"
    | "STORAGE"
    | "QUARANTINE"
    | "STAGING"
    | "DISPATCH"
    | "DAMAGED";
  label?: string;
  onScanMatch: (
    result: Extract<BarcodeLookupResult, { matched: true }>,
  ) => void;
}

const DUPLICATE_DEBOUNCE_MS = 400;

export function BarcodeScannerInput({
  warehouseId,
  expectedKind = "ANY",
  expectedProductId,
  expectedDeliveryOrderId,
  expectedLocationType,
  label,
  onScanMatch,
}: BarcodeScannerInputProps) {
  const { messages } = useAppPreferences();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);

  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const busyRef = useRef(false);
  const onScanMatchRef = useRef(onScanMatch);
  onScanMatchRef.current = onScanMatch;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingControlsRef = useRef<{ stop: () => void } | null>(null);

  const stopCamera = useCallback(() => {
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // Ignore stop errors if already released
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current?.srcObject) {
      const media = videoRef.current.srcObject;
      if (media instanceof MediaStream) {
        for (const track of media.getTracks()) {
          track.stop();
        }
      }
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  const submitCode = useCallback(
    async (rawCode: string) => {
      if (busyRef.current) return;
      const trimmed = rawCode.trim();
      if (!trimmed) return;

      const now = Date.now();
      if (
        lastScanRef.current &&
        lastScanRef.current.code === trimmed &&
        now - lastScanRef.current.at < DUPLICATE_DEBOUNCE_MS
      ) {
        setFeedback({
          variant: "error",
          text: messages.inbound.scanDuplicateIgnored,
        });
        return;
      }
      lastScanRef.current = { code: trimmed, at: now };

      busyRef.current = true;
      setBusy(true);
      setFeedback(null);
      try {
        const res = await fetch("/api/v1/barcode/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: trimmed,
            warehouseId,
            expectedKind,
            expectedProductId,
            expectedDeliveryOrderId,
            expectedLocationType,
          }),
        });
        const payload = (await res.json()) as BarcodeLookupResult & {
          error?: { message?: string };
        };

        if (!res.ok) {
          setFeedback({
            variant: "error",
            text: payload.error?.message ?? messages.common.networkError,
          });
          return;
        }

        if (!payload.matched) {
          setFeedback({ variant: "error", text: payload.message });
          return;
        }

        setCode("");
        if (payload.kind === "PRODUCT") {
          setFeedback({
            variant: "success",
            text: `${payload.product.sku} — ${payload.product.name}`,
          });
        } else if (payload.kind === "LOCATION") {
          setFeedback({
            variant: "success",
            text: `${payload.location.code} — ${payload.location.name}`,
          });
        } else {
          setFeedback({
            variant: "success",
            text: payload.package.code,
          });
        }
        onScanMatchRef.current(payload);
      } catch {
        setFeedback({ variant: "error", text: messages.common.networkError });
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [
      warehouseId,
      expectedKind,
      expectedProductId,
      expectedDeliveryOrderId,
      expectedLocationType,
      messages.common.networkError,
      messages.inbound.scanDuplicateIgnored,
    ],
  );

  useEffect(() => {
    if (!cameraOpen) return;

    let cancelled = false;
    let frameId = 0;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setFeedback({
          variant: "error",
          text: messages.inbound.scanCameraUnsupported,
        });
        setCameraOpen(false);
        return;
      }

      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: {
            formats: string[];
          }) => BarcodeDetectorLike;
        }
      ).BarcodeDetector;

      const constraints: MediaStreamConstraints = {
        video: { facingMode: { ideal: "environment" } },
      };

      try {
        if (DetectorCtor) {
          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          if (cancelled) {
            for (const t of stream.getTracks()) t.stop();
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
          }

          const detector = new DetectorCtor({
            formats: ["ean_13", "ean_8", "upc_a", "code_128", "qr_code"],
          });

          const tick = async () => {
            if (cancelled || !videoRef.current) return;
            try {
              const barcodes = await detector.detect(videoRef.current);
              const first = barcodes[0]?.rawValue;
              if (first) {
                stopCamera();
                void submitCode(first);
                return;
              }
            } catch {
              // Ignore transient frame decode errors
            }
            frameId = window.requestAnimationFrame(() => void tick());
          };

          frameId = window.requestAnimationFrame(() => void tick());
          return;
        }

        // Cross-browser fallback via ZXing (Windows Chrome/Edge, Firefox, Safari)
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] =
          await Promise.all([
            import("@zxing/browser"),
            import("@zxing/library"),
          ]);

        if (cancelled || !videoRef.current) return;

        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.CODE_128,
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.QR_CODE,
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints);
        const controls = await reader.decodeFromConstraints(
          constraints,
          videoRef.current,
          (result) => {
            if (cancelled || !result) return;
            const decoded = result.getText();
            if (decoded) {
              stopCamera();
              void submitCode(decoded);
            }
          },
        );

        if (cancelled) {
          controls.stop();
          return;
        }
        zxingControlsRef.current = controls;
      } catch {
        if (!cancelled) {
          setFeedback({
            variant: "error",
            text: messages.inbound.scanCameraUnsupported,
          });
          stopCamera();
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      stopCamera();
    };
  }, [cameraOpen, messages.inbound.scanCameraUnsupported, stopCamera, submitCode]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitCode(code);
  }

  return (
    <div className="space-y-2.5">
      {label ? (
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
      ) : null}

      <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:flex-1">
          <ScanBarcode className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <Input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={messages.inbound.scanPlaceholder}
            className="pl-9 font-mono text-xs"
            disabled={busy}
          />
        </div>
        <Button type="submit" size="sm" disabled={busy || !code.trim()}>
          {messages.inbound.scanButton}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => (cameraOpen ? stopCamera() : setCameraOpen(true))}
        >
          {cameraOpen ? (
            <>
              <CameraOff className="mr-1.5 h-4 w-4" />
              {messages.inbound.scanCameraClose}
            </>
          ) : (
            <>
              <Camera className="mr-1.5 h-4 w-4" />
              {messages.inbound.scanCameraOpen}
            </>
          )}
        </Button>
      </form>

      {cameraOpen ? (
        <div className="overflow-hidden rounded-lg border border-border bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            className="max-h-56 w-full object-cover"
          />
        </div>
      ) : null}

      {feedback ? (
        <Alert variant={feedback.variant}>{feedback.text}</Alert>
      ) : null}
    </div>
  );
}
