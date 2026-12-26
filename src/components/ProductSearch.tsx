"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Search, X, ChevronDown, ChevronUp, Barcode, Tag } from "lucide-react";
import { cn } from "@/lib/utils";
import { searchProducts, highlightMatchParts } from "@/lib/arabic";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface Product {
  id: string;
  name: string;
  code?: string | null;
  barcode?: string | null;
  custom_barcode?: string | null;
  price: number;
  warehouse_id?: string | null;
  attributes?: Record<string, unknown>;
}

interface ProductSearchProps {
  products: Product[];
  onSelect: (product: Product) => void;
  warehouseId?: string;
  minStock?: number;
  showStock?: boolean;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  maxResults?: number;
  queryValue?: string;
  onQueryChange?: (value: string) => void;
}

export function ProductSearch({
  products,
  onSelect,
  warehouseId,
  minStock = 1,
  showStock = true,
  placeholder = "اكتب للبحث...",
  className,
  autoFocus = false,
  maxResults = 20,
  queryValue,
  onQueryChange,
}: ProductSearchProps) {
  const [localQuery, setLocalQuery] = useState("");
  const query = queryValue ?? localQuery;
  const setQuery = useCallback(
    (value: string) => {
      if (onQueryChange) onQueryChange(value);
      else setLocalQuery(value);
    },
    [onQueryChange],
  );
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const results = useMemo(
    () =>
      searchProducts(products, query, {
        limit: maxResults,
        ...(warehouseId === undefined ? {} : { warehouseId }),
        minStock,
      }),
    [products, query, warehouseId, minStock, maxResults],
  );

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (inputRef.current && !inputRef.current.contains(e.target as Node)) {
        if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
          setIsOpen(false);
          setHighlightedIndex(-1);
        }
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!isOpen) {
        if (e.key === "ArrowDown" || e.key === "Enter") {
          e.preventDefault();
          setIsOpen(true);
          setHighlightedIndex(0);
        }
        return;
      }

      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          setHighlightedIndex((prev) => Math.min(prev + 1, results.length - 1));
          break;
        case "ArrowUp":
          e.preventDefault();
          setHighlightedIndex((prev) => Math.max(prev - 1, -1));
          break;
        case "Enter":
          e.preventDefault();
          if (highlightedIndex >= 0 && results[highlightedIndex]) {
            onSelect(results[highlightedIndex].product);
            setQuery("");
            setIsOpen(false);
            setHighlightedIndex(-1);
            inputRef.current?.blur();
          }
          break;
        case "Escape":
          e.preventDefault();
          setIsOpen(false);
          setHighlightedIndex(-1);
          inputRef.current?.blur();
          break;
      }
    },
    [isOpen, results, highlightedIndex, onSelect, setQuery],
  );

  const handleSelect = (product: Product) => {
    onSelect(product);
    setQuery("");
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.blur();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    setIsOpen(true);
    setHighlightedIndex(0);
  };

  const handleClear = () => {
    setQuery("");
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const getMatchTypeLabel = (type: string) => {
    switch (type) {
      case "exact":
        return "مطابقة تامة";
      case "prefix":
        return "بداية الاسم";
      case "word-start":
        return "بداية كلمة";
      case "contains":
        return "يحتوي على";
      default:
        return "";
    }
  };

  const getMatchTypeColor = (type: string) => {
    switch (type) {
      case "exact":
        return "bg-success-soft text-success";
      case "prefix":
        return "bg-info-soft text-info";
      case "word-start":
        return "bg-secondary text-secondary-foreground";
      case "contains":
        return "bg-muted text-muted-foreground";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  const dropdownContent = isOpen && query && (
    <div
      ref={dropdownRef}
      className="absolute top-full inset-x-0 mt-1.5 z-50 bg-popover text-popover-foreground border border-primary/25 shadow-xl rounded-lg overflow-hidden w-full"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-2.5 py-1 text-[11px] text-muted-foreground">
        <span>نتائج البحث</span>
        <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-secondary-foreground tabular-nums">
          {results.length}
        </span>
      </div>
      {results.length === 0 ? (
        <div className="p-4 text-center text-xs text-muted-foreground">
          لا توجد أصناف مطابقة لـ "{query}"
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto divide-y divide-border/50 p-1">
          {results.map((result, index) => {
            const stockValue = Number(result.product.attributes?.["stock"] ?? 0);
            const highlighted = highlightedIndex === index;
            return (
              <Button
                key={result.product.id}
                variant={highlighted ? "default" : "ghost"}
                className={cn(
                  "h-auto w-full justify-start gap-3 rounded-md px-2.5 py-2 text-start transition-colors",
                  highlighted ? "bg-primary text-primary-foreground" : "hover:bg-primary/5",
                )}
                onClick={() => handleSelect(result.product)}
                onMouseEnter={() => setHighlightedIndex(index)}
              >
                <div className="flex-1 text-start min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {highlightMatchParts(result.product.name, query).map((part, partIdx) =>
                      part.match ? (
                        <mark
                          key={partIdx}
                          className={cn(
                            "rounded px-0.5 text-inherit",
                            highlighted ? "bg-warning/40" : "bg-warning/30",
                          )}
                        >
                          {part.text}
                        </mark>
                      ) : (
                        <span key={partIdx}>{part.text}</span>
                      ),
                    )}
                  </div>
                  <div
                    className={cn(
                      "flex flex-wrap items-center gap-1.5 mt-1 text-[11px]",
                      highlighted ? "text-primary-foreground/80" : "text-muted-foreground",
                    )}
                  >
                    {result.product.code && (
                      <span className="flex items-center gap-1 tabular-nums">
                        <Barcode className="h-3 w-3 shrink-0" />
                        {result.product.code}
                      </span>
                    )}
                    {result.product.barcode && (
                      <span className="flex items-center gap-1 tabular-nums">
                        <Tag className="h-3 w-3 shrink-0" />
                        {result.product.barcode}
                      </span>
                    )}
                    <Badge
                      variant="secondary"
                      className={cn(
                        "rounded px-1.5 py-0 text-[10px] font-medium",
                        highlighted
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : getMatchTypeColor(result.matchType),
                      )}
                    >
                      {getMatchTypeLabel(result.matchType)}
                    </Badge>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    dir="ltr"
                    className={cn(
                      "text-xs font-bold tabular-nums",
                      highlighted ? "text-primary-foreground" : "text-primary",
                    )}
                  >
                    {result.product.price.toLocaleString("ar-EG", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                  {showStock && (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0 text-[10px] font-medium tabular-nums",
                        highlighted
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : stockValue > 0
                            ? "bg-success-soft text-success"
                            : "bg-danger-soft text-destructive",
                      )}
                    >
                      مخزن: {stockValue}
                    </span>
                  )}
                </div>
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className={cn("relative w-full", className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 size-4 text-primary" />
        <Input
          ref={inputRef}
          placeholder={placeholder}
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => query && setIsOpen(true)}
          className={cn(
            "h-9 border-primary/35 bg-card ps-9 text-xs shadow-2xs transition-colors placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20",
            query ? "pe-24" : isOpen ? "pe-9" : "",
          )}
        />
        {(query || isOpen) && (
          <div className="absolute end-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            {query && (
              <span
                className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-secondary-foreground tabular-nums"
                aria-hidden="true"
              >
                {results.length}
              </span>
            )}
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 rounded-md text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                aria-label="مسح البحث"
                title="مسح البحث"
                onClick={handleClear}
              >
                <X className="size-3.5" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 rounded-md text-primary hover:bg-primary/10 hover:text-primary"
              aria-label={isOpen ? "إغلاق النتائج" : "عرض النتائج"}
              title={isOpen ? "إغلاق النتائج" : "عرض النتائج"}
              onClick={() => setIsOpen(!isOpen)}
            >
              {isOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </Button>
          </div>
        )}
      </div>

      {dropdownContent}
    </div>
  );
}
