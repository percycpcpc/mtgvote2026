"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ACTOR_STORAGE_KEY, POLL_INTERVAL_MS, SNOW_STORAGE_KEY } from "@/lib/constants";
import type {
  BootstrapResponse,
  EntryDTO,
  MemberDTO,
  OverallStandingDTO,
} from "@/lib/types";
import { SnowTinselCanvas } from "./SnowTinselCanvas";
import { ToastStack, type ToastItem, type ToastKind } from "./ToastStack";
import { ProfilePickerModal } from "./ProfilePickerModal";
import { NominateModal } from "./NominateModal";
import { CardInspectModal } from "./CardInspectModal";

export interface ProfilePickerPrompt {
  title?: string;
  subtitle?: string;
  onSuccess?: (member: MemberDTO) => void;
}

export interface InspectEntryOptions {
  focusComments?: boolean;
}

interface GalaContextValue {
  bootstrap: BootstrapResponse | null;
  loading: boolean;
  actorId: string | null;
  actor: MemberDTO | null;
  snowEnabled: boolean;
  toggleSnow: () => void;
  setActorId: (id: string | null) => void;
  refreshBootstrap: (overrideViewerId?: string | null) => Promise<void>;
  addToast: (message: string, kind?: ToastKind, title?: string) => void;
  openProfilePicker: (prompt?: ProfilePickerPrompt) => void;
  openNominateModal: (onSuccess?: (entry: EntryDTO) => void) => void;
  inspectEntry: (entry: EntryDTO, options?: InspectEntryOptions) => void;
  getOverallForEntry: (entryId: string) => OverallStandingDTO | null;
  getEntryCommentCount: (entry: EntryDTO) => number;
  setEntryCommentCount: (entryId: string, count: number) => void;
}

const GalaContext = createContext<GalaContextValue | null>(null);

