import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readUserLocalCache,
  writeUserLocalCache,
} from "./page-cache";

describe("offline page-cache helpers", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("detects offline browser state from navigator.onLine", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(isBrowserOffline()).toBe(true);
    expect(isOfflineNetworkError(new Error("any"))).toBe(true);

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    expect(isBrowserOffline()).toBe(false);
    expect(isOfflineNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isOfflineNetworkError({ message: "permission denied", code: "42501" })).toBe(false);
  });

  it("formats clear Arabic offline action messages", () => {
    expect(offlineActionMessage("حفظ الإعدادات")).toBe(
      "حفظ الإعدادات يتطلب الاتصال بالإنترنت. حاول مجدداً عند عودة الشبكة.",
    );
  });

  it("isolates localStorage cache strictly per userId", () => {
    writeUserLocalCache("user-a", "settings", { theme: "dark" });
    writeUserLocalCache("user-b", "settings", { theme: "light" });

    expect(readUserLocalCache<{ theme: string }>("user-a", "settings")).toEqual({ theme: "dark" });
    expect(readUserLocalCache<{ theme: string }>("user-b", "settings")).toEqual({ theme: "light" });
    expect(readUserLocalCache<{ theme: string }>(null, "settings")).toBeNull();
    expect(readUserLocalCache<{ theme: string }>(undefined, "settings")).toBeNull();
  });

  it("returns null safely when cached JSON is corrupted", () => {
    localStorage.setItem("erp.offline.user-a.broken", "{not-json");
    expect(readUserLocalCache("user-a", "broken")).toBeNull();
  });
});
