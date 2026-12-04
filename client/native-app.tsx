import { useCallback, useEffect, useState } from "react";
import { BackHandler, Pressable, StatusBar, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { tripPeopleTotals } from "@/lib/receipt-domain";
import { tripSettlement } from "@/lib/trip-settlement";
import { PersonalBalance } from "@/features/settlements/personal-balance";
import { SettlementPanel } from "@/features/settlements/settlement-panel";
import { TripDialog } from "./trip-dialog";
import { ItemEmojiPicker } from "./item-emoji-picker";
import { TripCurrencyProvider, useTripMoney } from "@/client/trip-currency";
import type { MemberProfiles } from "@/lib/account-profile";
import type { Receipt, ReceiptSnapshot, Trip } from "@/lib/model";
import { ApiError, api, errorMessage } from "./api";
import { restorePreference } from "./theme-store.native";
import { Avatar } from "./avatar";
import { loadViewer, type Viewer } from "./viewer";
import { AccountScreen } from "./account-screen";
import { AuthScreen } from "./auth-screen";
import { TripsScreen } from "./trips-screen";
import { TripEmoji } from "./trip-emoji";
import { TripPostcard } from "./postcards";
import { ReceiptRow } from "./receipt-row";
import { ShoppingListCard } from "@/app/shopping-list-card";
import { ReceiptShares, ReceiptTotal } from "./receipt-shares";
import { Action, Label, Panel, Screen, usePalette, useResolvedTheme } from "./ui";

type Route = { name: "login" | "password" | "trips" | "account" } | { name: "trip"; trip: Trip; profiles: MemberProfiles; receiptId?: string };

function NativeNavigation() {
  const [route, setRoute] = useState<Route>({ name: "trips" });
  const navigate = (name: "trips" | "account") => setRoute({ name });
  const c = usePalette();
  const scheme = useResolvedTheme();
  const back = useCallback(() => {
    if (route.name === "account") { setRoute({ name: "trips" }); return true; }
    if (route.name !== "trip") return false;
    setRoute(route.receiptId ? { name: "trip", trip: route.trip, profiles: route.profiles } : { name: "trips" });
    return true;
  }, [route]);
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", back);
    return () => listener.remove();
  }, [back]);

  const handleAuthError = useCallback((caught: unknown) => {
    if (!(caught instanceof ApiError)) return;
    if (caught.status === 401) setRoute({ name: "login" });
    else if (caught.code === "password_change_required") setRoute({ name: "password" });
  }, []);

  return <SafeAreaView style={{ flex: 1, backgroundColor: c.canvas }}>
    <StatusBar barStyle={scheme === "dark" ? "light-content" : "dark-content"} />
    {route.name === "login" || route.name === "password" ? <AuthScreen key={route.name} change={route.name === "password"}
      next={() => "/trips"} onSuccess={path => setRoute({ name: path.startsWith("/change-password") ? "password" : "trips" })} /> :
      route.name === "trip" ? <TripCurrencyProvider value={route.trip.currency}><TripReceipts key={route.trip.id} trip={route.trip} profiles={route.profiles} receiptId={route.receiptId} onTripEmoji={emoji => setRoute(current => current.name === "trip" && current.trip.id === route.trip.id ? { ...current, trip: { ...current.trip, emoji } } : current)}
        onOpen={id => setRoute({ name: "trip", trip: route.trip, profiles: route.profiles, receiptId: id })} onBack={back} onNavigate={navigate} onError={handleAuthError} /></TripCurrencyProvider> :
      route.name === "account" ? <AccountScreen onNavigate={navigate} onAuthError={handleAuthError}
        onSignedOut={() => setRoute({ name: "login" })} /> :
      <TripsScreen onLoadError={handleAuthError} onOpen={(trip, profiles) => setRoute({ name: "trip", trip, profiles })} onNavigate={navigate} />}
  </SafeAreaView>;
}

