"use client";
import { useState } from "react";
import { useViewportWidth } from "@/client/use-viewport-width";
import { Pressable, Text, TextInput, View } from "react-native";
import { Action, Label, Panel, s, usePalette } from "@/client/ui";
import { Avatar } from "@/client/avatar";
import { LineIcon } from "@/client/line-icon";
import { displayFace } from "@/client/postcards";
import { TripDialog } from "@/client/trip-dialog";
import { PersonalBalance } from "./personal-balance";
import { useTripMoney } from "@/client/trip-currency";
import { inputMoney, viennaTimestamp } from "@/lib/format";
import { memberProfile, type AccountProfile, type MemberProfiles } from "@/lib/account-profile";
import type { Person, SettlementPayment } from "@/lib/model";
import type { TripSettlement } from "@/lib/trip-settlement";
import { settlementKey } from "@/lib/settlement";

type Props = {
  summary: TripSettlement; currentPerson: Person | null; people: readonly Person[]; profiles: MemberProfiles;
  payments: SettlementPayment[]; updatingKey: string | null;
  onRecordPayment: (to: Person, cents: number, key?: string) => Promise<boolean>;
  onDeletePayment: (payment: SettlementPayment) => Promise<boolean>; onOpenReceipt: (id: string) => void;
};

function Identity({ profile, you, caption }: { profile: AccountProfile; you: boolean; caption?: string }) {
  const c = usePalette();
  return <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 7 }}>
    <Avatar profile={profile} size={29} />
    <View style={{ flexShrink: 1, minWidth: 0 }}>
      {caption && <Text style={{ color: c.muted, fontSize: 12 }}>{caption}</Text>}
      <Text style={{ color: c.ink, fontWeight: "600", fontSize: 15 }}>{profile.displayName}{you && <Text style={{ color: c.muted, fontSize: 13 }}> (you)</Text>}</Text>
    </View>
  </View>;
}

