import { useEffect } from "react";
import { getPrivateSnapshot, savePrivateSnapshot } from "./inventory-cache";
import { isTransientNetworkError, RPC_QUEUE_CHANGED } from "./rpc-queue";

export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && !navigator.onLine;
}

export function isOfflineNetworkError(error: unknown): boolean {
  if (isBrowserOffline()) return true;
  return isTransientNetworkError(error);
}

export function offlineActionMessage(label: string): string {
  return `${label} يتطلب الاتصال بالإنترنت. حاول مجدداً عند عودة الشبكة.`;
}

const localKey = (userId: string, key: string) => `erp.offline.${userId}.${key}`;

export function readUserLocalCache<T>(userId: string | null | undefined, key: string): T | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(localKey(userId, key));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeUserLocalCache<T>(
  userId: string | null | undefined,
  key: string,
  value: T,
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    localStorage.setItem(localKey(userId, key), JSON.stringify(value));
  } catch {
    // Ignore storage quota errors.
  }
}

export async function readOfflineSnapshot<T>(
  userId: string | null | undefined,
  key: string,
): Promise<T | null> {
  if (!userId) return null;
  return (await getPrivateSnapshot<T>(userId, key)) ?? null;
}

export async function writeOfflineSnapshot<T>(
  userId: string | null | undefined,
  key: string,
  value: T,
): Promise<void> {
  if (!userId) return;
  await savePrivateSnapshot(userId, key, value);
}

export function useOnlineReload(reload: () => void): void {
  useEffect(() => {
    const handleOnline = () => reload();
    window.addEventListener("online", handleOnline);
    window.addEventListener(RPC_QUEUE_CHANGED, handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener(RPC_QUEUE_CHANGED, handleOnline);
    };
  }, [reload]);
}
