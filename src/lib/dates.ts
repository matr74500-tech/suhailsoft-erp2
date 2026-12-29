import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type SystemTimezone = Tables<"system_timezone">;

const NUMBERING = { numberingSystem: "latn" } as const;

let cached: SystemTimezone | null | undefined;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;

function emitSystemTimezone() {
  for (const listener of listeners) listener();
}

export function setSystemTimezone(next: SystemTimezone | null) {
  cached = next;
  emitSystemTimezone();
}

export async function loadSystemTimezoneSetting(): Promise<SystemTimezone | null> {
  inflight ??= (async () => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) return;
      const { data, error } = await supabase
        .from("system_timezone")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (!error) cached = data ?? null;
    } catch {
      // Keep the last known setting if the network or client is unavailable.
    }
    emitSystemTimezone();
  })().finally(() => {
    inflight = null;
  });
  await inflight;
  return cached ?? null;
}

export function subscribeSystemTimezone(listener: () => void) {
  listeners.add(listener);
  if (cached === undefined) void loadSystemTimezoneSetting();
  return () => {
    listeners.delete(listener);
  };
}

/** Reactive system timezone/date-format settings (loaded once, shared app-wide). */
export function useSystemTimezone(): SystemTimezone | null {
  return useSyncExternalStore(
    subscribeSystemTimezone,
    () => cached ?? null,
    () => null,
  );
}

export async function loadSystemTimezone(): Promise<SystemTimezone | null> {
  return loadSystemTimezoneSetting();
}

/** Timezone actually used for display/business dates (auto-detect wins when enabled). */
export function effectiveTimezone(setting?: SystemTimezone | null | undefined): string | undefined {
  if (typeof window !== "undefined" && setting?.auto_detect) {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) return detected;
    } catch {
      // Invalid/unknown timezone: fall back to the stored setting.
    }
  }
  return setting?.timezone || undefined;
}

type Parts = Record<string, string>;

function partsOf(value: Date, timezone?: string): Parts {
  return Object.fromEntries(
    new Intl.DateTimeFormat("ar-EG", {
      timeZone: timezone || undefined,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...NUMBERING,
    })
      .formatToParts(value)
      .map((part) => [part.type, part.value]),
  );
}

function formatDateValue(p: Parts, format: string | null): string {
  const day = p["day"] ?? "00";
  const month = p["month"] ?? "00";
  const year = p["year"] ?? "0000";
  if (format === "MM/DD/YYYY") return `${month}/${day}/${year}`;
  if (format === "YYYY-MM-DD") return `${year}-${month}-${day}`;
  return `${day}/${month}/${year}`;
}

function partsTime(value: Date, use24h: boolean, timezone?: string): Parts {
  return Object.fromEntries(
    new Intl.DateTimeFormat("ar-EG", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: !use24h,
      ...NUMBERING,
    })
      .formatToParts(value)
      .map((part) => [part.type, part.value]),
  );
}

export function formatSystemDate(
  value: Date | string | null,
  setting: SystemTimezone | null,
  mode: "date" | "datetime" = "datetime",
): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const timezone = effectiveTimezone(setting);
  const d = partsOf(date, timezone);
  if (mode === "date") return formatDateValue(d, setting?.date_format ?? "DD/MM/YYYY");
  const use24h =
    setting?.use_24h_format ?? !["hh:mm A", "12h"].includes(setting?.time_format ?? "");
  const t = partsTime(date, use24h, timezone);
  const time = use24h
    ? `${t["hour"] ?? "00"}:${t["minute"] ?? "00"}`
    : `${t["hour"] ?? "00"}:${t["minute"] ?? "00"} ${t["dayPeriod"] ?? ""}`.trim();
  return `${formatDateValue(d, setting?.date_format ?? "DD/MM/YYYY")} ${time}`;
}

/** Business date (YYYY-MM-DD) in the system timezone, not the UTC date. */
export function todayISO(setting?: SystemTimezone | null): string {
  const p = partsOf(new Date(), effectiveTimezone(setting));
  return `${p["year"]}-${p["month"]}-${p["day"]}`;
}

/** Converts an instant to a YYYY-MM-DD calendar date in the system timezone. */
export function toDateOnly(
  value: Date | string | null | undefined,
  setting?: SystemTimezone | null,
): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const p = partsOf(date, effectiveTimezone(setting));
  return `${p["year"]}-${p["month"]}-${p["day"]}`;
}

/** Date-only arithmetic on YYYY-MM-DD values (DST-safe: pure calendar math). */
export function addDaysISO(base: string, days: number): string {
  const [year, month, day] = base.split("-").map(Number);
  if (!year || !month || !day) return base;
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`;
}

/**
 * Date state initialized to the current business date, corrected once the
 * system timezone settings arrive (they load asynchronously after boot).
 */
export function useDefaultTodayDate(): [string, (value: string) => void] {
  const setting = useSystemTimezone();
  const [value, setValue] = useState(() => todayISO(setting));
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current || !setting) return;
    initialized.current = true;
    setValue(todayISO(setting));
  }, [setting]);

  return [value, setValue];
}

/** Keeps the shared setting fresh across tabs/users and subscribes components. */
export function SystemTimezoneBootstrap() {
  useSystemTimezone();
  useEffect(() => {
    const channel = supabase
      .channel("system-timezone-global")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "system_timezone" },
        () => void loadSystemTimezoneSetting(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  return null;
}
