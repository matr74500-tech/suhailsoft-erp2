import { useEffect, useRef, useState } from "react";
import {
  Flashlight,
  FlashlightOff,
  Loader2,
  RotateCcw,
  ScanLine,
  SwitchCamera,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/lib/utils";

type ScannerInstance = {
  start: (
    camera: { facingMode: string },
    config: {
      fps: number;
      qrbox: (width: number, height: number) => { width: number; height: number };
    },
    onDecode: (text: string) => void,
    onError: () => void,
  ) => Promise<unknown>;
  stop: () => Promise<void>;
  clear: () => void;
  isScanning: boolean;
  getRunningTrackCameraCapabilities?: () => {
    torchFeature?: () => {
      isSupported?: () => boolean;
      apply?: (value: boolean) => Promise<void>;
    };
  };
  applyVideoConstraints?: (constraints: Record<string, unknown>) => Promise<void>;
};

export function BarcodeScanner({
  onDetected,
  focusAfterScan,
}: {
  onDetected: (code: string) => void | boolean;
  focusAfterScan?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [retryCount, setRetryCount] = useState(0);
  const [starting, setStarting] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef(`scanner-${Math.random().toString(36).slice(2)}`);
  const scannerRef = useRef<ScannerInstance | null>(null);
  const onDetectedRef = useRef(onDetected);
  const focusAfterScanRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;
    let scanner: ScannerInstance | null = null;
    let cancelled = false;
    setError(null);
    setStarting(true);
    setTorchSupported(false);
    setTorchOn(false);

    async function stopScanner(s: ScannerInstance) {
      try {
        if (s.isScanning) await s.stop();
      } catch {
        // scanner already stopped or never started
      }
      try {
        s.clear();
      } catch {
        // scanner already cleared
      }
    }

    (async () => {
      try {
        if (
          typeof window !== "undefined" &&
          window.isSecureContext === false &&
          !["localhost", "127.0.0.1"].includes(window.location.hostname)
        ) {
          setError("تشغيل الكاميرا يتطلب فتح النظام عبر اتصال آمن (HTTPS).");
          setStarting(false);
          return;
        }
        const { Html5Qrcode } = await import("html5-qrcode");
        await new Promise((r) => setTimeout(r, 50));
        if (cancelled) return;
        const s = new Html5Qrcode(idRef.current) as unknown as ScannerInstance;
        scanner = s;
        scannerRef.current = s;
        await s.start(
          { facingMode },
          {
            fps: 10,
            qrbox: (width, height) => ({
              width: Math.min(260, Math.floor(width * 0.85)),
              height: Math.min(140, Math.floor(height * 0.6)),
            }),
          },
          (text) => {
            if (cancelled) return;
            const code = text.trim();
            if (!code) return;
            const now = Date.now();
            if (lastScanRef.current?.code === code && now - lastScanRef.current.at < 1000) return;
            lastScanRef.current = { code, at: now };
            try {
              navigator.vibrate?.(40);
            } catch {
              // ignore unsupported vibration API
            }
            focusAfterScanRef.current = onDetectedRef.current(code) === true;
            setOpen(false);
          },
          () => {},
        );
        if (cancelled) {
          await stopScanner(s);
          return;
        }
        try {
          const capabilities = s.getRunningTrackCameraCapabilities?.();
          setTorchSupported(Boolean(capabilities?.torchFeature?.().isSupported?.()));
        } catch {
          setTorchSupported(false);
        }
        setStarting(false);
      } catch (e) {
        if (cancelled) return;
        setStarting(false);
        const name = e instanceof Error ? e.name : "";
        const message = errorMessage(e);
        const denied =
          name === "NotAllowedError" || /NotAllowedError|denied|Permission/i.test(message);
        setError(
          denied
            ? "تم رفض إذن الكاميرا. الرجاء السماح بالوصول للكاميرا من إعدادات المتصفح ثم إعادة المحاولة."
            : "تعذر تشغيل الكاميرا. الرجاء السماح بالوصول للكاميرا، والتأكد من عدم استخدامها من تطبيق آخر.",
        );
      }
    })();
    return () => {
      cancelled = true;
      scannerRef.current = null;
      if (scanner) void stopScanner(scanner);
      scanner = null;
    };
  }, [open, facingMode, retryCount]);

  async function toggleTorch() {
    const s = scannerRef.current;
    if (!s || !torchSupported) return;
    const next = !torchOn;
    try {
      const torch = s.getRunningTrackCameraCapabilities?.().torchFeature?.();
      if (torch?.apply) {
        await torch.apply(next);
        setTorchOn(next);
        return;
      }
      if (s.applyVideoConstraints) {
        await s.applyVideoConstraints({ advanced: [{ torch: next }] });
        setTorchOn(next);
      }
    } catch {
      setTorchSupported(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="shrink-0 whitespace-nowrap"
        onClick={() => setOpen(true)}
        aria-label="مسح الباركود"
      >
        <ScanLine className="size-5" /> مسح بالكاميرا
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          dir="rtl"
          onCloseAutoFocus={(event) => {
            if (focusAfterScanRef.current && focusAfterScan) {
              event.preventDefault();
              focusAfterScan();
            }
            focusAfterScanRef.current = false;
          }}
        >
          <DialogHeader>
            <DialogTitle>وجّه الكاميرا نحو الباركود</DialogTitle>
          </DialogHeader>
          <div className="relative overflow-hidden rounded-lg bg-muted min-h-64">
            <div id={idRef.current} className="min-h-64 w-full" />
            {starting && !error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted/85 text-sm text-muted-foreground">
                <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
                <span>جارٍ تشغيل الكاميرا…</span>
              </div>
            )}
          </div>
          {error && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3"
            >
              <p className="text-sm text-destructive">{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setRetryCount((n) => n + 1)}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                إعادة المحاولة
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setFacingMode((mode) => (mode === "environment" ? "user" : "environment"))
                }
              >
                <SwitchCamera className="size-4" aria-hidden="true" />
                {facingMode === "environment" ? "الكاميرا الأمامية" : "الكاميرا الخلفية"}
              </Button>
              {torchSupported && (
                <Button
                  type="button"
                  variant={torchOn ? "default" : "outline"}
                  size="sm"
                  onClick={() => void toggleTorch()}
                  aria-pressed={torchOn}
                >
                  {torchOn ? (
                    <FlashlightOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Flashlight className="size-4" aria-hidden="true" />
                  )}
                  {torchOn ? "إطفاء الإضاءة" : "تشغيل الإضاءة"}
                </Button>
              )}
            </div>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              <X className="size-4" /> إغلاق
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
