import { iconHint } from "./icon-hint";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { tripEmojis } from "@/lib/item-emojis";
import type { Trip } from "@/lib/model";
import { api, errorMessage } from "./api";
import { ItemEmojiPicker } from "./item-emoji-picker";
import { LineIcon } from "./line-icon";

export function TripEmoji({ trip, onChange }: { trip: Trip; onChange: (emoji?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(emoji?: string) {
    setSaving(true); setError("");
    try {
      await api("/api/trips", "PATCH", { tripId: trip.id, emoji: emoji ?? null });
      onChange(emoji);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setSaving(false); }
  }
  return <View style={{ gap: 4 }}>
    <Pressable {...iconHint("Change trip emoji")} accessibilityRole="button" accessibilityLabel="Change trip emoji" disabled={saving} onPress={() => setOpen(true)}
      style={{ minWidth: 52, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "#74948a" }}>
      {trip.emoji ? <Text style={{ fontSize: 38, lineHeight: 46 }}>{trip.emoji}</Text> : <LineIcon name="face" color="#fff4ba" size={18} />}
    </Pressable>
    {Boolean(error) && <Text accessibilityRole="alert" style={{ maxWidth: 140, color: "#fff4ba" }}>{error}</Text>}
    {open && <ItemEmojiPicker choices={tripEmojis} value={trip.emoji} onChange={save} onClose={() => setOpen(false)} />}
  </View>;
}
