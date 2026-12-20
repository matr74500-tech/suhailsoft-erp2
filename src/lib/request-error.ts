/** Extract a useful message from native errors and PostgREST's plain error objects. */
export function requestErrorMessage(error: unknown): string {
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = error.message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "حدث خطأ غير متوقع. يرجى المحاولة مجددًا.";
}

/** A missing branches relation means this database predates multi-branch support. */
export function isMissingBranchesTable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? error.code : undefined;
  const message = requestErrorMessage(error);
  return (code === "PGRST205" || code === "42P01") && /(?:public\.)?branches\b/i.test(message);
}
