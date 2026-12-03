"use client";
import { Avatar } from "@/client/avatar";
import type { AccountProfile } from "@/lib/account-profile";
import { View } from "react-native";
import { Action, Label, Panel, s } from "@/client/ui";
import { allocateCents } from "@/lib/allocations";
import { useTripMoney } from "@/client/trip-currency";
import { shortDate } from "@/lib/format";
import type { Person, Receipt } from "@/lib/model";

type Props = { onOpenReceipt: (id: string) => void; person: Person; profile: AccountProfile; receipts: Receipt[]; totalCents: number };

export function PersonBreakdown({ onOpenReceipt, person, profile, receipts, totalCents }: Props) {
  const { money } = useTripMoney();
  const entries = receipts.map(receipt => {
    const items = receipt.items.filter(item => !item.deleted)
      .map(item => ({ item, cents: allocateCents(item)[person] })).filter(row => row.cents > 0);
    return { receipt, items, cents: items.reduce((sum, row) => sum + row.cents, 0) };
  }).filter(row => row.items.length);
  return <View style={{ padding: 18, gap: 12 }}>
    <Panel><View style={s.row}><Avatar profile={profile} size={32} /><Label title>{profile.displayName} · {money(totalCents)}</Label></View>
      <Label muted>{entries.reduce((sum, row) => sum + row.items.length, 0)} items across {entries.length} receipts</Label></Panel>
    {entries.map(({ receipt, items, cents }) => <Panel key={receipt.id}><Label title>{receipt.merchant || "Untitled receipt"}</Label>
      <Label>{shortDate(receipt.date)} · {profile.displayName}’s share {money(cents)}</Label>
      {items.map(({ item, cents: share }) => <View key={item.id} style={s.row}>
        <View style={{ flex: 1 }}><Label>{item.english || "Unnamed item"}</Label>
          <Label muted>{item.original || "No original name"} · {item.quantity} × {money(item.unitCents)}</Label></View>
        <Label>{money(share)}</Label></View>)}
      <Action quiet onPress={() => onOpenReceipt(receipt.id)}>Open receipt</Action></Panel>)}
  </View>;
}
