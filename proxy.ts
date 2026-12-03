import { isPostcardPortrait } from "@/lib/account-profile";
import { NextResponse, type NextRequest } from "next/server";
import {
  authenticationIsDisabled,
  getAuthenticationConfiguration,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";
import { authenticateSession } from "@/lib/auth-store";
import {
  DEVELOPMENT_LOGS_IDENTITY,
  hasLogsAccess,
  LOGS_ACCESS_COOKIE_NAME,
} from "@/lib/logs-access";

function secure(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}

function isProtectedLogsPath(pathname: string) {
  const logsPage = pathname === "/logs" || pathname.startsWith("/logs/");
  const logsApi = pathname === "/api/logs" || pathname.startsWith("/api/logs/");
  return logsPage || (logsApi && pathname !== "/api/logs/unlock");
}

function isAdminPath(pathname: string) {
  return pathname === "/admin" || pathname.startsWith("/admin/") ||
    pathname === "/api/admin" || pathname.startsWith("/api/admin/");
}

function adminAccessDenied(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return secure(NextResponse.json({ error: "Administrator access required." }, {
      status: 403,
    }));
  }
  return secure(NextResponse.redirect(new URL("/account", request.url)));
}

function logsAccessDenied(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return secure(NextResponse.json({ error: "Spin the spending wheel to unlock the activity log." }, {
      status: 403,
    }));
  }
  return secure(NextResponse.redirect(new URL("/", request.url)));
}

function requestHasLogsAccess(request: NextRequest, identity: string) {
  return hasLogsAccess(request.cookies.get(LOGS_ACCESS_COOKIE_NAME)?.value, identity);
}

const publicBrandFiles = new Set([
  "/splittrip-wordmark.png", "/splittrip-lockup.png", "/favicon.svg", "/site.webmanifest",
  "/postcards/valencia.jpg", "/postcards/vienna.jpg", "/postcards/tyrol.jpg", "/postcards/tuscany.jpg",
  "/apple-touch-icon.png", "/apple-touch-icon-light.png", "/apple-touch-icon-dark.png",
  "/home-icon.css", "/home-icon/cream", "/home-icon/light", "/home-icon/dark", "/icon-192.png", "/icon-512.png",
]);

export async function proxy(request: NextRequest) {
  if (publicBrandFiles.has(request.nextUrl.pathname) || isPostcardPortrait(request.nextUrl.pathname)) return NextResponse.next();
  if (request.nextUrl.pathname === "/register" || request.nextUrl.pathname === "/api/auth/register") {
    return secure(NextResponse.next());
  }
  if (authenticationIsDisabled()) {
    if (isProtectedLogsPath(request.nextUrl.pathname) &&
        !requestHasLogsAccess(request, DEVELOPMENT_LOGS_IDENTITY)) {
      return logsAccessDenied(request);
    }
    return secure(NextResponse.next());
  }

  const configuration = getAuthenticationConfiguration();
  if ("error" in configuration) {
    return secure(new NextResponse(`Splittrip authentication is not configured. ${configuration.error}`, {
      status: 503,
    }));
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = authenticateSession(token);
  if (session) {
    const changingPassword =
      request.nextUrl.pathname === "/change-password" ||
      request.nextUrl.pathname === "/api/auth/change-password" ||
      request.nextUrl.pathname === "/api/auth/logout";
    if (session.user.mustChangePassword && !changingPassword) {
      if (request.nextUrl.pathname.startsWith("/api/")) {
        return secure(NextResponse.json(
          { error: "Password change required.", code: "password_change_required" },
          { status: 403 },
        ));
      }
      const changeUrl = new URL("/change-password", request.url);
      changeUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
      return secure(NextResponse.redirect(changeUrl));
    }

    if (isProtectedLogsPath(request.nextUrl.pathname) &&
        !requestHasLogsAccess(request, session.user.username)) {
      return logsAccessDenied(request);
    }

    if (isAdminPath(request.nextUrl.pathname) && !session.user.isAdmin) {
      return adminAccessDenied(request);
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-splittrip-user", session.user.username);
    requestHeaders.set("x-splittrip-person", encodeURIComponent(session.user.person));
    const response = secure(NextResponse.next({ request: { headers: requestHeaders } }));
    if (session.refreshCookie && token) {
      const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
      response.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        maxAge: SESSION_MAX_AGE_SECONDS,
        path: "/",
        sameSite: "strict",
        secure: forwardedProtocol === "https" || request.nextUrl.protocol === "https:",
      });
    }
    return response;
  }

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return secure(NextResponse.json({ error: "Authentication required." }, { status: 401 }));
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return secure(NextResponse.redirect(loginUrl));
}

export const config = {
  matcher: ["/((?!api/health|api/auth/login|login|_next/static|_next/image|favicon.ico).*)"],
};
