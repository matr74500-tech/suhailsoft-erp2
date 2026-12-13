import type { PermissionSet } from "@/lib/permissions";
import type { Role } from "@/lib/auth";

export type AccessSnapshot = {
  username: string | null;
  roles: Role[];
  permissions: PermissionSet | null;
  savedAt: number;
};

export const ACCESS_CACHE_KEY = "verified-access-v1";
const OFFLINE_ACCESS_MAX_AGE = 24 * 60 * 60 * 1000;

export function validOfflineAccess(value: AccessSnapshot | null): AccessSnapshot | null {
  if (!value) return null;
  const age = Date.now() - value.savedAt;
  if (!Number.isFinite(age) || age < 0 || age > OFFLINE_ACCESS_MAX_AGE) return null;
  const list = (items: unknown): items is string[] =>
    Array.isArray(items) && items.every((item) => typeof item === "string");
  if (
    (value.username !== null && typeof value.username !== "string") ||
    !list(value.roles) ||
    !value.roles.every(
      (role) => role === "admin" || role === "storekeeper" || role === "cashier",
    ) ||
    (value.permissions !== null &&
      (!list(value.permissions?.pages) ||
        !list(value.permissions?.actions) ||
        !list(value.permissions?.fields)))
  )
    return null;
  return value;
}
