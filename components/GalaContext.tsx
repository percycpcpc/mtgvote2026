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
import { ACTOR_STORAGE_KEY, POLL_INTERVAL_MS } from "@/lib/constants";
import type {
  BootstrapResponse,
  EntryDTO,
  MemberDTO,
  OverallStandingDTO,
  WriteAccessDTO,
} from "@/lib/types";
import { SnowTinselCanvas } from "./SnowTinselCanvas";
import { ToastStack, type ToastItem, type ToastKind } from "./ToastStack";
import { ProfilePickerModal } from "./ProfilePickerModal";
import { NominateModal } from "./NominateModal";
import { CardInspectModal } from "./CardInspectModal";
import {
  type VerifiedPlayerAuthState,
  fetchVerifiedPlayerSession,
} from "@/lib/verified-player-client";

export interface ProfilePickerPrompt {
  title?: string;
  subtitle?: string;
  onSuccess?: (member: MemberDTO) => void;
}

export interface InspectEntryOptions {
  focusComments?: boolean;
}

export interface BoardRoutes {
  isMultiTenant: boolean;
  lobby: string;
  award: (awardId: string) => string;
  ceremony: string;
  hall: string;
  season: (seasonNumber: number) => string;
  admin: string;
}

interface GalaContextValue {
  bootstrap: BootstrapResponse | null;
  loading: boolean;
  boardNotFound: boolean;
  boardSlug: string | null;
  seasonNumber: number | null;
  routes: BoardRoutes;
  buildApiUrl: (path: string, extraParams?: Record<string, string>) => string;
  actorId: string | null;
  actor: MemberDTO | null;
  verifiedAuth: VerifiedPlayerAuthState | null;
  refreshVerifiedAuth: () => Promise<VerifiedPlayerAuthState | null>;
  claimedMemberIds: string[];
  writeAccess: WriteAccessDTO | null;
  canWrite: boolean;
  isSeasonClosed: boolean;
  legacyCandidate: MemberDTO | null;
  confirmLegacyClaim: () => Promise<void>;
  dismissLegacyClaim: () => void;
  claimingLegacy: boolean;
  setActorId: (id: string | null) => void;
  claimMemberSeat: (
    member: MemberDTO
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    boundMember?: MemberDTO;
    requiresVerification?: boolean;
  }>;
  createAndJoinMember: (
    name: string
  ) => Promise<{
    ok: boolean;
    member?: MemberDTO;
    existingMember?: MemberDTO;
    boundMember?: MemberDTO;
    code?: string;
    error?: string;
    requiresVerification?: boolean;
  }>;
  signOutPlayer: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  addToast: (message: string, kind?: ToastKind, title?: string) => void;
  openProfilePicker: (prompt?: ProfilePickerPrompt) => void;
  openNominateModal: (onSuccess?: (entry: EntryDTO) => void) => void;
  inspectEntry: (entry: EntryDTO, options?: InspectEntryOptions) => void;
  getOverallForEntry: (entryId: string) => OverallStandingDTO | null;
  getEntryCommentCount: (entry: EntryDTO) => number;
  setEntryCommentCount: (entryId: string, count: number) => void;
}

const GalaContext = createContext<GalaContextValue | null>(null);

