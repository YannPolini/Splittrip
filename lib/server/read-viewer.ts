import { aiCapabilities } from "./ai-provider";
import { getDatabase } from "@/lib/database";
import type { AuthUser } from "@/lib/auth-store";

export function readViewer(user: AuthUser) {
  const profile = getDatabase().prepare("SELECT display_name AS displayName, photo, show_shopping_list FROM account_profiles WHERE username = ?").get(user.username);
  const excludedCategories = getDatabase().prepare("SELECT category FROM account_split_exclusions WHERE username = ? ORDER BY category").all(user.username).map(row => String(row.category));
  return { user, ai: aiCapabilities(), excludedCategories, profile: { displayName: String(profile?.displayName ?? user.person), photo: typeof profile?.photo === "string" ? profile.photo : null }, showShoppingList: profile?.show_shopping_list !== 0 };
}
