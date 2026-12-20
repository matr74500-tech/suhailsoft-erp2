import { useEffect, useRef, useState } from "react";
import { ScanLine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/lib/utils";

export function BarcodeScanner({
  onDetected,
  focusAfterScan,
}: {
  onDetected: (code: string) => void | boolean;
  focusAfterScan?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef(`scanner-${Math.random().toString(36).slice(2)}`);
  const onDetectedRef = useRef(onDetected);
  const focusAfterScanRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;
    type Scanner = {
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
    };
    let scanner: Scanner | null = null;
    let cancelled = false;
    setError(null);

    async function stopScanner(s: Scanner) {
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
        const { Html5Qrcode } = await import("html5-qrcode");
        await new Promise((r) => setTimeout(r, 50));
        if (cancelled) return;
        const s = new Html5Qrcode(idRef.current) as unknown as Scanner;
        scanner = s;
        await s.start(
          { facingMode: "environment" },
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
            focusAfterScanRef.current = onDetectedRef.current(code) === true;
            setOpen(false);
          },
          () => {},
        );
        if (cancelled) await stopScanner(s);
      } catch (e) {
        if (cancelled) return;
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
      if (scanner) void stopScanner(scanner);
      scanner = null;
    };
  }, [open]);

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
          <div id={idRef.current} className="overflow-hidden rounded-lg bg-muted min-h-64" />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button variant="outline" onClick={() => setOpen(false)}>
            <X className="size-4" /> إغلاق
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
