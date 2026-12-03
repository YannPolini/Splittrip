import { authenticationIsDisabled } from "@/lib/auth";
import { firstRunRequired } from "@/lib/auth-store";
import { getDatabase } from "@/lib/database";
import { registrationSettings } from "@/lib/server/registration";

export function publicRegistrationState(db = getDatabase()) {
  const { mode, accountLimit, activeAccounts } = registrationSettings(db);
  return {
    setupRequired: !authenticationIsDisabled() && firstRunRequired(db),
    mode,
    full: accountLimit !== null && activeAccounts >= accountLimit,
  };
}
