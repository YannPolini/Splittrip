import { useState, useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import { getPreference, savePreference, subscribePreference } from "./theme-store";
import { LineIcon } from "./line-icon";
import { Label, usePalette } from "./ui";
import type { ThemePreference } from "./theme-preference";

const choices = { system: "System", light: "Light", dark: "Dark" } as const;
const systemPreference = (): ThemePreference => "system";

export function AppearancePanel() {
  const c = usePalette();
  const preference = useSyncExternalStore(subscribePreference, getPreference, systemPreference);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function select(value: ThemePreference) {
    setSaving(true);
    setError("");
    try { await savePreference(value); }
    catch { setError("Could not save your appearance setting. Try again."); }
    finally { setSaving(false); }
  }
  return <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
    <Label>Appearance</Label>
    <View style={{ flexDirection: "row", flexGrow: 1, flexBasis: 265, maxWidth: 360, padding: 4, gap: 4, backgroundColor: c.canvas, borderRadius: 12, borderWidth: 1, borderColor: c.line }}>
      {(Object.keys(choices) as ThemePreference[]).map(value => {
        const active = preference === value;
        return <Pressable key={value} accessibilityRole="button" accessibilityLabel={choices[value]} aria-pressed={active}
          disabled={saving} onPress={() => void select(value)}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44,
            backgroundColor: active ? c.paper : "transparent", borderRadius: 8, borderWidth: 1, borderColor: active ? c.line : "transparent" }}>
          <LineIcon name={value} size={18} color={active ? c.action : c.muted} />
          <Text style={{ color: active ? c.action : c.muted, fontWeight: active ? "700" : "500" }}>{choices[value]}</Text>
        </Pressable>;
      })}
    </View>
    {error ? <Label alert>{error}</Label> : null}
  </View>;
}
