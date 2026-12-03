import type { AccountProfile } from "@/lib/account-profile";
export async function readPreviewShopping() { return window.localStorage.getItem("splittrip-preview-shopping") !== "hidden"; }
export async function writePreviewShopping(visible: boolean) { window.localStorage.setItem("splittrip-preview-shopping", visible ? "visible" : "hidden"); }
const key = "splittrip-preview-profile";
export async function readPreview(): Promise<AccountProfile | null> {
  const saved = window.localStorage.getItem(key);
  return saved ? JSON.parse(saved) : null;
}
export async function writePreview(profile: AccountProfile) {
  window.localStorage.setItem(key, JSON.stringify(profile));
}
