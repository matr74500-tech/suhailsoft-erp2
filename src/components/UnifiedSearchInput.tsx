import { useState, useRef, useEffect, useMemo, type KeyboardEvent, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { catalogMatcher } from "@/lib/catalog-search";
import { resolveUnifiedProductQuery, type UnifiedSearchSource } from "@/lib/unified-search";
import type { Product } from "@/hooks/use-inventory";
import { cn } from "@/lib/utils";

interface UnifiedSearchInputProps {
  id?: string;
  ariaLabel?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (val: string) => void;
  onEnterOrSelect?: (product?: Product, query?: string) => boolean | void;
  onScanDetected?: (code: string) => boolean | void;
  focusAfterScan?: () => void;
  placeholder?: string;
  products: Product[];
  onSelectProduct: (p: Product, meta?: { source: UnifiedSearchSource }) => boolean | void;
  showSuggestions?: boolean;
  resultCount?: number;
  autoFocus?: boolean;
  className?: string;
}

export function UnifiedSearchInput({
  id,
  ariaLabel,
  inputRef: externalRef,
  value,
  onChange,
  onEnterOrSelect,
  onScanDetected,
  focusAfterScan,
  placeholder = "ابحث بالاسم، الكود، أو امسح الباركود…",
  products,
  onSelectProduct,
  showSuggestions = true,
  resultCount,
  autoFocus = false,
  className,
}: UnifiedSearchInputProps) {
  const [isOpenSuggestions, setIsOpenSuggestions] = useState(false);
  const internalRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef ?? internalRef;
  const containerRef = useRef<HTMLDivElement>(null);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    if (!isOpenSuggestions || !showSuggestions) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpenSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpenSuggestions, showSuggestions]);

  // Unified Arabic-normalized + code/barcode suggestions
  const suggestions = useMemo(() => {
    if (!showSuggestions) return [];
    const q = value.trim();
    if (!q) return [];
    return products.filter(catalogMatcher(products, q)).slice(0, 8);
  }, [value, products, showSuggestions]);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setIsOpenSuggestions(false);
      return;
    }
    if (e.key !== "Enter" || e.repeat || e.nativeEvent.isComposing) return;

    const resolution = resolveUnifiedProductQuery(products, value);
    if (!resolution.query) return;
    e.preventDefault();

    if (resolution.kind === "code" && resolution.product) {
      if (onScanDetected) {
        const shouldFocus = onScanDetected(resolution.query);
        onChange("");
        setIsOpenSuggestions(false);
        if (shouldFocus && focusAfterScan) {
          requestAnimationFrame(() => focusAfterScan());
        }
        return;
      }
      onSelectProduct(resolution.product, { source: "enter" });
      onChange("");
      setIsOpenSuggestions(false);
      return;
    }

    if (resolution.kind === "single" && resolution.product) {
      const ok = onSelectProduct(resolution.product, { source: "enter" });
      if (ok !== false) {
        onChange("");
        setIsOpenSuggestions(false);
      }
      return;
    }

    if (resolution.kind === "multiple") {
      onEnterOrSelect?.(undefined, resolution.query);
      return;
    }

    // No match found
    if (onScanDetected) {
      onScanDetected(resolution.query);
      onChange("");
    } else if (onEnterOrSelect) {
      onEnterOrSelect(undefined, resolution.query);
      onChange("");
    }
    setIsOpenSuggestions(false);
  };

  const handleCameraDetected = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return false;
    setIsOpenSuggestions(false);

    if (onScanDetected) {
      const result = onScanDetected(code);
      if (result !== false) {
        onChange("");
      }
      return result === true;
    }

    const resolution = resolveUnifiedProductQuery(products, code);
    if (resolution.product) {
      const ok = onSelectProduct(resolution.product, { source: "camera" });
      if (ok !== false) {
        onChange("");
        return true;
      }
      return false;
    }
    onEnterOrSelect?.(undefined, code);
    return false;
  };

  const hasCount = typeof resultCount === "number" && value.trim().length > 0;

  return (
    <div ref={containerRef} className={cn("relative flex items-center gap-1.5", className)}>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-primary" />
        <Input
          id={id}
          ref={inputRef}
          type="text"
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => {
            onChange(e.target.value);
            if (showSuggestions) setIsOpenSuggestions(true);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (showSuggestions && value.trim()) setIsOpenSuggestions(true);
          }}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className={cn(
            "h-9 border-primary/35 bg-card ps-9 text-xs shadow-2xs transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20",
            value ? (hasCount ? "pe-16" : "pe-9") : "pe-3",
          )}
        />

        {value && (
          <div className="absolute end-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
            {hasCount && (
              <span
                className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-secondary-foreground tabular-nums"
                aria-hidden="true"
              >
                {resultCount}
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => {
                onChange("");
                setIsOpenSuggestions(false);
                inputRef.current?.focus();
              }}
              className="size-7 rounded-md text-muted-foreground hover:bg-danger-soft hover:text-destructive"
              aria-label="مسح البحث"
              title="مسح البحث"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        )}

        {/* Real-time Suggestions Dropdown */}
        {showSuggestions && isOpenSuggestions && value.trim() && suggestions.length > 0 && (
          <div
            role="listbox"
            className="absolute z-30 mt-1 w-full rounded-lg border bg-popover shadow-xl divide-y max-h-72 overflow-y-auto"
          >
            {suggestions.map((p) => (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={false}
                className="w-full text-start p-2.5 hover:bg-accent text-xs flex items-center justify-between transition-colors"
                onClick={() => {
                  const ok = onSelectProduct(p, { source: "suggestion" });
                  if (ok !== false) {
                    onChange("");
                  }
                  setIsOpenSuggestions(false);
                }}
              >
                <div className="min-w-0">
                  <div className="truncate font-bold text-foreground">{p.name}</div>
                  <div className="text-[10px] text-muted-foreground font-mono" dir="ltr">
                    {p.code || p.barcode || p.custom_barcode || "—"}
                  </div>
                </div>
                <div
                  className="shrink-0 ps-2 text-primary font-bold text-xs tabular-nums"
                  dir="ltr"
                >
                  {p.price}
                </div>
              </button>
            ))}
          </div>
        )}

        {showSuggestions && isOpenSuggestions && value.trim() && suggestions.length === 0 && (
          <div className="absolute z-30 mt-1 w-full rounded-lg border bg-popover p-3 text-xs shadow-xl text-center text-muted-foreground">
            لم يتم العثور على صنف مطابق لـ «{value.trim()}»
          </div>
        )}
      </div>

      {/* Single Camera Barcode Scanner feeding into the same unified handler */}
      <BarcodeScanner
        onDetected={handleCameraDetected}
        {...(focusAfterScan ? { focusAfterScan } : {})}
      />
    </div>
  );
}
