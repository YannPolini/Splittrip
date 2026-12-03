import { api } from "./api";
import type { AccountProfile } from "@/lib/account-profile";
import { readPreview, readPreviewShopping, writePreviewShopping } from "./preview-profile";

export type Viewer = {
  user: { username: string; person: string; isAdmin: boolean } | null;
  authenticationDisabled?: boolean;
  profile: AccountProfile;
  showShoppingList: boolean;
  ai?: { scans: boolean; choices: boolean };
  excludedCategories?: string[];
};

export async function loadViewer(): Promise<Viewer> {
  const viewer = await api<Viewer>("/api/account/profile");
  if (!viewer.authenticationDisabled) return viewer;
  return { ...viewer, profile: await readPreview() ?? { displayName: "Traveller", photo: null }, showShoppingList: await readPreviewShopping() };
}

export async function saveShoppingPreference(viewer: Viewer, showShoppingList: boolean) {
  if (viewer.authenticationDisabled) await writePreviewShopping(showShoppingList);
  else await api("/api/account/profile", "PATCH", { showShoppingList });
}
