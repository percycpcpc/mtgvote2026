"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  type VerifiedPlayerAuthState,
  buildDiscordStartUrl,
  buildMagicLinkRequestBody,
  fetchVerifiedPlayerSession,
  normalizeInviteToken,
  resolvePlayerAuthErrorMessage,
  signOutVerifiedPlayer,
} from "@/lib/verified-player-client";

export type {
  VerifiedPlayerAuthProviders,
  VerifiedPlayerAuthState,
  VerifiedPlayerAuthUser,
} from "@/lib/verified-player-client";

export interface VerifiedPlayerSignInGateProps {
  slug: string;
  inviteToken?: string;
  notice?: string | null;
  authState?: VerifiedPlayerAuthState | null;
  eyebrow?: string;
  description?: React.ReactNode;
  compact?: boolean;
  externalError?: string | null;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  onSignOutComplete?: () => void | Promise<void>;
  onAuthStateChange?: (state: {
    user: { id: string; email: string; name: string | null; imageUrl?: string | null } | null;
    providers: { discord: boolean; email?: boolean };
  }) => void;
}

export function VerifiedPlayerSignInGate({
  slug,
  inviteToken,
  notice,
  authState,
  eyebrow,
  description,
  compact = false,
  externalError,
  containerRef,
  onSignOutComplete,
  onAuthStateChange,
}: VerifiedPlayerSignInGateProps): React.JSX.Element {
  const emailInputId = useId();
  const normalizedToken = normalizeInviteToken(inviteToken);

  const [internalAuth, setInternalAuth] = useState<VerifiedPlayerAuthState>(
    () => authState ?? { user: null, providers: { discord: false } }
  );
  const [loadingSession, setLoadingSession] = useState<boolean>(
    () => authState == null
  );
  const [signingOut, setSigningOut] = useState(false);

  const [authEmail, setAuthEmail] = useState("");
  const [sendingMagicLink, setSendingMagicLink] = useState(false);
  const [sentMagicEmail, setSentMagicEmail] = useState<string | null>(null);
  const [magicLinkNotice, setMagicLinkNotice] = useState<string | null>(null);
  const [devMagicLink, setDevMagicLink] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const onAuthStateChangeRef = useRef(onAuthStateChange);
  onAuthStateChangeRef.current = onAuthStateChange;

  // Sync internal state whenever parent supplies a resolved authState
  useEffect(() => {
    if (authState != null) {
      setInternalAuth(authState);
      setLoadingSession(false);
    }
  }, [authState]);

  // Fetch /api/b/<slug>/auth/session on mount unless already supplied by parent
  useEffect(() => {
    if (authState != null || !slug) return;
    let active = true;
    setLoadingSession(true);
    void fetchVerifiedPlayerSession(slug).then((session) => {
      if (!active) return;
      if (session) {
        setInternalAuth(session);
        onAuthStateChangeRef.current?.(session);
      }
      setLoadingSession(false);
    });
    return () => {
      active = false;
    };
  }, [slug, authState]);

  // Reset transient email/error state if board slug changes
  useEffect(() => {
    setSentMagicEmail(null);
    setMagicLinkNotice(null);
    setDevMagicLink(null);
    setAuthError(null);
  }, [slug]);

  // Surface any ?authError=... returned by OAuth redirects
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const errMsg = resolvePlayerAuthErrorMessage(params.get("authError"));
    if (errMsg) {
      setAuthError(errMsg);
    }
  }, []);

  const currentAuth = authState ?? internalAuth;
  const user = currentAuth.user;
  const providers = currentAuth.providers;
  const displayedError = externalError || authError;

  const handleRequestMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = authEmail.trim();
    if (!cleaned) return;

    setSendingMagicLink(true);
    setAuthError(null);
    setMagicLinkNotice(null);
    setDevMagicLink(null);
    try {
      const res = await fetch(
        `/api/b/${encodeURIComponent(slug)}/auth/request`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            buildMagicLinkRequestBody(cleaned, normalizedToken)
          ),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        devMagicLink?: string;
      };
      if (!res.ok) {
        setAuthError(
          json.message || json.error || "Unable to send sign-in link."
        );
        return;
      }
      setSentMagicEmail(cleaned);
      setMagicLinkNotice(
        json.message ||
          "Check your email for a single-use sign-in link (valid for 15 minutes)."
      );
      if (json.devMagicLink) {
        setDevMagicLink(json.devMagicLink);
      }
    } catch {
      setAuthError("Network error while sending sign-in link.");
    } finally {
      setSendingMagicLink(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setAuthError(null);
    try {
      await signOutVerifiedPlayer(slug);
      const nextState: VerifiedPlayerAuthState = {
        user: null,
        providers,
      };
      setInternalAuth(nextState);
      setSentMagicEmail(null);
      setMagicLinkNotice(null);
      setDevMagicLink(null);
      onAuthStateChangeRef.current?.(nextState);
      await onSignOutComplete?.();
    } catch {
      setAuthError("Unable to sign out right now. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  if (user) {
    const signedInDisplay = user.name || user.email;
    return (
      <div ref={containerRef} tabIndex={-1} style={{ outline: "none" }}>
        <div
          data-testid="join-signed-in-banner"
          style={{
            marginTop: compact ? 12 : 0,
            marginBottom: compact ? 4 : 16,
            padding: compact ? "9px 11px" : "10px 12px",
            borderRadius: 4,
            backgroundColor: "#0e172a",
            border: "2px solid #c3fb56",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: "0.84rem",
          }}
        >
          <span style={{ color: "var(--bb-ink-soft)", minWidth: 0 }}>
            Signed in as{" "}
            <strong
              style={{ color: "#f2f6ff", wordBreak: "break-word" }}
              title={user.email}
            >
              {signedInDisplay}
            </strong>
          </span>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <span
              className="font-display"
              style={{
                padding: "2px 7px",
                borderRadius: 2,
                fontSize: "0.62rem",
                backgroundColor: "#c3fb56",
                color: "#0e172a",
                border: "1px solid #0A1020",
              }}
            >
              VERIFIED
            </span>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              data-testid="verified-gate-signout-btn"
              style={{
                padding: "3px 8px",
                borderRadius: 3,
                backgroundColor: "transparent",
                border: "1px solid var(--bb-border)",
                color: "var(--bb-ink-soft)",
                fontSize: "0.74rem",
                fontWeight: 700,
              }}
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>

        {displayedError && (
          <div
            role="alert"
            data-testid="join-auth-error"
            style={{
              marginTop: compact ? 8 : 0,
              marginBottom: compact ? 4 : 14,
              padding: "10px 12px",
              borderRadius: 4,
              backgroundColor: "#1b1024",
              border: "2px solid #ff65a5",
              color: "#ff65a5",
              fontSize: "0.84rem",
              fontWeight: 600,
            }}
          >
            {displayedError}
          </div>
        )}
      </div>
    );
  }

  const neitherProviderConfigured =
    !loadingSession && !providers.discord && providers.email === false;

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      data-testid="join-verify-gate"
      style={{
        marginTop: compact ? 12 : 0,
        marginBottom: compact ? 0 : 16,
        padding: compact ? "14px 13px" : "18px 16px",
        borderRadius: 4,
        backgroundColor: "#0e172a",
        border: "2px solid #48e3f5",
        boxShadow: "4px 4px 0 #0A1020",
        outline: "none",
      }}
    >
      <div
        className="bb-eyebrow"
        style={{
          color: "#c3fb56",
          marginBottom: description || notice || displayedError ? 6 : 10,
          fontSize: compact ? "0.72rem" : undefined,
        }}
      >
        {eyebrow ?? "VERIFIED PLAYER SIGN-IN REQUIRED"}
      </div>

      {description && (
        <p
          style={{
            margin: "0 0 12px",
            color: "var(--bb-ink-soft)",
            fontSize: "0.86rem",
            lineHeight: 1.45,
          }}
        >
          {description}
        </p>
      )}

      {notice && (
        <div
          role="status"
          data-testid="verified-gate-notice"
          style={{
            marginBottom: 12,
            padding: "8px 10px",
            borderRadius: 4,
            backgroundColor: "#132038",
            border: "1px solid #48e3f5",
            color: "#48e3f5",
            fontSize: "0.82rem",
            fontWeight: 600,
          }}
        >
          {notice}
        </div>
      )}

      {displayedError && (
        <div
          role="alert"
          data-testid="join-auth-error"
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 4,
            backgroundColor: "#1b1024",
            border: "2px solid #ff65a5",
            color: "#ff65a5",
            fontSize: "0.84rem",
            fontWeight: 600,
          }}
        >
          {displayedError}
        </div>
      )}

      {loadingSession ? (
        <p
          style={{
            margin: "4px 0",
            color: "var(--bb-ink-soft)",
            fontSize: "0.84rem",
          }}
        >
          Checking sign-in status...
        </p>
      ) : (
        <>
          {providers.discord && (
            <div style={{ marginBottom: 12 }}>
              <a
                href={buildDiscordStartUrl(slug, normalizedToken)}
                className="bb-btn-secondary"
                data-testid="join-discord-signin-btn"
                style={{
                  display: "inline-block",
                  width: "100%",
                  textAlign: "center",
                  borderColor: "#48e3f5",
                  boxShadow: "4px 4px 0 #0A1020",
                  padding: compact ? "10px 14px" : undefined,
                }}
              >
                Sign in with Discord →
              </a>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginTop: 12,
                  color: "var(--bb-ink-muted)",
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                }}
              >
                <span
                  style={{ flex: 1, height: 1, backgroundColor: "var(--bb-border)" }}
                />
                <span>OR EMAIL MAGIC LINK</span>
                <span
                  style={{ flex: 1, height: 1, backgroundColor: "var(--bb-border)" }}
                />
              </div>
            </div>
          )}

          {sentMagicEmail ? (
            <div
              role="status"
              data-testid="join-check-email-box"
              style={{
                padding: "12px 13px",
                borderRadius: 4,
                backgroundColor: "#101f24",
                border: "2px solid #c3fb56",
                color: "#f2f6ff",
                fontSize: "0.84rem",
              }}
            >
              <div
                className="font-display"
                style={{ color: "#c3fb56", fontSize: "0.8rem", marginBottom: 6 }}
              >
                CHECK YOUR EMAIL
              </div>
              <p
                style={{
                  margin: "0 0 10px",
                  color: "var(--bb-ink-soft)",
                  lineHeight: 1.45,
                }}
              >
                {magicLinkNotice ||
                  "Check your email for a single-use sign-in link (valid for 15 minutes)."}{" "}
                Sent to{" "}
                <strong style={{ color: "#48e3f5" }}>{sentMagicEmail}</strong>.
                After confirming, you&apos;ll land right back{" "}
                {normalizedToken ? "on this invite" : "on the join page"} to
                pick your seat.
              </p>
              {devMagicLink && (
                <a
                  href={devMagicLink}
                  className="bb-btn-primary"
                  style={{
                    display: "inline-block",
                    width: "100%",
                    textAlign: "center",
                    marginBottom: 10,
                  }}
                  data-testid="join-dev-magic-link-anchor"
                >
                  Open Local Dev Sign-In Link →
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setSentMagicEmail(null);
                  setMagicLinkNotice(null);
                  setDevMagicLink(null);
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  color: "#48e3f5",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Use a different email address
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleRequestMagicLink}
              data-testid="join-email-signin-form"
            >
              <label
                htmlFor={emailInputId}
                className="bb-label"
                style={{ fontSize: compact ? "0.7rem" : undefined }}
              >
                Email Address
              </label>
              <input
                id={emailInputId}
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="you@podnight.gg"
                className="bb-input"
                style={{
                  marginBottom: 10,
                  padding: compact ? "9px 11px" : undefined,
                  fontSize: compact ? "0.9rem" : undefined,
                }}
                disabled={sendingMagicLink}
              />
              <button
                type="submit"
                disabled={sendingMagicLink || !authEmail.trim()}
                className="bb-btn-primary"
                style={{
                  width: "100%",
                  padding: compact ? "10px 16px" : undefined,
                  fontSize: compact ? "0.78rem" : undefined,
                }}
                data-testid="join-email-signin-btn"
              >
                {sendingMagicLink
                  ? "SENDING SIGN-IN LINK..."
                  : "SEND EMAIL MAGIC LINK →"}
              </button>
            </form>
          )}

          {neitherProviderConfigured && (
            <p
              data-testid="verified-gate-unconfigured-hint"
              style={{
                margin: "10px 0 0",
                fontSize: "0.75rem",
                lineHeight: 1.4,
                color: "var(--bb-ink-muted)",
              }}
            >
              Discord sign-in and email delivery aren&apos;t configured on this
              server yet. Ask your host to configure Discord OAuth or Resend
              email (in local dev, a direct sign-in link appears after submitting
              your email).
            </p>
          )}
        </>
      )}
    </div>
  );
}