export function SettlementPanel({ summary, currentPerson, people, profiles, payments, updatingKey,
  onRecordPayment, onDeletePayment, onOpenReceipt }: Props) {
  const { money, currency } = useTripMoney();
  const c = usePalette();
  const width = useViewportWidth();
  const wide = width >= 920;
  const compact = width < 600;
  const busy = updatingKey !== null;
  const [history, setHistory] = useState(false);
  const [draft, setDraft] = useState<{ to: string; amount: string } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [deleting, setDeleting] = useState<SettlementPayment | null>(null);
  const [failed, setFailed] = useState(false);
  const others = people.filter(person => person !== currentPerson);
  const profile = (person: string) => memberProfile(profiles, person);
  const identity = (person: string, caption?: string) => <Identity profile={profile(person)} you={person === currentPerson} caption={caption} />;
  const divider = { borderTopWidth: 1, borderColor: c.line, paddingVertical: 11, gap: 5 };
  const cell = { color: c.muted, fontSize: 12, fontWeight: "600" as const };
  const amountStyle = { color: c.ink, fontWeight: "700" as const, fontSize: 17, fontVariant: ["tabular-nums" as const] };
  const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: compact ? 5 : 12 };
  const transfers = [...summary.transfers].sort((a,b) => Number(b.from === currentPerson || b.to === currentPerson)
    - Number(a.from === currentPerson || a.to === currentPerson));
  const entries = history ? [...payments].sort((a,b) => b.paidAt.localeCompare(a.paidAt) || b.id - a.id) : transfers;
  const total = entries.reduce((sum, entry) => sum + entry.cents, 0);
  const cents = draft && /^\d+(?:[.,]\d{1,2})?$/.test(draft.amount.trim()) ? Math.round(Number(draft.amount.trim().replace(",", ".")) * 100) : 0;
  function start(to: string, value?: number) {
    setFailed(false);
    setChoosing(false);
    setDraft({ to, amount: value === undefined ? "" : inputMoney(value) });
  }
  return <View style={{ gap: 16 }}>
    <View style={{ flexDirection: wide ? "row" : "column", alignItems: "stretch", gap: 16 }}>
      <View style={{ flex: wide ? 1.8 : undefined, minWidth: 0 }}>
        <Panel style={{ padding: compact ? 14 : 22, gap: 14, flexGrow: wide ? 1 : 0 }}>
          <View style={[s.row, { justifyContent: "space-between" }]}><Label title>Trip payments</Label>
            {currentPerson && others.length > 0 && <Action disabled={busy} onPress={() => {
              const suggested = transfers.find(t => t.from === currentPerson);
              start(suggested?.to ?? others[0], suggested?.cents);
            }}>Record a payment</Action>}
          </View>
          <View style={{ ...row, alignSelf: "flex-start", gap: 2, padding: 3, borderRadius: 9, backgroundColor: c.canvas, borderColor: c.line, borderWidth: 1 }}>
            {["Outstanding", "Payment history"].map((tab, i) => <Pressable key={tab} accessibilityRole="button"
              accessibilityState={{ selected: history === Boolean(i) }} aria-pressed={history === Boolean(i)} onPress={() => setHistory(Boolean(i))}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: 6, backgroundColor: history === Boolean(i) ? c.ink : "transparent" }}>
              <Text style={{ fontWeight: "600", color: history === Boolean(i) ? c.paper : c.muted }}>{tab}</Text></Pressable>)}
          </View>
          {entries.length > 0 ? <View>
            <View style={[row, { paddingBottom: 8 }]}>
              <Text style={[cell,{flex:1}]}>From</Text><View style={{ width: 15 }} /><Text style={[cell,{flex:1}]}>To</Text>
              <Text style={[cell,{ minWidth: 68, textAlign: "right" }]}>Amount</Text>
            </View>
            {entries.map(entry => {
              const payment = "id" in entry ? entry as SettlementPayment : null;
              const mine = entry.from === currentPerson;
              return <View key={payment?.id ?? settlementKey(entry)} style={divider}>
                <View style={row}>
                  {identity(entry.from)}<Text aria-hidden style={{ width: 15, textAlign: "center", color: c.muted }}>→</Text>
                  {identity(entry.to)}<Text style={[amountStyle,{minWidth: 68, textAlign: "right"}]}>{money(entry.cents)}</Text>
                </View>
                {(payment || mine) && <View style={[s.row, { justifyContent: "space-between" }]}>
                  {payment && <Text style={{ color: c.muted, fontSize: 13 }}>{viennaTimestamp(payment.paidAt)}</Text>}
                  {mine && <Pressable accessibilityRole="button" disabled={busy}
                    accessibilityLabel={`${payment ? "Delete payment record" : "Record payment"} of ${money(entry.cents)} to ${profile(entry.to).displayName}`}
                    onPress={() => { if (payment) { setFailed(false); setDeleting(payment); } else start(entry.to, entry.cents); }}
                    style={{ marginStart: "auto", minWidth: 44, minHeight: 44, alignItems: "center", paddingHorizontal: 6, justifyContent: "center" }}>
                    {payment ? <LineIcon name="trash" color={c.danger} size={18} /> : <Text style={{ color: c.action, fontWeight: "600" }}>Record this payment</Text>}
                  </Pressable>}
                </View>}
              </View>;
            })}
            <View style={[row, { borderTopWidth: 1, borderStyle: "dashed", borderColor: c.line, paddingTop: 13, justifyContent: "space-between" }]}>
              <Label>{history ? "Total recorded" : "Still to pay"}</Label><Text style={amountStyle}>{money(total)}</Text>
            </View>
          </View> : <Label muted>{history ? "No payments recorded yet." : summary.unfinished.length ? "No payments due on the included receipts." :
            summary.receiptCount || payments.length ? "Everyone is settled up." : "Add a shared receipt to start splitting expenses."}</Label>}
          {!history && summary.unfinished.length > 0 && <View style={divider}>
            <Label muted>{summary.unfinished.length === 1 ? "One receipt excluded" : summary.unfinished.length + " receipts excluded"}</Label>
            {summary.unfinished.map(({ receipt, issues }) => <Pressable key={receipt.id} accessibilityRole="button"
              accessibilityLabel={`Open ${receipt.merchant || "Untitled receipt"}: ${issues.join(", ")}`} onPress={() => onOpenReceipt(receipt.id)}
              style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: c.action, fontWeight: "600" }}>{receipt.merchant || "Untitled receipt"}</Text>
              <Text style={{ color: c.muted }}>{issues.join(" · ")}</Text></Pressable>)}
          </View>}
        </Panel>
      </View>
      {currentPerson && <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
        <PersonalBalance person={currentPerson} profiles={profiles} summary={summary} fillHeight={wide} /></View>}
    </View>
    <Panel style={{ padding: compact ? 14 : 22 }}>
      <Label title>Traveller balances</Label>
      <View>
        {!compact && <View style={[row,{paddingBottom: 10}]}>
          {["Traveller","Paid","Share","Balance after payments"].map(label => <Text key={label} style={[cell,{flex:1,textAlign: label === "Traveller" ? "left" : "right"}]}>{label}</Text>)}
        </View>}
        {people.map(person => {
          const balance = summary.remaining[person];
          const due = balance === 0 ? "Settled" : (balance > 0 ? "Gets back " : "Owes ") + money(Math.abs(balance));
          return <View key={person} style={divider}><View style={row}>{identity(person)}
            {!compact && [summary.totals.paid[person],summary.totals.share[person]].map((v,i) => <Text key={i} style={{flex:1,textAlign:"right",color:c.ink}}>{money(v)}</Text>)}
            <Text style={{flex:1,textAlign:"right",color:c.ink,fontWeight:"600"}}>{due}</Text></View>
            {compact && <Text style={{ color: c.muted, marginStart: 36 }}>Paid {money(summary.totals.paid[person])} · Share {money(summary.totals.share[person])}</Text>}
          </View>;
        })}
      </View>
    </Panel>
    {draft && currentPerson && <TripDialog title="Record a payment" onClose={() => { if (!busy) setDraft(null); }}>
      <View style={{ backgroundColor: c.canvas, padding: 12, borderRadius: 10, gap: 10 }}>
        <View style={row}>{identity(currentPerson, "Paid by")}<Text style={{color:c.muted}}>→</Text>{identity(draft.to,"Paid to")}</View>
        {others.length > 1 && <Pressable accessibilityRole="button" aria-expanded={choosing} disabled={busy} onPress={() => setChoosing(!choosing)}
          style={{alignSelf:"flex-end",minHeight:44,justifyContent:"center"}}><Text style={{color:c.action,fontWeight:"600"}}>{choosing ? "Close recipients" : "Change recipient"}</Text></Pressable>}
        {choosing && others.map(person => <Pressable key={person} accessibilityRole="button" accessibilityLabel={profile(person).displayName}
          aria-pressed={draft.to === person} disabled={busy} style={[row,{minHeight:44,borderTopWidth:1,borderColor:c.line}]}
          onPress={() => { if (draft.to !== person) setDraft({to:person,amount:""}); setChoosing(false); }}>
          {identity(person)}{draft.to === person && <LineIcon name="check" color={c.action} size={18}/>}</Pressable>)}
      </View>
      <View style={{gap:6}}><Label>Amount paid</Label><View style={[row,{borderWidth:1,borderColor:c.line,borderRadius:8,paddingHorizontal:12}]}>
        <Text style={{fontSize:24,color:c.muted}}>{currency}</Text>
        <TextInput accessibilityLabel={`Amount paid (${currency})`} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={c.muted} selectTextOnFocus
          style={{flex:1,minWidth:0,minHeight:52,fontFamily:displayFace,fontSize:26,fontWeight:"700",color:c.ink}}
          value={draft.amount} editable={!busy} onChangeText={amount => setDraft({...draft,amount})}/>
      </View></View>
      {failed && <Label alert>Payment could not be saved. Check your payment history before trying again.</Label>}
      <View style={[s.row,{justifyContent:"flex-end"}]}><Action quiet disabled={busy} onPress={() => setDraft(null)}>Cancel</Action>
        <Action disabled={busy || cents <= 0 || cents > 100_000_000} onPress={async () => {
          if (await onRecordPayment(draft.to,cents)) { setDraft(null); setHistory(true); } else setFailed(true);
        }}>{busy ? "Saving…" : "Save payment"}</Action></View>
    </TripDialog>}
    {deleting && <TripDialog title="Delete payment record?" onClose={() => { if (!busy) setDeleting(null); }}>
      <View style={row}>{identity(deleting.from,"From")}<Text style={{color:c.muted}}>→</Text>{identity(deleting.to,"To")}</View>
      <Label>Remove this {money(deleting.cents)} entry from the trip history? The outstanding balances will update.</Label>
      {failed && <Label alert>The payment record could not be deleted. Try again.</Label>}
      <View style={[s.row,{justifyContent:"flex-end"}]}><Action quiet disabled={busy} onPress={() => setDeleting(null)}>Cancel</Action>
        <Action danger disabled={busy} onPress={async () => { if (await onDeletePayment(deleting)) setDeleting(null); else setFailed(true); }}>
          {busy ? "Deleting…" : "Delete record"}</Action></View>
    </TripDialog>}
  </View>;
}