export function GalaProvider({ children }: { children: React.ReactNode }) {
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [actorId, setActorIdState] = useState<string | null>(null);
  const [actorHydrated, setActorHydrated] = useState(false);
  const [snowEnabled, setSnowEnabled] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [profilePickerOpen, setProfilePickerOpen] = useState(false);
  const [pickerPrompt, setPickerPrompt] = useState<ProfilePickerPrompt | null>(null);
  const pickerCallbackRef = useRef<((member: MemberDTO) => void) | undefined>(undefined);
  const [nominateOpen, setNominateOpen] = useState(false);
  const nominateCallbackRef = useRef<((entry: EntryDTO) => void) | undefined>(undefined);
  const [inspectedEntry, setInspectedEntry] = useState<EntryDTO | null>(null);
  const [inspectFocusComments, setInspectFocusComments] = useState(false);
  const [inspectRequestSeq, setInspectRequestSeq] = useState(0);
  const [commentCountOverrides, setCommentCountOverrides] = useState<
    Record<string, number>
  >({});

  const actorIdRef = useRef<string | null>(null);
  actorIdRef.current = actorId;

  // Hydrate localStorage preferences
  useEffect(() => {
    try {
      const savedActor = window.localStorage.getItem(ACTOR_STORAGE_KEY);
      if (savedActor) setActorIdState(savedActor);
      const savedSnow = window.localStorage.getItem(SNOW_STORAGE_KEY);
      if (savedSnow === "on") setSnowEnabled(true);
    } catch {
      // ignore storage errors
    } finally {
      setActorHydrated(true);
    }
  }, []);

  const addToast = useCallback(
    (message: string, kind: ToastKind = "info", title?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, kind, title }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, kind === "audit" ? 5600 : 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshBootstrap = useCallback(async (overrideViewerId?: string | null) => {
    const vid =
      overrideViewerId !== undefined ? overrideViewerId : actorIdRef.current;
    try {
      const url = vid
        ? `/api/bootstrap?viewerId=${encodeURIComponent(vid)}`
        : "/api/bootstrap";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as BootstrapResponse;
      setBootstrap(data);
      setCommentCountOverrides({});

      // If stored actorId no longer exists in DB, clear it so picker opens cleanly
      if (vid && data.members.length > 0 && !data.members.some((m) => m.id === vid)) {
        setActorIdState(null);
        try {
          window.localStorage.removeItem(ACTOR_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
    } catch (err) {
      console.error("Failed to fetch bootstrap:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch initial bootstrap once actorId hydrated
  useEffect(() => {
    if (!actorHydrated) return;
    void refreshBootstrap(actorId);
  }, [actorHydrated, actorId, refreshBootstrap]);

  // Poll bootstrap every 6s when tab visible
  useEffect(() => {
    if (!actorHydrated) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void refreshBootstrap();
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [actorHydrated, refreshBootstrap]);

  const setActorId = useCallback(
    (id: string | null) => {
      setActorIdState(id);
      try {
        if (id) window.localStorage.setItem(ACTOR_STORAGE_KEY, id);
        else window.localStorage.removeItem(ACTOR_STORAGE_KEY);
      } catch {
        // ignore
      }
      if (id) {
        setProfilePickerOpen(false);
        setPickerPrompt(null);
      }
      void refreshBootstrap(id);
    },
    [refreshBootstrap]
  );

  const toggleSnow = useCallback(() => {
    setSnowEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SNOW_STORAGE_KEY, next ? "on" : "off");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const openProfilePicker = useCallback((prompt?: ProfilePickerPrompt) => {
    const validPrompt =
      prompt && typeof prompt === "object" && !("nativeEvent" in prompt)
        ? prompt
        : null;
    setPickerPrompt(validPrompt);
    pickerCallbackRef.current = validPrompt?.onSuccess;
    setProfilePickerOpen(true);
  }, []);

  const openNominateModal = useCallback(
    (onSuccess?: (entry: EntryDTO) => void) => {
      if (!actorIdRef.current) {
        openProfilePicker({
          title: "Who's nominating this deck?",
          subtitle: "Pick your name so we know who filed the indictment.",
          onSuccess: () => {
            nominateCallbackRef.current = onSuccess;
            setNominateOpen(true);
          },
        });
        return;
      }
      nominateCallbackRef.current = onSuccess;
      setNominateOpen(true);
    },
    [openProfilePicker]
  );

  const inspectEntry = useCallback(
    (entry: EntryDTO, options?: InspectEntryOptions) => {
      setInspectedEntry(entry);
      setInspectFocusComments(Boolean(options?.focusComments));
      setInspectRequestSeq((n) => n + 1);
    },
    []
  );

  const setEntryCommentCount = useCallback((entryId: string, count: number) => {
    const safeCount = Math.max(0, count);
    setCommentCountOverrides((prev) => ({ ...prev, [entryId]: safeCount }));
    setBootstrap((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        entries: prev.entries.map((e) =>
          e.id === entryId ? { ...e, commentCount: safeCount } : e
        ),
      };
    });
  }, []);

  const bootstrapCommentCountById = useMemo(() => {
    const map = new Map<string, number>();
    if (bootstrap?.entries) {
      for (const e of bootstrap.entries) {
        map.set(e.id, e.commentCount ?? 0);
      }
    }
    return map;
  }, [bootstrap?.entries]);

  const getEntryCommentCount = useCallback(
    (entry: EntryDTO): number => {
      const override = commentCountOverrides[entry.id];
      if (override !== undefined) return override;
      const fromBootstrap = bootstrapCommentCountById.get(entry.id);
      if (fromBootstrap !== undefined) return fromBootstrap;
      return entry.commentCount ?? 0;
    },
    [commentCountOverrides, bootstrapCommentCountById]
  );

  const resolvedInspectedEntry = useMemo(() => {
    if (!inspectedEntry) return null;
    const latest =
      bootstrap?.entries.find((e) => e.id === inspectedEntry.id) ?? inspectedEntry;
    const override = commentCountOverrides[latest.id];
    if (override !== undefined && override !== latest.commentCount) {
      return { ...latest, commentCount: override };
    }
    return latest;
  }, [inspectedEntry, bootstrap?.entries, commentCountOverrides]);

  const actor = useMemo(() => {
    if (!actorId || !bootstrap) return null;
    return bootstrap.members.find((m) => m.id === actorId) ?? null;
  }, [actorId, bootstrap]);

  const getOverallForEntry = useCallback(
    (entryId: string): OverallStandingDTO | null => {
      if (!bootstrap) return null;
      return bootstrap.overallStandings.find((s) => s.entry.id === entryId) ?? null;
    },
    [bootstrap]
  );

  const value = useMemo<GalaContextValue>(
    () => ({
      bootstrap,
      loading,
      actorId,
      actor,
      snowEnabled,
      toggleSnow,
      setActorId,
      refreshBootstrap,
      addToast,
      openProfilePicker,
      openNominateModal,
      inspectEntry,
      getOverallForEntry,
      getEntryCommentCount,
      setEntryCommentCount,
    }),
    [
      bootstrap,
      loading,
      actorId,
      actor,
      snowEnabled,
      toggleSnow,
      setActorId,
      refreshBootstrap,
      addToast,
      openProfilePicker,
      openNominateModal,
      inspectEntry,
      getOverallForEntry,
      getEntryCommentCount,
      setEntryCommentCount,
    ]
  );

  return (
    <GalaContext.Provider value={value}>
      <SnowTinselCanvas enabled={snowEnabled} />
      {children}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <ProfilePickerModal
        open={profilePickerOpen}
        members={bootstrap?.members ?? []}
        currentActorId={actorId}
        title={pickerPrompt?.title}
        subtitle={pickerPrompt?.subtitle}
        onSelect={(member) => {
          const cb = pickerCallbackRef.current;
          pickerCallbackRef.current = undefined;
          setActorId(member.id);
          if (cb) {
            cb(member);
          } else {
            addToast(`Welcome to the red carpet, ${member.name}.`, "success", "VIP Check-In");
          }
        }}
        onCreated={async (member) => {
          const cb = pickerCallbackRef.current;
          pickerCallbackRef.current = undefined;
          await refreshBootstrap(member.id);
          setActorId(member.id);
          addToast(
            `${member.name} has been added to the Academy Guest Roll.`,
            "success",
            "New Guest Enrolled"
          );
          cb?.(member);
        }}
        onClose={() => {
          pickerCallbackRef.current = undefined;
          setPickerPrompt(null);
          setProfilePickerOpen(false);
        }}
      />
      <NominateModal
        open={nominateOpen}
        actorId={actorId}
        members={bootstrap?.members ?? []}
        onClose={() => setNominateOpen(false)}
        onNominated={async (entry) => {
          setNominateOpen(false);
          await refreshBootstrap();
          addToast(
            `${entry.deckName || entry.commanderName} has been indicted onto the official ballot.`,
            "success",
            "Nomination Filed"
          );
          nominateCallbackRef.current?.(entry);
          nominateCallbackRef.current = undefined;
        }}
      />
      <CardInspectModal
        entry={resolvedInspectedEntry}
        overall={
          resolvedInspectedEntry
            ? getOverallForEntry(resolvedInspectedEntry.id)
            : null
        }
        focusComments={inspectFocusComments}
        focusToken={inspectRequestSeq}
        pickerOpen={profilePickerOpen}
        onClose={() => {
          setInspectedEntry(null);
          setInspectFocusComments(false);
        }}
      />
    </GalaContext.Provider>
  );
}

export function useGala(): GalaContextValue {
  const ctx = useContext(GalaContext);
  if (!ctx) throw new Error("useGala must be used inside GalaProvider");
  return ctx;
}
