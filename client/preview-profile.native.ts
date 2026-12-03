import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AccountProfile } from "@/lib/account-profile";
export async function readPreviewShopping() { return (await AsyncStorage.getItem("splittrip-preview-shopping")) !== "hidden"; }
export async function writePreviewShopping(visible: boolean) { await AsyncStorage.setItem("splittrip-preview-shopping", visible ? "visible" : "hidden"); }
const key = "splittrip-preview-profile";
export async function readPreview(): Promise<AccountProfile | null> {
  const saved = await AsyncStorage.getItem(key);
  return saved ? JSON.parse(saved) : null;
}
export async function writePreview(profile: AccountProfile) {
  await AsyncStorage.setItem(key, JSON.stringify(profile));
}
