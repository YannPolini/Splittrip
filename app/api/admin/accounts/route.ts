import { personIsAdmin } from "@/lib/server/account-role";
import { accountDirectory } from "@/lib/server/account-directory";
import { getDatabase } from "@/lib/database";
import { authenticatedPerson, authenticationIsDisabled } from "@/lib/auth";
import {
  defaultRecoveryPasswordIsConfigured,
  createAccount,
  resetTravelerPassword,
  deleteAccount,
  listAdminAccounts,
  resetAccountToDefaultPassword,
  setAccountDisabled,
  setDefaultRecoveryPassword,
} from "@/lib/auth-store";

export const dynamic = "force-dynamic";

const jsonHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
};

function adminDenied(request: Request) {
  if (authenticationIsDisabled() || personIsAdmin(getDatabase(), authenticatedPerson(request))) return null;
  return Response.json(
    { error: "Administrator access required." },
    { status: 403, headers: jsonHeaders },
  );
}

function accountState() {
  return {
    defaultPasswordConfigured: defaultRecoveryPasswordIsConfigured(),
    accounts: listAdminAccounts(),
  };
}

export async function GET(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  const state = accountState();
  const profiles = Object.fromEntries(accountDirectory(getDatabase(), null).map(account => [account.person, account.profile]));
  return Response.json({ ...state, profiles }, { headers: jsonHeaders });
}

export async function PUT(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json() as { password?: unknown };
    const result = setDefaultRecoveryPassword(
      typeof body.password === "string" ? body.password : "",
    );
    if ("error" in result) {
      return Response.json(result, { status: 400, headers: jsonHeaders });
    }
    return Response.json(accountState(), { headers: jsonHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to set the default password.";
    return Response.json({ error: message }, { status: 500, headers: jsonHeaders });
  }
}

export async function POST(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json() as { action?: unknown; person?: unknown; username?: unknown };
    if (body.action === "create") {
      const result = createAccount(
        typeof body.person === "string" ? body.person : "",
        typeof body.username === "string" ? body.username : "",
      );
      if ("error" in result) return Response.json(result, { status: 400, headers: jsonHeaders });
      return Response.json({ ...accountState(), createdPerson: result.user.person }, { status: 201, headers: jsonHeaders });
    }
    if (typeof body.person !== "string") {
      return Response.json({ error: "Select a valid account." }, { status: 400, headers: jsonHeaders });
    }
    if (body.action === "reset-temporary") {
      const result = resetTravelerPassword(body.person);
      return Response.json(result, { status: "error" in result ? 400 : 200, headers: jsonHeaders });
    }
    const result = resetAccountToDefaultPassword(body.person);
    if ("error" in result) {
      return Response.json(result, { status: 400, headers: jsonHeaders });
    }
    return Response.json(
      {
        ...accountState(),
        resetPerson: result.user.person,
        signedOutCurrentUser: authenticatedPerson(request) === result.user.person,
      },
      { headers: jsonHeaders },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to reset the account.";
    return Response.json({ error: message }, { status: 500, headers: jsonHeaders });
  }
}

export async function DELETE(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const result = deleteAccount(typeof body?.person === "string" ? body.person : "");
  return Response.json(result, { status: "error" in result ? 400 : 200, headers: jsonHeaders });
}

export async function PATCH(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json() as { person?: unknown; disabled?: unknown };
    if (typeof body.person !== "string" || typeof body.disabled !== "boolean") {
      return Response.json({ error: "Select a valid account state." }, { status: 400, headers: jsonHeaders });
    }
    const result = setAccountDisabled(body.person, body.disabled);
    if ("error" in result) return Response.json(result, { status: 400, headers: jsonHeaders });
    return Response.json(accountState(), { headers: jsonHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update the account.";
    return Response.json({ error: message }, { status: 500, headers: jsonHeaders });
  }
}
