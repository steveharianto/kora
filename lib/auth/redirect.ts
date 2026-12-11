export function sanitizeRedirect(raw?: string | null): string {
  if (
    typeof raw === "string" &&
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !raw.includes("://") &&
    !raw.includes("\\")
  ) {
    return raw;
  }
  return "/account";
}
