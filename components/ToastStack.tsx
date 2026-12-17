"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";

export type ToastKind = "success" | "audit" | "error" | "info";

export interface ToastItem {
  id: string;
  title?: string;
  message: string;
  kind: ToastKind;
}

const KIND_META: Record<
  ToastKind,
  { label: string; border: string; accent: string; bg: string }
> = {
  success: {
    label: "ACADEMY RECORD",
    border: "rgba(52, 211, 153, 0.72)",
    accent: "#34d399",
    bg: "linear-gradient(155deg, rgba(24, 66, 43, 0.94), rgba(20, 9, 11, 0.96))",
  },
  audit: {
    label: "ACADEMY AUDIT",
    border: "rgba(245, 158, 11, 0.85)",
    accent: "#f59e0b",
    bg: "linear-gradient(155deg, rgba(92, 69, 10, 0.94), rgba(20, 9, 11, 0.96))",
  },
  error: {
    label: "STAGE EMERGENCY",
    border: "rgba(225, 29, 72, 0.85)",
    accent: "#fb7185",
    bg: "linear-gradient(155deg, rgba(107, 15, 30, 0.95), rgba(20, 9, 11, 0.97))",
  },
  info: {
    label: "RED CARPET WIRE",
    border: "rgba(201, 162, 39, 0.8)",
    accent: "#f2d675",
    bg: "linear-gradient(155deg, rgba(56, 10, 19, 0.95), rgba(20, 9, 11, 0.97))",
  },
};

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      style={{
        position: "fixed",
        right: 18,
        bottom: 20,
        zIndex: 80,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "min(360px, calc(100vw - 32px))",
        pointerEvents: "none",
      }}
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const meta = KIND_META[toast.kind];
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 18, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              style={{
                pointerEvents: "auto",
                background: meta.bg,
                border: `1px solid ${meta.border}`,
                borderRadius: 6,
                padding: "12px 14px",
                boxShadow: "0 18px 38px rgba(0,0,0,0.78), inset 0 1px 0 rgba(251,240,196,0.22)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  marginBottom: 4,
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    letterSpacing: "0.12em",
                    color: meta.accent,
                    textTransform: "uppercase",
                  }}
                >
                  ✦ {toast.title || meta.label}
                </span>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => onDismiss(toast.id)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--ink-linen)",
                    fontSize: "0.95rem",
                    lineHeight: 1,
                    padding: "2px 4px",
                  }}
                >
                  ×
                </button>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.875rem",
                  color: "var(--ink-ivory)",
                  lineHeight: 1.4,
                }}
              >
                {toast.message}
              </p>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
