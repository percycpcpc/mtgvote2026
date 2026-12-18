"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MemberDTO, WriteAccessDTO } from "@/lib/types";
import { useGala } from "./GalaContext";

interface JoinPreviewResponse {
  board: {
    id: string;
    slug: string;
    name: string;
    joinMode: string;
  };
  season: {
    id: string;
    number: number;
    title: string;
    status: string;
  };
  writeAccess: WriteAccessDTO;
  invite: {
    valid: boolean;
    reason?: string;
    reservedMemberId?: string | null;
    remainingUses?: number;
    expiresAt?: string | null;
  } | null;
  currentMemberId: string | null;
  members: Array<MemberDTO & { isClaimed: boolean }>;
}

export function JoinInviteClient({
  slug,
  token,
}: {
  slug: string;
  token: string;
}) {
  const router = useRouter();
  const { refreshBootstrap, addToast } = useGala();

  const [preview, setPreview] = useState<JoinPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(
          `/api/b/${encodeURIComponent(slug)}/join?inviteToken=${encodeURIComponent(token)}`,
          { cache: "no-store" }
        );
        const json = (await res.json()) as JoinPreviewResponse & { error?: string };
        if (!active) return;
        if (!res.ok) {
          setLoadError(json.error || "This board or invite could not be found.");
          return;
        }
        setPreview(json);
      } catch {
        if (active) setLoadError("Unable to reach server.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug, token]);

  const submitJoin = async (payload: { memberId?: string; name?: string }) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/b/${encodeURIComponent(slug)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inviteToken: token,
          ...payload,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        member?: MemberDTO;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.member) {
        setError(json.message || json.error || "Unable to join this board.");
        return;
      }
      await refreshBootstrap();
      addToast(
        `Welcome to ${preview?.board.name ?? "the pod"}, ${json.member.name}!`,
        "success",
        "Seat Claimed"
      );
      router.push(`/b/${encodeURIComponent(slug)}`);
    } catch {
      setError("Network error while claiming your seat.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bb-container" style={{ padding: "56px 20px", textAlign: "center" }}>
        <div className="bb-panel" style={{ maxWidth: 500, margin: "0 auto", padding: 32 }}>
          <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
            CHECKING INVITE TICKET...
          </span>
        </div>
      </div>
    );
  }

  if (loadError || !preview) {
    return (
      <div className="bb-container" style={{ padding: "56px 20px", textAlign: "center" }}>
        <div
          className="bb-panel bb-panel--pink"
          style={{ maxWidth: 500, margin: "0 auto", padding: 32 }}
        >
          <h1 className="font-display bb-title-shadow" style={{ marginTop: 0 }}>
            INVITE NOT FOUND
          </h1>
          <p style={{ color: "var(--bb-ink-soft)", marginBottom: 20 }}>
            {loadError || "This invite link is invalid."}
          </p>
          <Link href="/" className="bb-btn-primary">
            Go to Jankies
          </Link>
        </div>
      </div>
    );
  }

  const invite = preview.invite;
  const reservedMember = invite?.reservedMemberId
    ? preview.members.find((m) => m.id === invite.reservedMemberId) ?? null
    : null;
  const canJoin = Boolean(invite?.valid && preview.writeAccess.canWrite);

  return (
    <div className="bb-container" style={{ padding: "40px 20px 64px" }}>
      <div
        className="bb-panel bb-panel--cyan"
        style={{
          maxWidth: 560,
          margin: "0 auto",
          padding: "28px 24px",
          boxShadow: "6px 6px 0 var(--bb-pink)",
        }}
      >
        <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
          POD INVITATION · SEASON {preview.season.number}
        </div>
        <h1
          className="font-display bb-title-shadow"
          style={{ margin: "0 0 8px", fontSize: "clamp(1.4rem, 3vw, 2rem)" }}
        >
          JOIN {preview.board.name.toUpperCase()}
        </h1>
        <p style={{ margin: "0 0 20px", color: "var(--bb-ink-soft)", fontSize: "0.92rem" }}>
          {preview.season.title} — Claim your player seat to cast ballots, drop Table Salt,
          and nominate decks.
        </p>

        {!invite?.valid ? (
          <div
            role="alert"
            style={{
              padding: "14px 16px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "2px solid var(--bb-pink)",
              color: "var(--bb-pink)",
              marginBottom: 18,
              fontWeight: 600,
            }}
          >
            {invite?.reason || "This invite link is no longer valid."}
          </div>
        ) : !preview.writeAccess.canWrite ? (
          <div
            role="alert"
            style={{
              padding: "14px 16px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "2px solid var(--bb-pink)",
              color: "var(--bb-pink)",
              marginBottom: 18,
              fontWeight: 600,
            }}
          >
            {preview.season.status === "DRAFT"
              ? "The host hasn't opened voting for this season yet. Check back soon!"
              : "This board is currently read-only or closed, so joining is paused."}
          </div>
        ) : reservedMember ? (
          <div
            style={{
              padding: 16,
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "2px solid var(--bb-lime)",
              marginBottom: 16,
            }}
          >
            <div className="bb-eyebrow" style={{ color: "var(--bb-lime)", marginBottom: 6 }}>
              PERSONAL RESERVED INVITE
            </div>
            <p style={{ margin: "0 0 14px", color: "var(--bb-ink)" }}>
              This one-use link is reserved for{" "}
              <strong style={{ color: "var(--bb-cyan)" }}>{reservedMember.name}</strong>.
              Claiming it issues a fresh device session and revokes older sessions for this
              seat.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitJoin({ memberId: reservedMember.id })}
              className="bb-btn-primary"
              style={{ width: "100%" }}
              data-testid="join-reserved-btn"
            >
              {submitting ? "CLAIMING SEAT..." : `CLAIM SEAT AS ${reservedMember.name.toUpperCase()} →`}
            </button>
          </div>
        ) : (
          <>
            {preview.members.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div className="bb-label" style={{ marginBottom: 8 }}>
                  Claim an existing seat on the roster
                </div>
                <div className="picker-chips" role="group" aria-label="Roster seats">
                  {preview.members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={submitting || m.isClaimed}
                      onClick={() => void submitJoin({ memberId: m.id })}
                      className="picker-chip"
                      data-active="false"
                      data-testid={`join-seat-${m.name.toLowerCase().replace(/\s+/g, "-")}`}
                    >
                      <span
                        className="pilot-dot"
                        style={{ backgroundColor: m.color }}
                      />
                      <span>{m.name}</span>
                      {m.isClaimed && (
                        <span style={{ fontSize: "0.7rem", color: "var(--bb-ink-muted)" }}>
                          🔒 Claimed
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) {
                  setError("Enter your name to join the roster.");
                  return;
                }
                void submitJoin({ name: newName.trim() });
              }}
              style={{
                paddingTop: preview.members.length > 0 ? 16 : 0,
                borderTop:
                  preview.members.length > 0
                    ? "1px solid var(--bb-border-subtle)"
                    : "none",
              }}
            >
              <label htmlFor="join-new-player-name" className="bb-label">
                Or join as a new player
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="join-new-player-name"
                  type="text"
                  maxLength={40}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Your name (e.g. Alex, Maya...)"
                  className="bb-input"
                  style={{ flex: 1 }}
                  disabled={!canJoin || submitting}
                />
                <button
                  type="submit"
                  disabled={!canJoin || submitting || !newName.trim()}
                  className="bb-btn-primary"
                  style={{ flexShrink: 0 }}
                  data-testid="join-create-player-btn"
                >
                  {submitting ? "Joining..." : "Join pod →"}
                </button>
              </div>
            </form>
          </>
        )}

        {error && (
          <p
            role="alert"
            style={{
              margin: "14px 0 0",
              padding: "9px 12px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "1px solid var(--bb-pink)",
              color: "var(--bb-pink)",
              fontSize: "0.86rem",
              fontWeight: 600,
            }}
          >
            {error}
          </p>
        )}

        <div
          style={{
            marginTop: 20,
            paddingTop: 14,
            borderTop: "1px solid var(--bb-border-subtle)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "0.82rem",
          }}
        >
          <Link
            href={`/b/${encodeURIComponent(slug)}`}
            style={{ color: "var(--bb-cyan)", fontWeight: 700 }}
          >
            ← Browse board as guest
          </Link>
          {invite?.valid && typeof invite.remainingUses === "number" && (
            <span className="tabular-nums" style={{ color: "var(--bb-ink-muted)" }}>
              {invite.remainingUses} {invite.remainingUses === 1 ? "use" : "uses"} left
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
