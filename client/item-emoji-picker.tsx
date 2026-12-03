import { iconHint } from "./icon-hint";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { filterEmojis, itemEmojis } from "@/lib/item-emojis";
import { TripDialog } from "./trip-dialog";
import { LineIcon } from "./line-icon";
import { Label, usePalette } from "./ui";

export function ItemEmojiPicker({ value, onChange, onClose, choices = itemEmojis }: {
  choices?: Record<string, string>; value?: string; onChange: (emoji?: string) => void; onClose: () => void;
}) {
  const c = usePalette();
  const [query, setQuery] = useState("");
  const [gridWidth, setGridWidth] = useState(0);
  const matching = filterEmojis(choices, query);
  // Size the grid using the whole collection, including the first "No emoji" cell.
  const count = Object.keys(choices).length + 1;
  let columns = Math.max(1, Math.floor((gridWidth + 4) / 48));
  while (count % columns !== 0) columns--;
  const cellWidth = gridWidth ? Math.floor((gridWidth - (columns - 1) * 4) / columns) : 44;
  function choose(emoji?: string) { onChange(emoji); onClose(); }
  return <TripDialog title="Choose an emoji" onClose={onClose} dismissOnBackdropPress header={
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 12, paddingBottom: 0 }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", paddingLeft: 12, gap: 8,
        borderRadius: 10, backgroundColor: c.canvas, borderColor: c.line, borderWidth: 1 }}>
        <LineIcon name="search" size={18} color={c.muted} />
        <TextInput accessibilityLabel="Search emojis" placeholder="Search emojis" placeholderTextColor={c.muted}
          value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none"
          style={{ flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, color: c.ink, borderRadius: 9 }} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Close icon picker" onPress={onClose}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <LineIcon name="close" size={20} color={c.muted} />
      </Pressable>
    </View>
  }>
    <View onLayout={event => setGridWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>{!query.trim() && <Pressable accessibilityRole="button" {...iconHint("No emoji")} accessibilityLabel="No emoji" aria-pressed={!value}
      onPress={() => choose()} style={{ width: cellWidth, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1,
        borderRadius: 8, borderColor: !value ? c.action : c.line, backgroundColor: c.canvas }}>
      <Text style={{ color: c.muted, fontSize: 24 }}>∅</Text></Pressable>}{matching.map(([emoji, label]) => <Pressable key={emoji} {...iconHint(label)} accessibilityRole="button"
      accessibilityLabel={label} aria-pressed={value === emoji} onPress={() => choose(emoji)}
      style={({ pressed }) => ({ width: cellWidth, height: 44, borderWidth: 1, borderRadius: 8, justifyContent: "center", alignItems: "center",
        borderColor: value === emoji ? c.action : "transparent", backgroundColor: pressed || value === emoji ? c.canvas : c.paper })}>
      <Text style={{ fontSize: 23 }}>{emoji}</Text>
    </Pressable>)}</View>
    {!matching.length && <Label muted>No matching emojis</Label>}
  </TripDialog>;
}
