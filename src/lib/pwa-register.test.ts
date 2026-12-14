import { afterEach, describe, expect, it, vi } from "vitest";
import { registerServiceWorker } from "./pwa-register";

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("service worker registration", () => {
  it("registers after the page has already finished loading", async () => {
    window.history.replaceState(null, "", "/sales/quick?view=list");
    vi.stubEnv("PROD", true);
    vi.spyOn(document, "readyState", "get").mockReturnValue("complete");
    const register = vi.fn().mockResolvedValue({ scope: "http://localhost/" });
    const cache = {
      match: vi.fn().mockResolvedValue(undefined),
      put: vi.fn().mockResolvedValue(undefined),
    };
    const shell = new Response("<html></html>", { headers: { "content-type": "text/html" } });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation((path: string) =>
          path === "/sales/quick?view=pos"
            ? Promise.resolve(new Response("denied", { status: 403 }))
            : Promise.resolve(shell),
        ),
    );
    vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue(cache) });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
    registerServiceWorker();
    await vi.waitFor(() => expect(cache.put).toHaveBeenCalledWith("/sales/quick?view=list", shell));
    expect(cache.put).toHaveBeenCalledWith("/sales/pos?view=pos", shell);
    expect(cache.put).toHaveBeenCalledWith("/sales/invoice?view=invoice", shell);
    expect(cache.put).toHaveBeenCalledWith("/purchases", shell);
    expect(cache.put).toHaveBeenCalledWith("/stocktake", shell);
    expect(cache.put).toHaveBeenCalledWith("/transfers", shell);
    expect(cache.put).toHaveBeenCalledWith("/customers", shell);
    expect(cache.put).toHaveBeenCalledWith("/suppliers", shell);
    expect(cache.put).toHaveBeenCalledWith("/labels", shell);
    expect(cache.put).not.toHaveBeenCalledWith("/sales/quick?view=pos", expect.anything());
    expect(register).toHaveBeenCalledWith("/sw.js?v=2", { scope: "/", updateViaCache: "none" });
  });

  it("registers once when the load event occurs later", async () => {
    vi.stubEnv("PROD", true);
    vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const register = vi.fn().mockResolvedValue({ scope: "http://localhost/" });
    vi.stubGlobal("caches", {
      open: vi.fn().mockResolvedValue({ match: vi.fn().mockResolvedValue(true) }),
    });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
    registerServiceWorker();
    expect(register).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("load"));
    window.dispatchEvent(new Event("load"));
    await vi.waitFor(() => expect(register).toHaveBeenCalledTimes(1));
  });

  it("unregisters only this app's worker when offline support is disabled", async () => {
    vi.stubEnv("PROD", true);
    vi.spyOn(document, "readyState", "get").mockReturnValue("complete");
    window.history.replaceState(null, "", "/?sw=off");
    const unregister = vi.fn().mockResolvedValue(true);
    const otherUnregister = vi.fn();
    const getRegistrations = vi.fn().mockResolvedValue([
      { active: { scriptURL: new URL("/sw.js?v=2", window.location.origin).href }, unregister },
      {
        active: { scriptURL: new URL("/other.js", window.location.origin).href },
        unregister: otherUnregister,
      },
    ]);
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistrations },
    });
    registerServiceWorker();
    await vi.waitFor(() => expect(unregister).toHaveBeenCalledTimes(1));
    expect(otherUnregister).not.toHaveBeenCalled();
  });
});