function TripReceipts({ trip, profiles, receiptId, onOpen, onBack, onNavigate, onError, onTripEmoji }: {
  onTripEmoji: (emoji?: string) => void;
  onNavigate: (name: "account" | "trips") => void;
  trip: Trip; profiles: MemberProfiles; receiptId?: string; onOpen: (id: string) => void; onBack: () => void; onError: (error: unknown) => void;
}) {
  const { money } = useTripMoney();
  const [error, setError] = useState("");
  const [viewer, setViewer] = useState<Viewer | null>(null);
  useEffect(() => {
    let active = true;
    loadViewer().then(result => { if (active) setViewer(result); }).catch(caught => { if (active) { setError(errorMessage(caught)); onError(caught); } });
    return () => { active = false; };
  }, [onError]);
  const [snapshot, setSnapshot] = useState<ReceiptSnapshot | null>(null);
  const [section, setSection] = useState<"Home" | "Receipts" | "Settle up">("Home");
  const [calculating, setCalculating] = useState(false);
  const [edit, setEdit] = useState<"emoji" | "delete" | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    api<ReceiptSnapshot>(`/api/receipts?tripId=${encodeURIComponent(trip.id)}`).then(snapshot => {
      if (active) {
        setSnapshot(snapshot);
        setError("");
      }
    }).catch(caught => { if (active) { setError(errorMessage(caught)); onError(caught); } });
    return () => { active = false; };
  }, [trip.id, reload, onError]);
  const c = usePalette();
  const receipts = snapshot?.receipts.slice().reverse().sort((a, b) => {
    if (!a.date || !b.date) return Number(Boolean(a.date)) - Number(Boolean(b.date));
    return b.date.localeCompare(a.date);
  });
  const totals = tripPeopleTotals(receipts || [], trip.members);
  const payments = snapshot?.settlementPayments ?? [];
  const summary = tripSettlement(receipts ?? [], trip.members, payments);
  const path = "?tripId=" + encodeURIComponent(trip.id);
  async function payment(method: "POST" | "DELETE", data: object, key: string) {
    if (saving || !snapshot) return false;
    setSaving(key);
    try {
      await api("/api/settlements" + path, method, data);
      setSnapshot(await api<ReceiptSnapshot>("/api/receipts" + path)); setError(""); return true;
    } catch (caught) { setError(errorMessage(caught)); return false; }
    finally { setSaving(null); }
  }
  async function changeReceipt(next: Receipt | null) {
    if (!snapshot || saving) return;
    setSaving("receipt");
    try {
      const updated = await api<ReceiptSnapshot>("/api/receipts" + path, "PUT", {
        expectedRevision: snapshot.revision, baseReceipts: snapshot.receipts,
        receipts: snapshot.receipts.flatMap(r => r.id !== receiptId ? [r] : next ? [next] : []),
      });
      setSnapshot(updated); setError(""); if (!next) onBack();
    } catch (caught) { setError(errorMessage(caught)); setReload(value => value + 1); }
    finally { setSaving(null); setEdit(null); }
  }
  const receipt = receipts?.find(entry => entry.id === receiptId);
  return <Screen title={receipt ? (receipt.emoji ? receipt.emoji + " " : "") + (receipt.merchant || "Untitled receipt") : "Trip overview"}
    onHome={() => { if (receiptId) onBack(); }}
    action={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Action quiet onPress={onBack}>{receiptId ? "Trip overview" : "All trips"}</Action>
      {viewer && <Pressable accessibilityRole="button" accessibilityLabel={`Open ${viewer.profile.displayName}'s account`}
        onPress={() => onNavigate("account")}><Avatar profile={viewer.profile} size={44} /></Pressable>}</View>}>
    {error ? <Label alert>{error}</Label> : null}
    {receipt ? <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Action quiet disabled={Boolean(receipt.locked || saving)} onPress={() => setEdit("emoji")}>Change receipt emoji</Action>
        <Action quiet danger disabled={Boolean(receipt.locked || saving) || (receipts?.length ?? 0) <= 1} onPress={() => setEdit("delete")}>Delete receipt</Action>
      </View>
      {edit === "emoji" && <ItemEmojiPicker value={receipt.emoji ?? undefined} onClose={() => setEdit(null)} onChange={emoji => void changeReceipt({ ...receipt, emoji: emoji ?? null })} />}
      {edit === "delete" && <TripDialog title="Delete receipt?" onClose={() => setEdit(null)}><Label>{receipt.merchant}</Label>
        <Action quiet onPress={() => setEdit(null)}>Cancel</Action><Action danger disabled={Boolean(saving)} onPress={() => void changeReceipt(null)}>Delete receipt</Action></TripDialog>}
      <Panel><Label title>Items</Label>
        {receipt.items.filter(item => !item.deleted).map(item =>
          <View key={item.id} style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
            <View style={{ flex: 1 }}><Label>{item.emoji ? item.emoji + " " : ""}{item.english || item.original || "Unnamed item"}</Label></View>
            <Label>{money(item.totalCents)}</Label></View>)}
        <ReceiptTotal receipt={receipt} />
      </Panel>
      <ReceiptShares receipt={receipt} people={trip.members} profiles={profiles} />
    </> : <>
      <TripPostcard trip={trip} icon={<TripEmoji trip={trip} onChange={onTripEmoji} />} />
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {(["Home", "Receipts", "Settle up"] as const).map(tab => <Action key={tab} quiet={section !== tab} selected={section === tab} onPress={() => setSection(tab)}>{tab}</Action>)}
      </View>
      {section === "Home" && viewer?.user && snapshot && <PersonalBalance person={viewer.user.person} profiles={profiles}
        summary={summary} onOpen={() => setSection("Settle up")} />}
      {section !== "Settle up" && <><Label title>{section === "Home" ? "Recent receipts" : "Receipts"}</Label>
      {!receipts && !error ? <Label>Loading receipts…</Label> : null}
      {receipts?.length === 0 && <Label muted>No receipts in this trip yet.</Label>}
      {(section === "Home" ? receipts?.slice(0, 3) : receipts)?.map(entry => <Pressable key={entry.id} accessibilityRole="button" onPress={() => onOpen(entry.id)}
        style={{ backgroundColor: c.paper, borderColor: c.line, borderWidth: 1, padding: 14, borderRadius: 12 }}><ReceiptRow receipt={entry} profiles={profiles} /></Pressable>)}
      <View><Action quiet onPress={() => setReload(value => value + 1)}>Refresh receipts</Action></View>
      </>}
      {section === "Home" && <><Panel>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flex: 1 }}><Label title>Spending by traveller</Label></View>
          <Pressable accessibilityRole="button" accessibilityLabel="How balances are calculated" onPress={() => setCalculating(true)}
            style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Label>ⓘ</Label></Pressable>
        </View>
        <Label>Trip total · {money((receipts ?? []).reduce((sum, entry) => sum + entry.totalCents, 0))}</Label>
        {trip.members.map(person => <Label key={person}>{profiles[person]?.displayName ?? person} · {money(totals.share[person])}</Label>)}
        {calculating && <TripDialog title="How balances are calculated" dismissOnBackdropPress onClose={() => setCalculating(false)}>
          {summary.unfinished.length > 0 && <Label muted>Balances use {summary.includedCount} of {summary.receiptCount} receipts.</Label>}
          {trip.members.map(person => <View key={person} style={{ gap: 4 }}>
            <Label>{profiles[person]?.displayName ?? person}</Label>
            <Label muted>Paid {money(summary.totals.paid[person])} · Share {money(summary.totals.share[person])} · Net repayments {money(summary.remaining[person] - summary.totals.offset[person])}</Label>
            <Label>{summary.remaining[person] < 0 ? "Owes" : "Gets back"} {money(Math.abs(summary.remaining[person]))}</Label>
          </View>)}
          <Action quiet onPress={() => setCalculating(false)}>Close</Action>
        </TripDialog>}
      </Panel>{viewer?.showShoppingList && <ShoppingListCard tripId={trip.id} profiles={profiles} currentPerson={viewer?.user?.person ?? null} />}</>}
      {section === "Settle up" && snapshot && <SettlementPanel summary={summary} profiles={profiles} people={trip.members}
        currentPerson={viewer?.user?.person ?? null} onOpenReceipt={onOpen}
        payments={payments} updatingKey={saving} onRecordPayment={(to, cents, key) => payment("POST", { to, cents }, key ?? "manual")}
        onDeletePayment={entry => payment("DELETE", { id: entry.id }, "payment-" + entry.id)} />}
    </>}
  </Screen>;
}

export function NativeApp() {
  const [ready, setReady] = useState(false);
  useEffect(() => { void restorePreference().then(() => setReady(true)); }, []);
  return <SafeAreaProvider>{ready && <NativeNavigation />}</SafeAreaProvider>;
}
