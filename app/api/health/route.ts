import { getDatabase } from "@/lib/database";
import { authenticationIsDisabled, getAuthenticationConfiguration } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    getDatabase().prepare("SELECT 1").get();
    if (!authenticationIsDisabled()) {
      const configuration = getAuthenticationConfiguration();
      if ("error" in configuration) throw new Error(configuration.error);
    }
    return Response.json(
      { status: "ok" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unhealthy" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
