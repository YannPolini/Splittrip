import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { categoryOptions } from "@/lib/item-categories";
import { LineIcon } from "./line-icon";
import { api, errorMessage } from "./api";
import { Label, Panel, s, usePalette } from "./ui";

export function SplitPreferences({ initial }: { initial: string[] }) {
  const c = usePalette();
  const [excluded, setExcluded] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle(key: string) {
    if (busy) return;
    const next = excluded.includes(key) ? excluded.filter(k => k !== key) : [...excluded, key];
    setBusy(true); setError(""); setExcluded(next);
    try { await api("/api/account/profile", "PATCH", { excludedCategories: next }); }
    catch (caught) { setExcluded(excluded); setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }
  return <Panel><Label title>Default receipt splits</Label>
    <Label muted>Select the categories you share by default. You can change these on each receipt.</Label>
    <View style={s.row}>{categoryOptions.map(({ value, emoji, label }) => {
      const included = !excluded.includes(value);
      return <Pressable key={value} accessibilityRole="button" accessibilityLabel={label} aria-pressed={included}
        accessibilityState={{ selected: included, disabled: busy }} disabled={busy} onPress={() => void toggle(value)}
        style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7,
          paddingHorizontal: 13, borderRadius: 22, borderWidth: 1, borderColor: included ? c.action : c.line,
          backgroundColor: included ? c.paper : c.canvas, opacity: pressed ? .85 : 1 })}>
        <Text accessible={false} aria-hidden style={{ fontSize: 17, opacity: included ? 1 : .65 }}>{emoji}</Text>
        <Text style={{ color: included ? c.ink : c.muted, fontWeight: included ? "700" : "500" }}>{label}</Text>
        {included && <LineIcon name="check" size={15} color={c.action} />}
      </Pressable>;
    })}</View>
    {error && <Label alert>{error}</Label>}
  </Panel>;
}
