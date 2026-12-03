import { Pressable, Text, View } from "react-native";
import { Avatar } from "@/client/avatar";
import { ReceiptPaper, paperInk } from "@/client/receipt-paper";
import { displayFace } from "@/client/postcards";
import { memberProfile, type MemberProfiles } from "@/lib/account-profile";
import { useTripMoney } from "@/client/trip-currency";
import type { TripSettlement } from "@/lib/trip-settlement";

export function PersonalBalance({ summary, person, profiles, onOpen, fillHeight = false }: {
  summary: TripSettlement; person: string; profiles: MemberProfiles; onOpen?: () => void; fillHeight?: boolean;
}) {
  const { money } = useTripMoney();
  const net = summary.remaining[person] ?? 0;
  const rows = summary.transfers.filter(row => row.from === person || row.to === person);
  const title = net > 0 ? "You get back" : net < 0 ? "You owe" : "Your balance";
  return <ReceiptPaper title={title} stretch={fillHeight || Boolean(onOpen)}>
    <Text style={{ color: paperInk, fontFamily: displayFace, fontSize: 38, fontWeight: "700" }}>{money(Math.abs(net))}</Text>
    {rows.map(row => {
      const incoming = row.to === person;
      const profile = memberProfile(profiles, incoming ? row.from : row.to);
      return <View key={incoming ? row.from : row.to} style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <Text style={{ color: paperInk }}>{incoming ? "From" : "To"}</Text>
        <Avatar profile={profile} size={24} /><Text style={{ flex: 1, color: paperInk, fontWeight: "600" }}>{profile.displayName}</Text>
        {rows.length > 1 && <Text style={{ color: paperInk }}>{money(row.cents)}</Text>}
      </View>;
    })}
    {summary.unfinished.length > 0 && <Text style={{ color: paperInk }}>Based on {summary.includedCount} of {summary.receiptCount} receipts</Text>}
    <View style={{ marginTop: fillHeight ? "auto" : undefined, borderTopWidth: 1, borderStyle: "dashed", borderColor: "#ab9f66", paddingTop: 10, gap: 6 }}>
      {([["You paid", summary.totals.paid[person]], ["Your share", summary.totals.share[person]]] as const).map(([label, cents]) =>
        <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
          <Text style={{ color: paperInk, fontSize: 13, flexShrink: 1 }}>{label}</Text><Text style={{ color: paperInk, fontWeight: "600" }}>{money(cents ?? 0)}</Text>
        </View>)}
    </View>
    {onOpen && <Pressable accessibilityRole="button" onPress={onOpen} style={{ alignSelf: "flex-start", justifyContent: "center", minHeight: 44, marginTop: "auto" }}>
      <Text style={{ color: paperInk, fontWeight: "700", textDecorationLine: "underline" }}>View settlement</Text>
    </Pressable>}
  </ReceiptPaper>;
}
