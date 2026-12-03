import { Pressable, Text, View } from "react-native";
import type { AccountProfile } from "@/lib/account-profile";
import { Avatar } from "./avatar";
import { LineIcon } from "./line-icon";
import { usePalette } from "./ui";

export function PersonChoice({ profile, selected, disabled, onPress, detail }: {
  profile: AccountProfile; selected: boolean; detail?: string; disabled?: boolean; onPress: () => void;
}) {
  const c = usePalette();
  return <Pressable accessibilityRole="checkbox" aria-checked={selected} accessibilityLabel={profile.displayName} accessibilityHint={detail}
    accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
    style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 42, borderRadius: 9, borderWidth: 1,
      paddingHorizontal: 9, maxWidth: "100%", ...(detail ? { borderWidth: 0, paddingHorizontal: 5 } : {}), borderColor: selected ? c.action : c.line, backgroundColor: c.paper }}>
    <Avatar profile={profile} size={26} /><View style={{ flexShrink: 1 }}>
      <Text numberOfLines={1} style={{ fontSize: 15, color: c.ink }}>{profile.displayName}</Text>
      {detail && <Text style={{ fontSize: 13, color: c.muted }}>{detail}</Text>}
    </View>
    <View style={{ width: 15, marginStart: "auto" }}>{selected && <LineIcon name="check" size={15} color={c.action} />}</View>
  </Pressable>;
}
