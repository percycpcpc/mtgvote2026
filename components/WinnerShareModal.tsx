"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

export interface WinnerShareTarget {
  boardSlug: string;
  awardId: string;
  awardTitle: string;
  winnerLabel?: string | null;
  seasonClosed?: boolean;
}

export function buildWinnerShareImagePath(boardSlug: string, awardId: string): string {
  return `/api/b/${encodeURIComponent(boardSlug)}/share/winner/${encodeURIComponent(awardId)}`;
}

export function WinnerShareModal({
  target,
  onClose,
}: {
  target: WinnerShareTarget | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const imagePath = target
    ? buildWinnerShareImagePath(target.boardSlug, target.awardId)
    : "";

  useEffect(() => {
    setCopied(false);
    setDownloading(false);
    setImgLoaded(false);
    setImgError(false);
  }, [imagePath]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  const handleCopyLink = async () => {
    if (!imagePath || typeof window === "undefined") return;
    const fullUrl = new URL(imagePath, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      // Fallback copy via temporary input
      const input = document.createElement("input");
      input.value = fullUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  };

  const handleDownloadPng = async () => {
    if (!target || !imagePath) return;
    setDownloading(true);
    try {
      const res = await fetch(imagePath, { cache: "no-store" });
      if (!res.ok) return;
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const safeName = `${target.boardSlug}-${target.awardTitle}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${safeName || "jankies-winner"}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } finally {
      setDownloading(false);
    }
  };

  const absoluteShareUrl =
    typeof window !== "undefined" && imagePath
      ? new URL(imagePath, window.location.origin).toString()
      : imagePath;

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Share winner card for ${target.awardTitle}`}
          data-testid="winner-share-modal"
        >
          <motion.div
            className="bb-panel bb-panel--cyan"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(760px, 95vw)",
              maxHeight: "92vh",
              overflowY: "auto",
              padding: "22px 20px",
              boxShadow: "6px 6px 0 var(--bb-pink)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <div className="bb-eyebrow" style={{ marginBottom: 4 }}>
                  DISCORD &amp; CHAT SHARE CARD · 1200×630 PNG
                </div>
                <h2
                  className="font-display"
                  style={{ margin: 0, fontSize: "1.18rem", color: "var(--bb-ink)" }}
                >
                  {target.awardTitle}
                </h2>
                {target.winnerLabel && target.seasonClosed && (
                  <div style={{ marginTop: 3, fontSize: "0.84rem", color: "var(--bb-lime)", fontWeight: 700 }}>
                    Winner: {target.winnerLabel}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="bb-btn-secondary"
                style={{ padding: "6px 11px", fontSize: "0.72rem", flexShrink: 0 }}
              >
                Close ×
              </button>
            </div>

            {!target.seasonClosed && (
              <div
                style={{
                  marginBottom: 12,
                  padding: "9px 12px",
                  borderRadius: 4,
                  backgroundColor: "var(--bb-surface-deep)",
                  border: "1px solid var(--bb-amber)",
                  color: "var(--bb-ink-soft)",
                  fontSize: "0.82rem",
                }}
              >
                <strong style={{ color: "var(--bb-amber)" }}>Voting still open:</strong>{" "}
                To protect sealed tallies, this card displays a &ldquo;Voting in progress&rdquo;
                preview until the host closes the season and crowns official winners.
              </div>
            )}

            {/* 1200x630 PNG Preview */}
            <div
              style={{
                position: "relative",
                width: "100%",
                aspectRatio: "1200 / 630",
                borderRadius: 4,
                overflow: "hidden",
                backgroundColor: "#0E172A",
                border: "2px solid var(--bb-cyan)",
                marginBottom: 14,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {!imgLoaded && !imgError && (
                <div
                  className="font-display"
                  style={{
                    position: "absolute",
                    color: "var(--bb-cyan)",
                    fontSize: "0.86rem",
                  }}
                >
                  GENERATING 1200×630 WINNER CARD...
                </div>
              )}
              {imgError ? (
                <div style={{ color: "var(--bb-pink)", fontSize: "0.88rem", padding: 16 }}>
                  Unable to render share card preview right now.
                </div>
              ) : (
                <img
                  src={imagePath}
                  alt={`Share card for ${target.awardTitle}`}
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgError(true)}
                  data-testid="winner-share-preview-img"
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    display: "block",
                    opacity: imgLoaded ? 1 : 0,
                    transition: "opacity 150ms ease",
                  }}
                />
              )}
            </div>

            <div
              style={{
                marginBottom: 14,
                padding: "8px 10px",
                borderRadius: 4,
                backgroundColor: "var(--bb-surface-deep)",
                border: "1px solid var(--bb-border-subtle)",
                fontSize: "0.78rem",
                color: "var(--bb-cyan)",
                wordBreak: "break-all",
              }}
              data-testid="winner-share-url-display"
            >
              {absoluteShareUrl}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="bb-btn-secondary"
                style={{ padding: "9px 15px", fontSize: "0.74rem" }}
                data-testid="copy-share-link-btn"
              >
                {copied ? "✓ Link Copied" : "Copy image link"}
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownloadPng()}
                className="bb-btn-primary"
                style={{ padding: "9px 16px", fontSize: "0.74rem" }}
                data-testid="download-share-png-btn"
              >
                {downloading ? "PREPARING PNG..." : "Download PNG ↓"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
