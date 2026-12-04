import { iconHint } from "./icon-hint";
import { Platform, Text, View } from "react-native";
import { usePalette } from "./ui";
import { Avatar } from "./avatar";
import { memberProfile, type MemberProfiles } from "@/lib/account-profile";
import { receiptIssues } from "@/lib/receipt-domain";
import { LineIcon } from "./line-icon";
import { useTripMoney } from "@/client/trip-currency";
import { shortDate } from "@/lib/format";
import type { Receipt } from "@/lib/model";

export function ReceiptRow({ receipt, profiles }: { receipt: Receipt; profiles: MemberProfiles }) {
  const { money } = useTripMoney();
  const { payer, merchant, date, totalCents } = receipt;
  const profile = payer ? memberProfile(profiles, payer) : null;
  const c = usePalette();
  const web = Platform.OS === "web";
  const issues = receiptIssues(receipt);
  const title = merchant || "Untitled receipt";
  return <View {...(web ? { dataSet: { receiptRow: "" } } : {})} style={{ flexDirection: "row", alignItems: "center", gap: web ? undefined : 8, width: "100%" }}>
    {receipt.emoji && <Text {...iconHint(title)} accessible={false} style={{ fontSize: 26, textAlign: "center", width: web ? undefined : 30 }}>{receipt.emoji}</Text>}
    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 22 }}>
        <Text numberOfLines={2} {...iconHint(title)} style={{ color: c.ink, minWidth: 0, flexShrink: 1, fontSize: 16, fontWeight: "700" }}>{title}</Text>
        {issues.length > 0 && <Text numberOfLines={1} accessibilityLabel={issues.join(", ")} {...iconHint(issues.join(" · "))}
          style={{ color: c.danger, backgroundColor: c.canvas, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2, fontSize: 12, fontWeight: "600" }}>
          {issues[0]}{issues.length > 1 ? ` +${issues.length - 1}` : ""}
        </Text>}
        {receipt.locked && <View accessible accessibilityLabel="Locked" {...iconHint("Locked")}><LineIcon name="lock" size={14} color={c.muted} /></View>}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 22 }}>
        {profile && <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Avatar profile={profile} size={22} /></View>}
        <Text numberOfLines={2} style={{ color: c.muted, fontSize: 13, flex: 1 }}>{[date && shortDate(date), profile && "Paid by " + profile.displayName].filter(Boolean).join(" · ")}</Text>
      </View>
    </View>
    <Text numberOfLines={1} style={{ color: c.ink, fontWeight: "700", fontSize: 16, fontVariant: ["tabular-nums"] }}>{money(totalCents)}</Text>
  </View>;
}
