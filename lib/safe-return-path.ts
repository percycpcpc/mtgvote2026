const SAFE_JOIN_RETURN_PATH_RE =
  /^\/b\/[a-z0-9-]+\/join(?:\/[A-Za-z0-9_-]+)?(?:\?[^\s]*)?$/;
const SAFE_JOIN_PATHNAME_RE = /^\/b\/[a-z0-9-]+\/join(?:\/[A-Za-z0-9_-]+)?$/;
const CONTROL_OR_WHITESPACE_RE = /[\s\x00-\x1f\x7f]/;
const MAX_RETURN_PATH_LENGTH = 512;

/**
 * Validates that a return path is a safe relative board join path matching
 * `^/b/[a-z0-9-]+/join(?:/[A-Za-z0-9_-]+)?(?:\?[^\s]*)?$` with no `//`, `\`,
 * `..`, control/whitespace characters, or external origin resolution.
 * Returns the validated relative path or `null`.
 */
export function validateSafeReturnPath(input: unknown): string | null {
  if (typeof input !== "string") return null;
  if (input.length === 0 || input.length > MAX_RETURN_PATH_LENGTH) return null;
  if (CONTROL_OR_WHITESPACE_RE.test(input)) return null;
  if (input.includes("//") || input.includes("\\") || input.includes("..")) {
    return null;
  }
  if (!SAFE_JOIN_RETURN_PATH_RE.test(input)) return null;

  try {
    const parsed = new URL(input, "https://jankies.local");
    if (parsed.origin !== "https://jankies.local") return null;
    if (parsed.hash) return null;
    if (!SAFE_JOIN_PATHNAME_RE.test(parsed.pathname)) return null;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/**
 * Constructs and validates a relative `/b/<slug>/join[/<inviteToken>]` return path.
 * Returns `null` if `slug` or `inviteToken` contains invalid characters.
 */
export function buildBoardJoinReturnPath(
  slug: string,
  inviteToken?: string | null
): string | null {
  const cleanSlug = String(slug ?? "").trim().toLowerCase();
  const cleanToken = typeof inviteToken === "string" ? inviteToken.trim() : "";
  const candidate = cleanToken
    ? `/b/${cleanSlug}/join/${cleanToken}`
    : `/b/${cleanSlug}/join`;
  return validateSafeReturnPath(candidate);
}
