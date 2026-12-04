"use client";
import { LineIcon } from "@/client/line-icon";
import { Pressable, Text, View } from "react-native";
import { Label, Panel, s, usePalette } from "@/client/ui";
import { allocateCents } from "@/lib/allocations";
import { useTripMoney } from "@/client/trip-currency";
import { shortDate } from "@/lib/format";
import type { Person, Receipt } from "@/lib/model";

type Props = { onOpenReceipt: (id: string) => void; person: Person; receipts: Receipt[]; };

export function PersonBreakdown({ onOpenReceipt, person, receipts }: Props) {
  const { money } = useTripMoney();
  const c = usePalette();
  const entries = receipts.map(receipt => {
    const items = receipt.items.filter(item => !item.deleted)
      .map(item => ({ item, cents: allocateCents(item)[person] })).filter(row => row.cents > 0);
    return { receipt, items, cents: items.reduce((sum, row) => sum + row.cents, 0) };
  }).filter(row => row.items.length);
  if (!entries.length) return <Label muted>No shared items on this trip yet.</Label>;
  return <Panel style={{ gap: 16 }}>
    {entries.map(({ receipt, items, cents }) => <View key={receipt.id}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open receipt from ${receipt.merchant || "unknown merchant"}, ${money(cents)} share`}
        onPress={() => onOpenReceipt(receipt.id)} style={({ pressed }) => [s.row, { minHeight: 48, flexWrap: "nowrap", opacity: pressed ? .72 : 1 }]}>
        <View style={{ flex: 1, minWidth: 0 }}><Text style={{ color: c.ink, fontSize: 17, fontWeight: "700" }}>{receipt.merchant || "Untitled receipt"}</Text>
          <Label muted>{shortDate(receipt.date)}</Label></View>
        <Text style={{ color: c.ink, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(cents)}</Text>
        <LineIcon name="next" size={16} color={c.muted} />
      </Pressable>
      {items.map(({ item, cents: share }) => <View key={item.id} style={[s.row, { flexWrap: "nowrap", borderTopWidth: 1, borderColor: c.line, paddingVertical: 8, paddingRight: 24 }]}>
        <View style={{ flex: 1, minWidth: 0 }}><Label>{item.english || item.original || "Unnamed item"}</Label>
          {item.original && item.english && item.original !== item.english && <Label muted>{item.original}</Label>}
          {item.quantity !== 1 && <Label muted>{item.quantity} × {money(item.unitCents)}</Label>}</View>
        <Text style={{ color: c.ink, fontVariant: ["tabular-nums"] }}>{money(share)}</Text></View>)}
    </View>)}
  </Panel>;
}
