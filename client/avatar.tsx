import { iconHint } from "./icon-hint";
import { useState } from "react";
import { Image, Platform, Text, View } from "react-native";
import { colorForPerson } from "@/lib/person-color";
import type { AccountProfile } from "@/lib/account-profile";
import { usePalette } from "./ui";

export function Avatar({ profile, size = 36, label = profile.displayName }: { profile: AccountProfile; size?: number; label?: string }) {
  const c = usePalette();
  const [failed, setFailed] = useState<string | null>(null);
  const letters = Array.from(profile.displayName.normalize("NFC").replace(/\s/gu, ""));
  const uri = profile.photo?.startsWith("/") && Platform.OS !== "web"
    ? (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "") + profile.photo : profile.photo;
  const shape = { width: size, height: size, borderRadius: size / 2, flexShrink: 0 };
  if (uri && uri !== failed) return <Image {...iconHint(label)} accessibilityLabel={label} source={{ uri }} style={shape} onError={() => setFailed(uri)} />;
  return <View {...iconHint(label)} accessible accessibilityLabel={label} style={[shape, { alignItems: "center", justifyContent: "center", backgroundColor: c.paper }]}>
    <View style={[shape, { alignItems: "center", justifyContent: "center", backgroundColor: colorForPerson(profile.displayName) + "38" }]}>
      <Text style={{ color: c.ink, fontSize: Math.round(size * .39), fontWeight: "700" }}>{letters[0]?.toUpperCase() ?? "?"}<Text style={{ fontSize: Math.round(size * .32) }}>{letters[1]?.toLowerCase()}</Text></Text>
    </View>
  </View>;
}
