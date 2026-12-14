import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "./auth";
import { useAuth } from "@/lib/use-auth";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getPrivateSnapshot: vi.fn(),
  authEvent: null as null | ((event: string, value: unknown) => void),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: (callback: (event: string, value: unknown) => void) => {
        mocks.authEvent = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  },
}));
vi.mock("@/lib/offline/inventory-cache", () => ({
  wipeInventoryCache: vi.fn(),
  savePrivateSnapshot: vi.fn(),
  getPrivateSnapshot: mocks.getPrivateSnapshot,
}));

function SessionStatus() {
  const { loading, session } = useAuth();
  return <output>{loading ? "pending" : session ? "signed-in" : "signed-out"}</output>;
}

describe("Auth session initialization", () => {
  it("does not report signed out before the initial session lookup resolves", async () => {
    let finish: ((value: { data: { session: null } }) => void) | undefined;
    mocks.getSession.mockReturnValue(
      new Promise<{ data: { session: null } }>((resolve) => {
        finish = resolve;
      }),
    );
    render(
      <AuthProvider>
        <SessionStatus />
      </AuthProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("pending");
    const resolveSession = finish;
    if (!resolveSession) throw new Error("Session lookup was not started");
    await act(async () => resolveSession({ data: { session: null } }));
    expect(screen.getByRole("status")).toHaveTextContent("signed-out");
  });
});

it("enables only the same account's verified offline permissions", async () => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  mocks.getSession.mockResolvedValue({
    data: { session: { user: { id: "offline-user" } } },
  });
  mocks.getPrivateSnapshot.mockResolvedValue({
    roles: ["cashier"],
    username: "cashier",
    permissions: { pages: ["sales"], actions: [], fields: [] },
    savedAt: Date.now(),
  });
  render(
    <AuthProvider>
      <AccessStatus />
    </AuthProvider>,
  );
  expect(await screen.findByText("sales:true admin:false post:false")).toBeInTheDocument();
  expect(mocks.getPrivateSnapshot).toHaveBeenCalledWith("offline-user", "verified-access-v1");
});

it("denies access for expired offline permissions", async () => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  mocks.getSession.mockResolvedValue({
    data: { session: { user: { id: "offline-user" } } },
  });
  mocks.getPrivateSnapshot.mockResolvedValue({
    roles: ["admin"],
    username: null,
    permissions: null,
    savedAt: Date.now() - 25 * 60 * 60 * 1000,
  });
  render(
    <AuthProvider>
      <AccessStatus />
    </AuthProvider>,
  );
  expect(await screen.findByText("sales:false admin:false post:false")).toBeInTheDocument();
});

it("does not reload permissions or show the loading screen when a token refreshes", async () => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  const user = { id: "same-user" };
  mocks.getSession.mockResolvedValue({ data: { session: { user, access_token: "first" } } });
  mocks.getPrivateSnapshot.mockResolvedValue({
    roles: ["cashier"],
    username: "cashier",
    permissions: { pages: ["sales"], actions: [], fields: [] },
    savedAt: Date.now(),
  });
  render(
    <AuthProvider>
      <AccessStatus />
    </AuthProvider>,
  );
  await screen.findByText("sales:true admin:false post:false");
  act(() => mocks.authEvent?.("TOKEN_REFRESHED", { user, access_token: "next" }));
  expect(screen.getByText("sales:true admin:false post:false")).toBeInTheDocument();
  expect(mocks.getPrivateSnapshot).toHaveBeenCalledTimes(1);
});

function AccessStatus() {
  const { loading, canPage, can, canAction } = useAuth();
  return (
    <output>
      {loading
        ? "pending"
        : `sales:${canPage("sales")} admin:${can("admin")} post:${canAction("sales.post")}`}
    </output>
  );
}
