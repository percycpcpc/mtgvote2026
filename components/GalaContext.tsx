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
  openProfilePicker: () => void;
  openNominateModal: (onSuccess?: (entry: EntryDTO) => void) => void;
  inspectEntry: (entry: EntryDTO) => void;
  getOverallForEntry: (entryId: string) => OverallStandingDTO | null;
}

const GalaContext = createContext<GalaContextValue | null>(null);

export function GalaProvider({ children }: { children: React.ReactNode }) {
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [actorId, setActorIdState] = useState<string | null>(null);
  const [actorHydrated, setActorHydrated] = useState(false);
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [profilePickerOpen, setProfilePickerOpen] = useState(false);
  const [profileDismissed, setProfileDismissed] = useState(false);
  const [nominateOpen, setNominateOpen] = useState(false);
  const nominateCallbackRef = useRef<((entry: EntryDTO) => void) | undefined>(undefined);
  const [inspectedEntry, setInspectedEntry] = useState<EntryDTO | null>(null);

  const actorIdRef = useRef<string | null>(null);
  actorIdRef.current = actorId;

  // Hydrate localStorage preferences
  useEffect(() => {
    try {
      const savedActor = window.localStorage.getItem(ACTOR_STORAGE_KEY);
      if (savedActor) setActorIdState(savedActor);
      const savedSnow = window.localStorage.getItem(SNOW_STORAGE_KEY);
      if (savedSnow === "off") setSnowEnabled(false);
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

  // Auto-open profile picker on first visit when no actor is chosen
  useEffect(() => {
    if (
      actorHydrated &&
      !loading &&
      !actorId &&
      !profileDismissed &&
      bootstrap !== null
    ) {
      setProfilePickerOpen(true);
    }
  }, [actorHydrated, loading, actorId, profileDismissed, bootstrap]);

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
        setProfileDismissed(true);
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

  const openProfilePicker = useCallback(() => {
    setProfilePickerOpen(true);
  }, []);

  const openNominateModal = useCallback((onSuccess?: (entry: EntryDTO) => void) => {
    if (!actorIdRef.current) {
      setProfilePickerOpen(true);
      addToast("Check in with your guest badge before nominating a deck.", "audit");
      return;
    }
    nominateCallbackRef.current = onSuccess;
    setNominateOpen(true);
  }, [addToast]);

  const inspectEntry = useCallback((entry: EntryDTO) => {
    setInspectedEntry(entry);
  }, []);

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
        onSelect={(member) => {
          setActorId(member.id);
          addToast(`Welcome to the red carpet, ${member.name}.`, "success", "VIP Check-In");
        }}
        onCreated={async (member) => {
          await refreshBootstrap(member.id);
          setActorId(member.id);
          addToast(
            `${member.name} has been added to the Academy Guest Roll.`,
            "success",
            "New Guest Enrolled"
          );
        }}
        onClose={() => {
          setProfilePickerOpen(false);
          setProfileDismissed(true);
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
        entry={inspectedEntry}
        overall={inspectedEntry ? getOverallForEntry(inspectedEntry.id) : null}
        onClose={() => setInspectedEntry(null)}
      />
    </GalaContext.Provider>
  );
}

export function useGala(): GalaContextValue {
  const ctx = useContext(GalaContext);
  if (!ctx) throw new Error("useGala must be used inside GalaProvider");
  return ctx;
}
