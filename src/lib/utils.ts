import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Extract a readable message from any error value (Error, Supabase error object, string, etc). */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error != null && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

/** True when a Supabase RPC call fails because the function does not exist yet. */
export function isMissingFunction(error: { code?: string } | null | undefined): boolean {
  return !!error && (error.code === "42883" || error.code === "PGRST202");
}
