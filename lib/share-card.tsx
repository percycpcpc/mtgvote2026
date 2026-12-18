import fs from "node:fs/promises";
import path from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import { getAwardHeroImage } from "./award-art";

export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 630;

export interface WinnerShareCardData {
  mode: "crowned" | "in_progress" | "no_winner";
  boardSlug: string;
  boardName: string;
  seasonNumber: number;
  seasonTitle: string;
  awardNumber: number;
  awardTitle: string;
  artKey: number | null;
  displayHost: string;
  closedDateLabel?: string | null;
  winner?: {
    deckName: string;
    commanderName: string;
    pilotName: string;
    pilotColor: string;
    totalScore: number;
    upvoteCount: number | null;
  } | null;
}

const assetBytesCache = new Map<string, Buffer>();
const pngDataUriCache = new Map<string, string>();
const MAX_CACHED_OG_ASSETS = 4;

function rememberAsset<T>(cache: Map<string, T>, key: string, value: T): void {
  if (cache.size >= MAX_CACHED_OG_ASSETS && !cache.has(key)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

async function loadPublicAssetBytes(
  publicPath: string,
  requestUrl?: string
): Promise<Buffer | null> {
  const cleanRel = publicPath.replace(/^\/+/, "");
  const cached = assetBytesCache.get(cleanRel);
  if (cached) return cached;

  // Prefer direct filesystem read on Node runtime (fast, works behind proxies and in unit tests)
  try {
    const diskPath = path.join(process.cwd(), "public", cleanRel);
    const bytes = await fs.readFile(diskPath);
    rememberAsset(assetBytesCache, cleanRel, bytes);
    return bytes;
  } catch {
    // Fall back to HTTP fetch relative to request.url when bundled without local public/ on cwd
  }

  if (requestUrl) {
    try {
      const targetUrl = new URL(`/${cleanRel}`, requestUrl);
      const res = await fetch(targetUrl);
      if (res.ok) {
        const arr = await res.arrayBuffer();
        const bytes = Buffer.from(arr);
        rememberAsset(assetBytesCache, cleanRel, bytes);
        return bytes;
      }
    } catch {
      // Ignore asset fetch errors and render safe fallback
    }
  }

  return null;
}

async function loadAwardPngDataUri(
  artKey: number | null,
  requestUrl?: string
): Promise<string | null> {
  if (!artKey) return null;
  const hero = getAwardHeroImage(artKey);
  if (!hero?.png) return null;

  const cached = pngDataUriCache.get(hero.png);
  if (cached) return cached;

  const bytes = await loadPublicAssetBytes(hero.png.replace("/awards/", "/awards/og/"), requestUrl);
  if (!bytes) return null;

  const uri = `data:image/png;base64,${bytes.toString("base64")}`;
  rememberAsset(pngDataUriCache, hero.png, uri);
  return uri;
}

export function resolveShareFooterHost(requestUrl?: string): string {
  const envUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim();
  const raw = envUrl || requestUrl || "https://mtgvote2026.crimsondesign.pro";
  try {
    const u = new URL(raw);
    if (u.hostname === "localhost" || u.hostname === "127.0.0.1") {
      return "mtgvote2026.crimsondesign.pro";
    }
    return u.host;
  } catch {
    return "mtgvote2026.crimsondesign.pro";
  }
}

function truncateText(text: string, maxLen: number): string {
  const clean = String(text ?? "").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}...`;
}

function CrownSvg({ color = "#0E172A", size = 20 }: { color?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M3 18L4.8 7.5L9.5 11.5L12 5L14.5 11.5L19.2 7.5L21 18H3Z"
        fill={color}
      />
      <rect x="3" y="19.5" width="18" height="2" rx="1" fill={color} />
    </svg>
  );
}

function SaltSvg({ color = "#FF64AC", size = 20 }: { color?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M8 6H16L17.5 20H6.5L8 6Z" stroke={color} strokeWidth="2.2" fill="#2B1428" />
      <path d="M9 6C9 4.2 10.3 3 12 3C13.7 3 15 4.2 15 6H9Z" fill={color} />
      <circle cx="10.5" cy="11.5" r="1.2" fill={color} />
      <circle cx="13.5" cy="13.5" r="1.2" fill={color} />
      <circle cx="11.5" cy="16" r="1.2" fill={color} />
    </svg>
  );
}

function TrophyFallbackSvg() {
  return (
    <svg
      width="124"
      height="124"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M16 12H48V24C48 33 41 40 32 40C23 40 16 33 16 24V12Z"
        fill="#16223C"
        stroke="#C3FB56"
        strokeWidth="3.5"
      />
      <path d="M16 16H8C8 24 11 28 16 28" stroke="#48E3F5" strokeWidth="3.5" />
      <path d="M48 16H56C56 24 53 28 48 28" stroke="#48E3F5" strokeWidth="3.5" />
      <path d="M32 40V50" stroke="#C3FB56" strokeWidth="4" />
      <rect x="20" y="50" width="24" height="6" rx="2" fill="#FF64AC" />
      <circle cx="32" cy="24" r="5" fill="#C3FB56" />
    </svg>
  );
}

/**
 * Renders a 1200x630 Bracket Battle PNG winner card using `next/og` (`ImageResponse`).
 * Safe for both crowned awards and non-leaking open-season previews.
 */
export async function renderWinnerShareCard(
  data: WinnerShareCardData,
  options?: { requestUrl?: string; cacheControl?: string }
): Promise<ImageResponse> {
  const [bungeeBytes, spaceBytes, artDataUri] = await Promise.all([
    loadPublicAssetBytes("fonts/Bungee.ttf", options?.requestUrl),
    loadPublicAssetBytes("fonts/SpaceGrotesk.ttf", options?.requestUrl),
    loadAwardPngDataUri(data.artKey, options?.requestUrl),
  ]);

  const fonts: Array<{
    name: string;
    data: ArrayBuffer;
    weight?: 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
    style?: "normal" | "italic";
  }> = [];

  if (bungeeBytes) {
    fonts.push({
      name: "Bungee",
      data: bungeeBytes.buffer.slice(
        bungeeBytes.byteOffset,
        bungeeBytes.byteOffset + bungeeBytes.byteLength
      ) as ArrayBuffer,
      weight: 400,
      style: "normal",
    });
  }
  if (spaceBytes) {
    fonts.push({
      name: "SpaceGrotesk",
      data: spaceBytes.buffer.slice(
        spaceBytes.byteOffset,
        spaceBytes.byteOffset + spaceBytes.byteLength
      ) as ArrayBuffer,
      weight: 700,
      style: "normal",
    });
  }

  const displayFont = bungeeBytes ? "Bungee" : "sans-serif";
  const bodyFont = spaceBytes ? "SpaceGrotesk" : displayFont;

  const awardCode = `AWARD ${String(Math.max(1, data.awardNumber)).padStart(2, "0")}`;
  const awardTitleUpper = truncateText(data.awardTitle.toUpperCase(), 54);
  const footerUrl = `${data.displayHost}/b/${data.boardSlug}`;

  const winnerDeckTitle = data.winner
    ? truncateText(data.winner.deckName || data.winner.commanderName, 44)
    : "";
  const winnerDeckFontSize =
    winnerDeckTitle.length > 32 ? 36 : winnerDeckTitle.length > 22 ? 42 : 48;
  const showCommanderSub = Boolean(
    data.winner &&
      data.winner.deckName &&
      data.winner.deckName.trim().toLowerCase() !==
        data.winner.commanderName.trim().toLowerCase()
  );

  const badgeLabel =
    data.mode === "crowned"
      ? "CROWNED WINNER"
      : data.mode === "no_winner"
        ? "NO WINNER"
        : "VOTING IN PROGRESS";
  const badgeBg =
    data.mode === "crowned"
      ? "#C3FB56"
      : data.mode === "no_winner"
        ? "#1E2D4D"
        : "#FF64AC";
  const badgeFg = data.mode === "no_winner" ? "#48E3F5" : "#0E172A";

  return new ImageResponse(
    (
      <div
        style={{
          width: SHARE_CARD_WIDTH,
          height: SHARE_CARD_HEIGHT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0E172A",
          backgroundImage:
            "linear-gradient(135deg, #0A1122 0%, #0E172A 52%, #191B3A 100%)",
          color: "#F2F6FF",
          padding: "28px 36px 24px 36px",
          border: "6px solid #48E3F5",
          boxSizing: "border-box",
          fontFamily: bodyFont,
          position: "relative",
        }}
      >
        {/* TOP HEADER BAR */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "2px solid #223557",
            paddingBottom: 16,
            gap: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              flex: 1,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "6px 12px",
                backgroundColor: "#0A1020",
                border: "2px solid #48E3F5",
                borderRadius: 4,
                color: "#48E3F5",
                fontFamily: displayFont,
                fontSize: 18,
                letterSpacing: "0.04em",
                flexShrink: 0,
              }}
            >
              {awardCode}
            </div>
            <div
              style={{
                display: "flex",
                fontFamily: displayFont,
                fontSize: 22,
                color: "#F2F6FF",
                letterSpacing: "0.02em",
                lineHeight: 1.15,
              }}
            >
              {awardTitleUpper}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              borderRadius: 4,
              backgroundColor: badgeBg,
              color: badgeFg,
              fontFamily: displayFont,
              fontSize: 16,
              border: data.mode === "no_winner" ? "2px solid #48E3F5" : "none",
              flexShrink: 0,
            }}
          >
            {data.mode === "crowned" ? <CrownSvg color="#0E172A" size={18} /> : null}
            <span>{badgeLabel}</span>
          </div>
        </div>

        {/* MAIN 2-COLUMN HERO STAGE */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flex: 1,
            gap: 32,
            paddingTop: 18,
            paddingBottom: 18,
          }}
        >
          {/* LEFT TEXT COLUMN */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              width: 676,
              flexShrink: 0,
            }}
          >
            {data.mode === "crowned" && data.winner ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 12,
                  width: "100%",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontFamily: displayFont,
                    fontSize: 16,
                    color: "#FF64AC",
                    letterSpacing: "0.08em",
                  }}
                >
                  AND THE JANKY GOES TO...
                </div>

                <div
                  style={{
                    display: "flex",
                    fontFamily: displayFont,
                    fontSize: winnerDeckFontSize,
                    color: "#FFFFFF",
                    lineHeight: 1.08,
                    textShadow: "4px 4px 0px #0A1020",
                    width: "100%",
                  }}
                >
                  {winnerDeckTitle}
                </div>

                {showCommanderSub ? (
                  <div
                    style={{
                      display: "flex",
                      fontFamily: bodyFont,
                      fontSize: 22,
                      fontWeight: 700,
                      color: "#48E3F5",
                      width: "100%",
                    }}
                  >
                    {`Commander: ${truncateText(data.winner.commanderName, 54)}`}
                  </div>
                ) : null}

                {/* Pilot chip */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    marginTop: 4,
                    padding: "8px 16px",
                    borderRadius: 6,
                    backgroundColor: "#0A1020",
                    border: "2px solid #2A3F66",
                  }}
                >
                  <div
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 9999,
                      backgroundColor: data.winner.pilotColor || "#48E3F5",
                    }}
                  />
                  <span
                    style={{
                      fontFamily: bodyFont,
                      fontSize: 22,
                      fontWeight: 700,
                      color: "#F2F6FF",
                    }}
                  >
                    {`Pilot: ${truncateText(data.winner.pilotName, 28)}`}
                  </span>
                </div>

                {/* Score + Table Salt badges */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 16,
                    marginTop: 8,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      padding: "10px 20px",
                      borderRadius: 4,
                      backgroundColor: "#C3FB56",
                      color: "#0E172A",
                      fontFamily: displayFont,
                      fontSize: 26,
                      boxShadow: "4px 4px 0px #48E3F5",
                    }}
                  >
                    {`${data.winner.totalScore} PTS`}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      padding: "10px 18px",
                      borderRadius: 4,
                      backgroundColor: "#2B1428",
                      border: "2px solid #FF64AC",
                      color: "#FF64AC",
                      fontFamily: displayFont,
                      fontSize: 20,
                    }}
                  >
                    <SaltSvg color="#FF64AC" size={20} />
                    <span>
                      {data.winner.upvoteCount !== null
                        ? `TABLE SALT +${data.winner.upvoteCount}`
                        : "OFFICIAL CROWN"}
                    </span>
                  </div>
                </div>
              </div>
            ) : data.mode === "no_winner" ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 14,
                  width: "100%",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontFamily: displayFont,
                    fontSize: 16,
                    color: "#48E3F5",
                    letterSpacing: "0.08em",
                  }}
                >
                  OFFICIAL ARCHIVED RESULT
                </div>
                <div
                  style={{
                    display: "flex",
                    fontFamily: displayFont,
                    fontSize: 44,
                    color: "#FFFFFF",
                    lineHeight: 1.1,
                    width: "100%",
                  }}
                >
                  NO WINNER CROWNED
                </div>
                <div
                  style={{
                    display: "flex",
                    fontFamily: bodyFont,
                    fontSize: 22,
                    color: "#BECDE2",
                    lineHeight: 1.4,
                    width: "100%",
                  }}
                >
                  No nominee reached the 3-distinct-supporter threshold in this category before the
                  season closed.
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 14,
                  width: "100%",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontFamily: displayFont,
                    fontSize: 16,
                    color: "#48E3F5",
                    letterSpacing: "0.08em",
                  }}
                >
                  SEALED BALLOT BOX
                </div>
                <div
                  style={{
                    display: "flex",
                    fontFamily: displayFont,
                    fontSize: 38,
                    color: "#FFFFFF",
                    lineHeight: 1.14,
                    width: "100%",
                  }}
                >
                  VOTING IN PROGRESS — CHECK THE BALLOT
                </div>
                <div
                  style={{
                    display: "flex",
                    fontFamily: bodyFont,
                    fontSize: 21,
                    color: "#BECDE2",
                    lineHeight: 1.4,
                    width: "100%",
                  }}
                >
                  Tallies stay sealed until the host closes the season and crowns official winners.
                </div>
                <div
                  style={{
                    display: "flex",
                    marginTop: 6,
                    padding: "10px 18px",
                    borderRadius: 4,
                    backgroundColor: "#C3FB56",
                    color: "#0E172A",
                    fontFamily: displayFont,
                    fontSize: 19,
                    boxShadow: "4px 4px 0px #48E3F5",
                  }}
                >
                  CAST YOUR TOP 3 + TABLE SALT
                </div>
              </div>
            )}
          </div>

          {/* RIGHT AWARD MASCOT BANNER CARD */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 416,
              backgroundColor: "#0A1020",
              border: "3px solid #48E3F5",
              borderRadius: 6,
              boxShadow: "10px 10px 0px #FF64AC",
              overflow: "hidden",
              flexShrink: 0,
            }}
          >
            {artDataUri ? (
              <img
                src={artDataUri}
                alt={data.awardTitle}
                width={410}
                height={232}
                style={{
                  width: 410,
                  height: 232,
                  objectFit: "cover",
                }}
              />
            ) : (
              <div
                style={{
                  width: 410,
                  height: 232,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#111C33",
                }}
              >
                <TrophyFallbackSvg />
              </div>
            )}

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                padding: "14px 16px",
                borderTop: "2px solid #223557",
                backgroundColor: "#0E172A",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontFamily: displayFont,
                  fontSize: 13,
                  color: "#C3FB56",
                  letterSpacing: "0.06em",
                }}
              >
                {`SEASON ${data.seasonNumber} · ${truncateText(data.seasonTitle.toUpperCase(), 28)}`}
              </div>
              <div
                style={{
                  display: "flex",
                  fontFamily: bodyFont,
                  fontSize: 18,
                  fontWeight: 700,
                  color: "#F2F6FF",
                }}
              >
                {truncateText(data.boardName, 34)}
              </div>
              {data.closedDateLabel ? (
                <div
                  style={{
                    display: "flex",
                    fontFamily: bodyFont,
                    fontSize: 14,
                    color: "#93A8C7",
                  }}
                >
                  {`Crowned ${data.closedDateLabel}`}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* FOOTER BAR */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "2px solid #223557",
            paddingTop: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              fontFamily: bodyFont,
              fontSize: 18,
              fontWeight: 700,
              color: "#BECDE2",
            }}
          >
            <span style={{ color: "#C3FB56", fontFamily: displayFont }}>JANKIES</span>
            <span>•</span>
            <span>{truncateText(data.boardName, 36)}</span>
          </div>

          <div
            style={{
              display: "flex",
              fontFamily: displayFont,
              fontSize: 16,
              color: "#48E3F5",
              letterSpacing: "0.03em",
            }}
          >
            {truncateText(footerUrl, 52)}
          </div>
        </div>
      </div>
    ),
    {
      width: SHARE_CARD_WIDTH,
      height: SHARE_CARD_HEIGHT,
      fonts,
      headers: {
        "Cache-Control":
          options?.cacheControl ??
          (data.mode === "in_progress"
            ? "private, no-store"
            : "public, max-age=3600, s-maxage=86400"),
      },
    }
  );
}
