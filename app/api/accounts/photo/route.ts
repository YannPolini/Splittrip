import { personIsAdmin } from "@/lib/server/account-role";
import { authenticatedPerson, authenticationIsDisabled } from "@/lib/auth";
import { getDatabase } from "@/lib/database";
import { isPostcardPortrait, photoPrefix } from "@/lib/account-profile";
import { readDirectoryPhoto } from "@/lib/server/account-directory";

export function GET(request: Request) {
  const viewer = authenticatedPerson(request);
  if (!viewer && !authenticationIsDisabled()) return new Response(null, { status: 401 });
  const name = new URL(request.url).searchParams.get("username") ?? "";
  const photo = readDirectoryPhoto(getDatabase(), personIsAdmin(getDatabase(), viewer) ? null : viewer, name);
  if (typeof photo !== "string") return new Response(null, { status: 404 });
  if (isPostcardPortrait(photo)) {
    return new Response(null, { status: 307, headers: { Location: photo, "Cache-Control": "private, no-store" } });
  }
  return new Response(new Uint8Array(Buffer.from(photo.slice(photoPrefix.length), "base64")), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
