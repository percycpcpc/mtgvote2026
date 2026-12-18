import { NextRequest, NextResponse } from "next/server";
import {
  HOST_COOKIE_NAME,
  buildHostCookieHeaderOptions,
  resolveBaseUrl,
  verifyAndConsumeMagicLink,
} from "@/lib/host-auth";
import { validateSafeReturnPath } from "@/lib/safe-return-path";

export const dynamic = "force-dynamic";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderConfirmHtml(params: { token?: string; error?: string }): string {
  const safeToken = escapeHtml(params.token ?? "");
  const safeError = params.error ? escapeHtml(params.error) : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Sign in — Jankies</title>
  <style>
    @font-face {
      font-family: "Bungee";
      src: url("/fonts/Bungee.ttf") format("truetype");
      font-display: swap;
    }
    @font-face {
      font-family: "Space Grotesk";
      src: url("/fonts/SpaceGrotesk.ttf") format("truetype");
      font-display: swap;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background-color: #0e172a;
      background-image:
        linear-gradient(rgba(173, 206, 255, 0.045) 1px, transparent 1px),
        linear-gradient(90deg, rgba(173, 206, 255, 0.045) 1px, transparent 1px);
      background-size: 42px 42px;
      color: #f2f6ff;
      font-family: "Space Grotesk", system-ui, sans-serif;
    }
    .card {
      width: min(460px, 100%);
      background: #1a2842;
      border: 2px solid #48e3f5;
      border-radius: 4px;
      box-shadow: 6px 6px 0 #ff65a5;
      padding: 28px 26px;
      text-align: center;
    }
    .eyebrow {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #48e3f5;
      margin-bottom: 8px;
    }
    h1 {
      font-family: "Bungee", Impact, sans-serif;
      font-weight: 400;
      font-size: 26px;
      margin: 0 0 10px;
      color: #f2f6ff;
      text-shadow: 3px 3px 0 #be407f;
      line-height: 1.15;
    }
    p {
      margin: 0 0 22px;
      font-size: 15px;
      line-height: 1.5;
      color: #becde2;
    }
    .error {
      margin: 0 0 20px;
      padding: 10px 12px;
      background: #0c1528;
      border: 1px solid #ff65a5;
      border-radius: 4px;
      color: #ff65a5;
      font-weight: 600;
      font-size: 14px;
    }
    .btn {
      display: inline-block;
      width: 100%;
      padding: 13px 20px;
      background: #c3fb56;
      color: #0e172a;
      border: 2px solid #0e172a;
      border-radius: 4px;
      box-shadow: 4px 4px 0 #48e3f5;
      font-family: "Bungee", Impact, sans-serif;
      font-size: 15px;
      letter-spacing: 0.04em;
      cursor: pointer;
      text-decoration: none;
    }
    .btn:hover { transform: translate(-1px, -1px); }
    .link {
      display: inline-block;
      margin-top: 16px;
      color: #48e3f5;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">⚄ JANKIES SIGN-IN</div>
    <h1>CONFIRM SIGN-IN</h1>
    ${
      safeError
        ? `<div class="error" role="alert">${safeError}</div>
           <p>Request a fresh magic link from your sign-in screen.</p>
           <a class="btn" href="/host">Back to Sign-In</a>`
        : `<p>Click below to complete your sign-in. This confirmation step keeps email security scanners from consuming your link.</p>
           <form method="POST" action="/api/host/auth/verify">
             <input type="hidden" name="token" value="${safeToken}" />
             <button type="submit" class="btn">Sign in</button>
           </form>
           <a class="link" href="/host">Cancel and return</a>`
    }
  </main>
</body>
</html>`;
}

/**
 * GET renders a confirmation page with a POST form so mail link scanners cannot consume the token.
 */
export async function GET(request: NextRequest) {
  const token = (request.nextUrl.searchParams.get("token") ?? "").trim();
  if (!token) {
    return new NextResponse(
      renderConfirmHtml({ error: "Missing sign-in token in link." }),
      {
        status: 400,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
        },
      }
    );
  }

  return new NextResponse(renderConfirmHtml({ token }), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function POST(request: NextRequest) {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const isJson = contentType.includes("application/json");

  let token = "";
  try {
    if (isJson) {
      const body = (await request.json()) as { token?: unknown };
      token = typeof body?.token === "string" ? body.token.trim() : "";
    } else if (
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data")
    ) {
      const form = await request.formData();
      const raw = form.get("token");
      token = typeof raw === "string" ? raw.trim() : "";
    } else {
      const text = await request.text();
      if (text.trim().startsWith("{")) {
        const parsed = JSON.parse(text) as { token?: unknown };
        token = typeof parsed?.token === "string" ? parsed.token.trim() : "";
      } else {
        const params = new URLSearchParams(text);
        token = (params.get("token") ?? "").trim();
      }
    }
  } catch {
    token = "";
  }

  if (!token) {
    if (isJson) {
      return NextResponse.json({ error: "Sign-in token is required." }, { status: 400 });
    }
    return new NextResponse(
      renderConfirmHtml({ error: "Missing sign-in token." }),
      {
        status: 400,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
        },
      }
    );
  }

  try {
    const result = await verifyAndConsumeMagicLink(token);
    if (!result.ok) {
      if (isJson) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return new NextResponse(renderConfirmHtml({ error: result.error }), {
        status: 400,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
        },
      });
    }

    const cookieOptions = buildHostCookieHeaderOptions(result.expiresAt);
    const redirectTo = validateSafeReturnPath(result.redirectPath) ?? "/host";

    if (isJson) {
      const res = NextResponse.json(
        {
          ok: true,
          redirectTo,
          user: {
            id: result.user.id,
            email: result.user.email,
            name: result.user.name,
            trialUsedAt: result.user.trialUsedAt
              ? result.user.trialUsedAt.toISOString()
              : null,
          },
        },
        {
          status: 200,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
      res.cookies.set(HOST_COOKIE_NAME, result.sessionToken, cookieOptions);
      return res;
    }

    const redirectUrl = new URL(redirectTo, resolveBaseUrl(request));
    const res = NextResponse.redirect(redirectUrl, 303);
    res.headers.set("Cache-Control", "private, no-store");
    res.cookies.set(HOST_COOKIE_NAME, result.sessionToken, cookieOptions);
    return res;
  } catch (err) {
    console.error("POST /api/host/auth/verify failed:", err);
    if (isJson) {
      return NextResponse.json(
        { error: "Unable to complete sign-in right now." },
        { status: 500 }
      );
    }
    return new NextResponse(
      renderConfirmHtml({ error: "Unable to complete sign-in right now. Please try again." }),
      {
        status: 500,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
        },
      }
    );
  }
}
