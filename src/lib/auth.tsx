import { useEffect, useState, type ReactNode } from "react";
import { Ctx } from "./auth-context";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { isPermitted, type PermissionSet } from "@/lib/permissions";
import {
  ACCESS_CACHE_KEY,
  validOfflineAccess,
  type AccessSnapshot,
} from "@/lib/offline/auth-snapshot";
import {
  getPrivateSnapshot,
  savePrivateSnapshot,
  wipeInventoryCache,
} from "@/lib/offline/inventory-cache";
import { clearPreloadMarker } from "@/lib/offline/full-preload";
import { clearUserAttachments } from "@/lib/document-attachments";
import { prepareRpcPermissions } from "@/lib/offline/rpc-queue";

export type Role = "admin" | "storekeeper" | "cashier";

export type AuthState = {
  session: Session | null;
  loading: boolean;
  username: string | null;
  roles: Role[];
  can: (...r: Role[]) => boolean;
  canPage: (key: string) => boolean;
  canAction: (key: string) => boolean;
  canField: (key: string) => boolean;
  signOut: (wipeLocalData?: boolean) => Promise<void>;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [access, setAccess] = useState<{ uid: string; snapshot: AccessSnapshot | null } | null>(
    null,
  );
  const userId = session?.user.id;

  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    const accept = (value: Session | null) => {
      if (!active) return;
      setSession(value);
      if (!value) setAccess(null);
      setSessionReady(true);
    };
    const { data } = supabase.auth.onAuthStateChange((_event, value) => {
      receivedAuthEvent = true;
      accept(value);
    });
    void supabase.auth.getSession().then(
      ({ data }) => {
        if (!receivedAuthEvent) accept(data.session);
      },
      () => {
        if (!receivedAuthEvent) accept(null);
      },
    );
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    let request: AbortController | undefined;

    const refresh = async () => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const { signal } = controller;
      const apply = (snapshot: AccessSnapshot | null) => {
        if (!disposed && !signal.aborted) setAccess({ uid: userId, snapshot });
      };
      const applyOfflineSnapshot = async () => {
        const stored = await getPrivateSnapshot<AccessSnapshot>(userId, ACCESS_CACHE_KEY);
        if (!disposed && !signal.aborted) {
          setAccess({ uid: userId, snapshot: validOfflineAccess(stored) });
        }
      };
      const timer = setTimeout(() => {
        controller.abort();
        void getPrivateSnapshot<AccessSnapshot>(userId, ACCESS_CACHE_KEY)
          .then((stored) => {
            if (!disposed) setAccess({ uid: userId, snapshot: validOfflineAccess(stored) });
          })
          .catch(() => {
            if (!disposed) setAccess({ uid: userId, snapshot: null });
          });
      }, 12_000);
      try {
        if (!navigator.onLine) {
          await applyOfflineSnapshot();
          return;
        }
        const [profile, roleRows, cfg] = await Promise.all([
          supabase
            .from("profiles")
            .select("username")
            .eq("id", userId)
            .abortSignal(signal)
            .maybeSingle(),
          supabase.from("user_roles").select("role").eq("user_id", userId).abortSignal(signal),
          supabase
            .from("employee_permissions")
            .select("pages,actions,fields")
            .eq("user_id", userId)
            .abortSignal(signal)
            .maybeSingle(),
        ]);
        if (disposed || signal.aborted) return;
        if (roleRows.error || cfg.error) {
          const isClientDenial =
            (roleRows.error && roleRows.status >= 400 && roleRows.status < 500) ||
            (cfg.error && cfg.status >= 400 && cfg.status < 500);
          // A server denial must not become a stale privilege on the next offline startup.
          if (isClientDenial) {
            apply(null);
            void savePrivateSnapshot(userId, ACCESS_CACHE_KEY, null);
            return;
          }
          await applyOfflineSnapshot();
          return;
        }
        const snapshot: AccessSnapshot = {
          username: profile.data?.username ?? null,
          roles: (roleRows.data ?? []).map((row) => row.role as Role),
          permissions: cfg.data
            ? {
                pages: cfg.data.pages ?? [],
                actions: cfg.data.actions ?? [],
                fields: cfg.data.fields ?? [],
              }
            : null,
          savedAt: Date.now(),
        };
        apply(snapshot);
        void savePrivateSnapshot(userId, ACCESS_CACHE_KEY, snapshot);
        void prepareRpcPermissions(userId, signal);
      } catch {
        await applyOfflineSnapshot().catch(() => apply(null));
      } finally {
        clearTimeout(timer);
      }
    };
    const onOnline = () => {
      setAccess(null);
      void refresh();
    };
    const onOffline = () => {
      void refresh();
    };
    void refresh();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      disposed = true;
      request?.abort();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [userId]);

  const snapshot = access?.uid === userId ? access?.snapshot : null;
  const loading = !sessionReady || Boolean(userId && access?.uid !== userId);
  const username = snapshot?.username ?? null;
  const roles = snapshot?.roles ?? [];
  const permissions = snapshot ? snapshot.permissions : { pages: [], actions: [], fields: [] };

  const can = (...r: Role[]) => roles.includes("admin") || r.some((x) => roles.includes(x));
  const canPage = (key: string) => isPermitted(roles, permissions, "pages", key);
  const canAction = (key: string) => isPermitted(roles, permissions, "actions", key);
  const canField = (key: string) => isPermitted(roles, permissions, "fields", key);

  return (
    <Ctx.Provider
      value={{
        session,
        loading,
        username,
        roles,
        can,
        canPage,
        canAction,
        canField,
        signOut: async (wipeLocalData = false) => {
          const id = session?.user.id;
          if (wipeLocalData && id) {
            clearPreloadMarker(id);
            await clearUserAttachments(id);
            await wipeInventoryCache(id);
          }
          await supabase.auth.signOut();
        },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
