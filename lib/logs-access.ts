import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const LOGS_ACCESS_COOKIE_NAME = "splittrip_logs_access";
export const LOGS_ACCESS_MAX_AGE_SECONDS = 5 * 60;
export const DEVELOPMENT_LOGS_IDENTITY = "development";

type LogsAccessPayload = {
  identity: string;
  expiresAt: number;
  nonce: string;
};

function signingSecret() {
  return process.env.SPLITTRIP_SESSION_SECRET ?? "splittrip-development-logs-access-secret";
}

function signature(payload: string) {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

export function createLogsAccessToken(identity: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({
    identity,
    expiresAt: Math.floor(now / 1000) + LOGS_ACCESS_MAX_AGE_SECONDS,
    nonce: randomBytes(12).toString("base64url"),
  } satisfies LogsAccessPayload)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function hasLogsAccess(token: string | undefined, identity: string, now = Date.now()) {
  if (!token || token.length > 512) return false;
  const [payloadText, providedSignature, extra] = token.split(".");
  if (!payloadText || !providedSignature || extra) return false;
  const expectedSignature = signature(payloadText);
  const expected = Buffer.from(expectedSignature);
  const provided = Buffer.from(providedSignature);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return false;

  try {
    const payload = JSON.parse(Buffer.from(payloadText, "base64url").toString("utf8")) as Partial<LogsAccessPayload>;
    return payload.identity === identity &&
      typeof payload.expiresAt === "number" &&
      payload.expiresAt > Math.floor(now / 1000) &&
      typeof payload.nonce === "string" &&
      payload.nonce.length >= 12;
  } catch {
    return false;
  }
}

export function logsAccessCookieIsSecure(request: Request) {
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwardedProtocol === "https" || new URL(request.url).protocol === "https:";
}
