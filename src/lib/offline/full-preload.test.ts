import { afterEach, describe, expect, it } from "vitest";
import {
  PRELOAD_VERSION,
  clearPreloadMarker,
  hasCompletedPreload,
  markPreloadCompleted,
  preloadStatusKey,
  readPreloadStatus,
  resolvePreloadPaths,
} from "./full-preload";

afterEach(() => {
  localStorage.clear();
});

describe("full offline preload helpers", () => {
  it("tracks completion markers per user and clears cleanly on logout wipe", () => {
    expect(hasCompletedPreload("user-a")).toBe(false);
    markPreloadCompleted("user-a", { routesCount: 40, shellsCount: 40, snapshotsCount: 12 });
    expect(hasCompletedPreload("user-a")).toBe(true);
    expect(hasCompletedPreload("user-b")).toBe(false);
    expect(readPreloadStatus("user-a")).toMatchObject({
      version: PRELOAD_VERSION,
      routesCount: 40,
      shellsCount: 40,
      snapshotsCount: 12,
    });

    clearPreloadMarker("user-a");
    expect(hasCompletedPreload("user-a")).toBe(false);
  });

  it("ignores malformed or outdated preload markers", () => {
    localStorage.setItem(preloadStatusKey("user-a"), "not-json");
    expect(readPreloadStatus("user-a")).toBeNull();
    localStorage.setItem(
      preloadStatusKey("user-a"),
      JSON.stringify({ version: "old-v0", completedAt: Date.now() }),
    );
    expect(hasCompletedPreload("user-a")).toBe(false);
  });

  it("filters unique route pathnames by page permission and admin rules", () => {
    const paths = resolvePreloadPaths(
      [
        "/",
        "/login",
        "/sales/pos?view=pos",
        "/sales/pos",
        "/backup",
        "/accounting/accounts",
        "/sections/sales",
      ],
      (key) => key !== "accounting",
      false,
    );
    expect(paths).toContain("/");
    expect(paths).toContain("/sales/pos");
    expect(paths).toContain("/sections/sales");
    expect(paths).not.toContain("/login");
    expect(paths).not.toContain("/backup");
    expect(paths).not.toContain("/accounting/accounts");
  });
});