export function GalaProvider({
  children,
  boardSlug,
  seasonNumber,
}: {
  children: React.ReactNode;
  boardSlug?: string | null;
  seasonNumber?: number | null;
}) {
  const normalizedSlug = boardSlug?.trim().toLowerCase() || null;
  const normalizedSeason =
    typeof seasonNumber === "number" && Number.isInteger(seasonNumber) && seasonNumber >= 1
      ? seasonNumber
      : null;

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [boardNotFound, setBoardNotFound] = useState(false);
  const [localActorOverride, setLocalActorOverride] = useState<string | null>(null);
  const [verifiedAuth, setVerifiedAuth] = useState<VerifiedPlayerAuthState | null>(null);
  const [legacyMemberId, setLegacyMemberId] = useState<string | null>(null);
  const [claimingLegacy, setClaimingLegacy] = useState(false);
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

  // Inspect legacy localStorage actor only to offer a smooth one-time migration prompt
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ACTOR_STORAGE_KEY);
      if (saved) setLegacyMemberId(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const buildApiUrl = useCallback(
    (path: string, extraParams?: Record<string, string>) => {
      const params = new URLSearchParams();
      if (normalizedSlug) params.set("board", normalizedSlug);
      if (normalizedSeason) params.set("season", String(normalizedSeason));
      if (extraParams) {
        for (const [k, v] of Object.entries(extraParams)) {
          if (v !== undefined && v !== "") params.set(k, v);
        }
      }
      const qs = params.toString();
      if (!qs) return path;
      return path.includes("?") ? `${path}&${qs}` : `${path}?${qs}`;
    },
    [normalizedSlug, normalizedSeason]
  );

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

  const refreshBootstrap = useCallback(async () => {
    try {
      const url = buildApiUrl("/api/bootstrap");
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 404) {
        setBoardNotFound(true);
        setBootstrap(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as BootstrapResponse;
      setBoardNotFound(false);
      setBootstrap(data);
      setCommentCountOverrides({});
      if (data.viewerMemberId !== undefined) {
        setLocalActorOverride(data.viewerMemberId ?? null);
        if (data.viewerMemberId) {
          setLegacyMemberId(null);
          try {
            window.localStorage.removeItem(ACTOR_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch bootstrap:", err);
    } finally {
      setLoading(false);
    }
  }, [buildApiUrl]);

  useEffect(() => {
    setLoading(true);
    setBoardNotFound(false);
    void refreshBootstrap();
  }, [refreshBootstrap]);

  const writeAccess = bootstrap?.writeAccess ?? null;
  const isSeasonClosed = bootstrap?.season?.status === "CLOSED";
  const canWrite = writeAccess ? writeAccess.canWrite : true;

  // Poll only while season is open and writable (stops automatically on closed or lapsed boards)
  useEffect(() => {
    if (boardNotFound || isSeasonClosed || (writeAccess && !writeAccess.canWrite)) {
      return;
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void refreshBootstrap();
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [boardNotFound, isSeasonClosed, writeAccess, refreshBootstrap]);

  const actorId =
    bootstrap?.viewerMemberId !== undefined
      ? bootstrap.viewerMemberId
      : localActorOverride;

  const actorIdRef = useRef<string | null>(null);
  actorIdRef.current = actorId;

  const actor = useMemo(() => {
    if (!actorId || !bootstrap) return null;
    return bootstrap.members.find((m) => m.id === actorId) ?? null;
  }, [actorId, bootstrap]);

  const effectiveBoardSlug = normalizedSlug ?? bootstrap?.board?.slug ?? "2026-jankies";
  const requireVerifiedPlayers = Boolean(bootstrap?.board?.requireVerifiedPlayers);

  const refreshVerifiedAuth = useCallback(async () => {
    const next = await fetchVerifiedPlayerSession(effectiveBoardSlug);
    if (next) {
      setVerifiedAuth(next);
    }
    return next;
  }, [effectiveBoardSlug]);

  useEffect(() => {
    setVerifiedAuth(null);
  }, [effectiveBoardSlug]);

  useEffect(() => {
    if (!requireVerifiedPlayers) {
      setVerifiedAuth(null);
      return;
    }
    let active = true;
    void fetchVerifiedPlayerSession(effectiveBoardSlug).then((next) => {
      if (active && next) {
        setVerifiedAuth(next);
      }
    });
    return () => {
      active = false;
    };
  }, [requireVerifiedPlayers, effectiveBoardSlug]);

  const claimedMemberIds = useMemo(
    () => bootstrap?.claimedMemberIds ?? [],
    [bootstrap?.claimedMemberIds]
  );

  // Smooth one-time migration candidate for existing users with legacy localStorage actor
  const legacyCandidate = useMemo(() => {
    if (actorId || !legacyMemberId || !bootstrap) return null;
    if (
      bootstrap.board &&
      (bootstrap.board.joinMode !== "open_claim" ||
        bootstrap.board.requireVerifiedPlayers)
    ) {
      return null;
    }
    if (bootstrap.writeAccess && !bootstrap.writeAccess.canWrite) return null;
    return bootstrap.members.find((m) => m.id === legacyMemberId) ?? null;
  }, [actorId, legacyMemberId, bootstrap, claimedMemberIds]);

  const dismissLegacyClaim = useCallback(() => {
    setLegacyMemberId(null);
    try {
      window.localStorage.removeItem(ACTOR_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const confirmLegacyClaim = useCallback(async () => {
    if (!legacyCandidate) return;
    setClaimingLegacy(true);
    try {
      const res = await fetch(
        `/api/b/${encodeURIComponent(effectiveBoardSlug)}/claim-legacy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId: legacyCandidate.id }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        member?: MemberDTO;
      };
      if (!res.ok) {
        addToast(
          json.message || json.error || "Could not confirm your player seat.",
          "error"
        );
        return;
      }
      dismissLegacyClaim();
      setLocalActorOverride(legacyCandidate.id);
      await refreshBootstrap();
      addToast(
        `Welcome back, ${legacyCandidate.name}! Your player session is now secured.`,
        "success",
        "Player Confirmed"
      );
    } catch {
      addToast("Connection hiccup — please try confirming again.", "error");
    } finally {
      setClaimingLegacy(false);
    }
  }, [
    legacyCandidate,
    effectiveBoardSlug,
    addToast,
    dismissLegacyClaim,
    refreshBootstrap,
  ]);

  const claimMemberSeat = useCallback(
    async (
      member: MemberDTO
    ): Promise<{
      ok: boolean;
      error?: string;
      code?: string;
      boundMember?: MemberDTO;
      requiresVerification?: boolean;
    }> => {
      try {
        const res = await fetch(
          `/api/b/${encodeURIComponent(effectiveBoardSlug)}/join`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ memberId: member.id }),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
          boundMember?: MemberDTO;
        };
        if (res.status === 401 && json.error === "PLAYER_VERIFICATION_REQUIRED") {
          const refreshed = await refreshVerifiedAuth();
          setVerifiedAuth((prev) => ({
            user: null,
            providers: refreshed?.providers ?? prev?.providers ?? { discord: false },
          }));
          return {
            ok: false,
            requiresVerification: true,
            error: `Sign in above to claim ${member.name}.`,
          };
        }
        if (res.status === 409 && json.error === "ACCOUNT_ALREADY_BOUND") {
          await Promise.all([refreshBootstrap(), refreshVerifiedAuth()]);
          return {
            ok: false,
            code: "ACCOUNT_ALREADY_BOUND",
            boundMember: json.boundMember,
            error:
              json.message ||
              (json.boundMember
                ? `Your verified account is already bound to ${json.boundMember.name} on this board. Choose ${json.boundMember.name} to return to your seat, or sign out to use a different account.`
                : "Your verified account is already bound to another seat on this board."),
          };
        }
        if (!res.ok) {
          return {
            ok: false,
            error: json.message || json.error || "Unable to claim that player seat.",
          };
        }
        dismissLegacyClaim();
        setLocalActorOverride(member.id);
        setProfilePickerOpen(false);
        setPickerPrompt(null);
        await refreshBootstrap();
        return { ok: true };
      } catch {
        return { ok: false, error: "Connection hiccup — please try again." };
      }
    },
    [effectiveBoardSlug, dismissLegacyClaim, refreshBootstrap, refreshVerifiedAuth]
  );

  const createAndJoinMember = useCallback(
    async (
      name: string
    ): Promise<{
      ok: boolean;
      member?: MemberDTO;
      existingMember?: MemberDTO;
      boundMember?: MemberDTO;
      code?: string;
      error?: string;
      requiresVerification?: boolean;
    }> => {
      try {
        const res = await fetch(
          `/api/b/${encodeURIComponent(effectiveBoardSlug)}/join`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name }),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          member?: MemberDTO;
          existingMember?: MemberDTO;
          boundMember?: MemberDTO;
          error?: string;
          message?: string;
        };
        if (res.status === 401 && json.error === "PLAYER_VERIFICATION_REQUIRED") {
          const refreshed = await refreshVerifiedAuth();
          setVerifiedAuth((prev) => ({
            user: null,
            providers: refreshed?.providers ?? prev?.providers ?? { discord: false },
          }));
          return {
            ok: false,
            requiresVerification: true,
            error: "Sign in above with Discord or email to add yourself to the roster.",
          };
        }
        if (res.status === 409 && json.error === "ACCOUNT_ALREADY_BOUND") {
          await Promise.all([refreshBootstrap(), refreshVerifiedAuth()]);
          return {
            ok: false,
            code: "ACCOUNT_ALREADY_BOUND",
            boundMember: json.boundMember,
            error:
              json.message ||
              (json.boundMember
                ? `Your verified account is already bound to ${json.boundMember.name} on this board. Choose ${json.boundMember.name} to return to your seat, or sign out to use a different account.`
                : "Your verified account is already bound to another seat on this board."),
          };
        }
        if (res.status === 409 && json.existingMember) {
          return {
            ok: false,
            existingMember: json.existingMember,
            error: json.message || json.error,
          };
        }
        if (!res.ok || !json.member) {
          return {
            ok: false,
            error: json.message || json.error || "Unable to add your name to the roster.",
          };
        }
        dismissLegacyClaim();
        setLocalActorOverride(json.member.id);
        setProfilePickerOpen(false);
        setPickerPrompt(null);
        await refreshBootstrap();
        return { ok: true, member: json.member };
      } catch {
        return { ok: false, error: "Connection hiccup — please try again." };
      }
    },
    [effectiveBoardSlug, dismissLegacyClaim, refreshBootstrap, refreshVerifiedAuth]
  );

  const signOutPlayer = useCallback(async () => {
    try {
      await fetch(`/api/b/${encodeURIComponent(effectiveBoardSlug)}/logout`, {
        method: "POST",
      });
    } finally {
      setLocalActorOverride(null);
      dismissLegacyClaim();
      setProfilePickerOpen(false);
      await refreshBootstrap();
      addToast("Signed out of player session.", "info");
    }
  }, [effectiveBoardSlug, dismissLegacyClaim, refreshBootstrap, addToast]);

  const setActorId = useCallback(
    (id: string | null) => {
      if (!id) {
        void signOutPlayer();
        return;
      }
      const member = bootstrap?.members.find((m) => m.id === id);
      if (member) {
        void claimMemberSeat(member);
      }
    },
    [bootstrap?.members, claimMemberSeat, signOutPlayer]
  );

  const openProfilePicker = useCallback(
    (prompt?: ProfilePickerPrompt) => {
      const validPrompt =
        prompt && typeof prompt === "object" && !("nativeEvent" in prompt)
          ? prompt
          : null;
      setPickerPrompt(validPrompt);
      pickerCallbackRef.current = validPrompt?.onSuccess;
      setProfilePickerOpen(true);
      if (requireVerifiedPlayers) {
        void refreshVerifiedAuth();
        void refreshBootstrap();
      }
    },
    [requireVerifiedPlayers, refreshVerifiedAuth, refreshBootstrap]
  );

  const openNominateModal = useCallback(
    (onSuccess?: (entry: EntryDTO) => void) => {
      if (!canWrite) {
        addToast(
          isSeasonClosed
            ? "This season is closed and crowned."
            : "This board is currently in read-only mode.",
          "info"
        );
        return;
      }
      if (!actorIdRef.current) {
        openProfilePicker({
          title: "Who's nominating this deck?",
          subtitle: "Claim your player badge so we know who threw this deck under the bus.",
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
    [canWrite, isSeasonClosed, addToast, openProfilePicker]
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

  const getOverallForEntry = useCallback(
    (entryId: string): OverallStandingDTO | null => {
      if (!bootstrap) return null;
      return bootstrap.overallStandings.find((s) => s.entry.id === entryId) ?? null;
    },
    [bootstrap]
  );

  const routes = useMemo<BoardRoutes>(() => {
    if (!normalizedSlug) {
      const defaultSlug = bootstrap?.board?.slug ?? "2026-jankies";
      return {
        isMultiTenant: false,
        lobby: "/",
        award: (id: string) => `/awards/${encodeURIComponent(id)}`,
        ceremony: "/ceremony",
        hall: "/hall",
        season: (num: number) => `/b/${encodeURIComponent(defaultSlug)}/s/${num}`,
        admin: "/admin",
      };
    }

    const activeSeasonNum = normalizedSeason ?? bootstrap?.season?.number ?? 1;
    const base = `/b/${encodeURIComponent(normalizedSlug)}`;
    return {
      isMultiTenant: true,
      lobby: normalizedSeason ? `${base}/s/${normalizedSeason}` : base,
      award: (id: string) => `${base}/s/${activeSeasonNum}/awards/${encodeURIComponent(id)}`,
      ceremony: `${base}/s/${activeSeasonNum}/ceremony`,
      hall: `${base}/hall`,
      season: (num: number) => `${base}/s/${num}`,
      admin: "/host",
    };
  }, [normalizedSlug, normalizedSeason, bootstrap?.board?.slug, bootstrap?.season?.number]);

  const value = useMemo<GalaContextValue>(
    () => ({
      bootstrap,
      loading,
      boardNotFound,
      boardSlug: normalizedSlug,
      seasonNumber: normalizedSeason,
      routes,
      buildApiUrl,
      actorId,
      actor,
      verifiedAuth,
      refreshVerifiedAuth,
      claimedMemberIds,
      writeAccess,
      canWrite,
      isSeasonClosed,
      legacyCandidate,
      confirmLegacyClaim,
      dismissLegacyClaim,
      claimingLegacy,
      setActorId,
      claimMemberSeat,
      createAndJoinMember,
      signOutPlayer,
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
      boardNotFound,
      normalizedSlug,
      normalizedSeason,
      routes,
      buildApiUrl,
      actorId,
      actor,
      verifiedAuth,
      refreshVerifiedAuth,
      claimedMemberIds,
      writeAccess,
      canWrite,
      isSeasonClosed,
      legacyCandidate,
      confirmLegacyClaim,
      dismissLegacyClaim,
      claimingLegacy,
      setActorId,
      claimMemberSeat,
      createAndJoinMember,
      signOutPlayer,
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
      <SnowTinselCanvas />
      {children}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <ProfilePickerModal
        open={profilePickerOpen}
        members={bootstrap?.members ?? []}
        currentActorId={actorId}
        boundMemberId={bootstrap?.boundMemberId ?? null}
        claimedMemberIds={claimedMemberIds}
        freeClaim={
          bootstrap?.board?.joinMode === "open_claim" &&
          !bootstrap?.board?.requireVerifiedPlayers
        }
        canWrite={canWrite}
        boardSlug={effectiveBoardSlug}
        requireVerifiedPlayers={requireVerifiedPlayers}
        verifiedAuth={verifiedAuth}
        onVerifiedAuthChange={(next) => {
          const prevUserId = verifiedAuth?.user?.id ?? null;
          setVerifiedAuth(next);
          if ((next.user?.id ?? null) !== prevUserId) {
            void refreshBootstrap();
          }
        }}
        onVerifiedSignOutComplete={async () => {
          setLocalActorOverride(null);
          dismissLegacyClaim();
          await refreshBootstrap();
          addToast("Signed out of verified account.", "info");
        }}
        title={pickerPrompt?.title}
        subtitle={pickerPrompt?.subtitle}
        onClaimMember={async (member) => {
          const res = await claimMemberSeat(member);
          if (!res.ok) return res;
          const cb = pickerCallbackRef.current;
          pickerCallbackRef.current = undefined;
          if (cb) {
            cb(member);
          } else {
            addToast(
              `Locked in as ${member.name}. Time to roast some decks.`,
              "success",
              "Player Ready"
            );
          }
          return { ok: true };
        }}
        onCreateMember={async (name) => {
          const res = await createAndJoinMember(name);
          if (res.ok && res.member) {
            const cb = pickerCallbackRef.current;
            pickerCallbackRef.current = undefined;
            addToast(
              `${res.member.name} joined the pod roster.`,
              "success",
              "New Player Added"
            );
            cb?.(res.member);
          }
          return res;
        }}
        onSignOut={actorId ? () => void signOutPlayer() : undefined}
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
        apiUrl={buildApiUrl("/api/entries")}
        onClose={() => setNominateOpen(false)}
        onNominated={async (entry) => {
          setNominateOpen(false);
          await refreshBootstrap();
          addToast(
            `${entry.deckName || entry.commanderName} is officially on the ballot.`,
            "success",
            "Deck Nominated"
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
