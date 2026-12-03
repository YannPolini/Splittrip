import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { deleteAuthSession } from "@/lib/auth-store";

export async function POST(request: NextRequest) {
  deleteAuthSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const response = NextResponse.json(
    { redirectTo: "/login" },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    expires: new Date(0),
    httpOnly: true,
    path: "/",
    sameSite: "strict",
  });
  return response;
}
