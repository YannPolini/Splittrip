import { Text, View } from "react-native";
import { memberProfile, type MemberProfiles } from "@/lib/account-profile";
import { useTripMoney } from "@/client/trip-currency";
import type { Receipt } from "@/lib/model";
import { receiptIssues, receiptShares } from "@/lib/receipt-domain";
import { Avatar } from "./avatar";
import { ReceiptPaper, paperInk } from "./receipt-paper";
import { usePalette } from "./ui";

function balanceStatus(receipt: Receipt, itemTotal: number, money: (cents: number) => string) {
  const remaining = receipt.totalCents - itemTotal;
  if (!receipt.payer) return "Choose who paid";
  if (remaining > 0) return money(remaining) + " left to enter";
  if (remaining < 0) return money(-remaining) + " over total";
  if (!receipt.items.some(item => !item.deleted)) return "";
  return receiptIssues(receipt).join(" · ") || "Balanced";
}

export function ReceiptTotal({ receipt }: { receipt: Receipt }) {
  const { money } = useTripMoney();
  const c = usePalette();
  const itemTotal = receipt.items.reduce((sum, item) => item.deleted ? sum : sum + item.totalCents, 0);
  const status = balanceStatus(receipt, itemTotal, money);
  return <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 14, gap: 4 }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
      <Text style={{ color: c.ink, fontWeight: "600", fontSize: 18 }}>Item subtotal</Text>
      <Text style={{ color: c.ink, fontWeight: "700", fontSize: 22, fontVariant: ["tabular-nums"] }}>{money(itemTotal)}</Text>
    </View>
    <Text accessibilityLiveRegion="polite" style={{ color: c.muted, textAlign: "right", fontSize: 14, display: status ? "flex" : "none" }}>{status}</Text>
  </View>;
}

export function ReceiptShares({ receipt, people, profiles }: { receipt: Receipt; profiles: MemberProfiles; people: readonly string[] }) {
  const { money } = useTripMoney();
  const shares = receiptShares(receipt, people);
  return <ReceiptPaper title="Everyone’s share">
    <View style={{ borderTopWidth: 1, borderColor: "#ab9f66", borderStyle: "dashed", paddingTop: 8, gap: 8 }}>
      {people.map(person => {
        const profile = memberProfile(profiles, person);
        return <View key={person} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Avatar profile={profile} size={30} />
          <Text style={{ flex: 1, color: paperInk, fontSize: 15 }}>{profile.displayName}{person === receipt.payer && <Text style={{ fontSize: 13 }}> (payer)</Text>}</Text>
          <Text style={{ color: paperInk, fontWeight: "700" }}>{money(shares[person])}</Text>
        </View>;
      })}
    </View>
    <View style={{ borderTopWidth: 1, borderColor: "#b4a773", paddingTop: 12, marginTop: 3, flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
      <Text style={{ color: paperInk, fontWeight: "700" }}>Receipt total</Text>
      <Text style={{ color: paperInk, fontSize: 22, fontWeight: "700" }}>{money(receipt.totalCents)}</Text>
    </View>
  </ReceiptPaper>;
}
