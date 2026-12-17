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
  { label: string; accent: string }
> = {
  success: {
    label: "LOCKED IN",
    accent: "#c0fc49",
  },
  audit: {
    label: "TABLE ALERT",
    accent: "#fbbf24",
  },
  error: {
    label: "ERROR",
    accent: "#ff64ac",
  },
  info: {
    label: "TABLE WIRE",
    accent: "#39ecff",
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
    <div aria-live="polite" aria-atomic="false" className="toast-stack">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const meta = KIND_META[toast.kind];
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.14 }}
              style={{
                pointerEvents: "auto",
                backgroundColor: "var(--bb-surface)",
                border: `2px solid ${meta.accent}`,
                borderRadius: 2,
                padding: "11px 13px",
                boxShadow: `4px 4px 0 ${meta.accent}`,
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
                  className="font-display"
                  style={{
                    fontSize: "0.7rem",
                    color: meta.accent,
                    textTransform: "uppercase",
                  }}
                >
                  ■ {toast.title || meta.label}
                </span>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => onDismiss(toast.id)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--bb-ink-soft)",
                    fontSize: "1rem",
                    fontWeight: 700,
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
                  fontSize: "0.86rem",
                  color: "var(--bb-ink)",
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
