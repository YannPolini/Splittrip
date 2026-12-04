import { iconHint } from "./icon-hint";
import { TripArt, displayFace } from "./postcards";
import { defaultTripCurrency, money, type TripCurrency } from "@/lib/currency";
import { tripEmojis } from "@/lib/item-emojis";
import { ItemEmojiPicker } from "./item-emoji-picker";
import { CurrencyField } from "./currency-field";
import { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { Avatar } from "./avatar";
import { LineIcon } from "./line-icon";
import { PersonChoice } from "./person-choice";
import { profilesForTrip, memberProfile, type MemberProfiles, type AccountProfile } from "@/lib/account-profile";
import { TripDialog } from "./trip-dialog";
import { tripCovers, type TripCover, type Trip } from "@/lib/model";
import { api, errorMessage } from "./api";
import { AppShell, useDesktopLayout, type Navigate } from "./app-shell";
import { Action, AddButton, Field, Label, Panel, s, usePalette } from "./ui";

type Entry = Trip & { canDelete: boolean; receiptCount: number; totalCents: number };
type Traveller = AccountProfile & { username: string };
export type Library = { canSuggestEmoji: boolean; currentPerson: string | null; trips: Entry[]; availableMembers: string[]; profiles: Record<string, Traveller> };
type Props = {
  initialLibrary?: Library;
  onOpen: (trip: Trip, profiles: MemberProfiles) => void;
  tripHref?: (trip: Trip) => string;
  onNavigate?: Navigate;
  onLoadError?: (error: unknown) => void;
};


export function TripsScreen({ onOpen, tripHref, onNavigate, onLoadError, initialLibrary }: Props) {
  const [library, setLibrary] = useState<Library | null>(initialLibrary ?? null);
  const [reload, setReload] = useState(0);
  const [traveller, setTraveller] = useState<Traveller | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState<string | null>();
  const [pickingEmoji, setPickingEmoji] = useState(false);
  const [currency, setCurrency] = useState<TripCurrency>(defaultTripCurrency);
  const [cover, setCover] = useState<TripCover>("valencia");
  const [members, setMembers] = useState<string[]>([]);
  const [remove, setRemove] = useState<Entry | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const desktop = useDesktopLayout();
  const c = usePalette();
  const profile = library?.currentPerson ? library.profiles[library.currentPerson] : library ? undefined : null;
  useEffect(() => {
    if (initialLibrary && !reload) return;
    let active = true;
    api<Library>("/api/trips").then(result => { if (active) setLibrary(result); })
      .catch(caught => { if (active) { setError(errorMessage(caught)); onLoadError?.(caught); } });
    return () => { active = false; };
  }, [initialLibrary, reload, onLoadError]);

  async function create() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const result = await api<Library & { trip: Trip }>("/api/trips", "POST", { name, members, cover, currency, emoji });
      setLibrary(result); setName(""); setMembers([]); setCreating(false); onOpen(result.trip, profilesForTrip(result.trip, result.profiles));
    } catch (caught) { setError(errorMessage(caught)); onLoadError?.(caught); }
    finally { setBusy(false); }
  }
  async function confirmDelete() {
    if (busy || !remove || confirmation !== remove.name) return;
    setBusy(true); setError("");
    try {
      const result = await api<Library>("/api/trips", "DELETE", { tripId: remove.id, confirmation });
      setLibrary(result); setNotice(`${remove.name} was deleted. A safety snapshot was created first.`); setRemove(null);
    } catch (caught) { setError(errorMessage(caught)); onLoadError?.(caught); }
    finally { setBusy(false); }
  }
  function closeDialog() {
    if (busy) return;
    setCreating(false); setRemove(null); setConfirmation(""); setError(""); setName(""); setMembers([]);
  }
  return <AppShell fillContent={library?.trips.length === 0} profile={profile} current="trips" title="Your trips" onNavigate={onNavigate}
    action={library ? <AddButton label="New trip" onPress={() => { setError(""); setNotice(""); setCover("valencia"); setEmoji(undefined); setCurrency(defaultTripCurrency); setMembers(library.currentPerson ? [library.currentPerson] : []); setCreating(true); }} /> : undefined}>
    {error && !creating && !remove ? <Label alert>{error}</Label> : null}
    {notice ? <Label>{notice}</Label> : null}
    {!library ? (error ? <Action onPress={() => { setError(""); setReload(reload + 1); }}>Retry</Action> : <Label muted>Loading trips…</Label>) : <>
      {!library.trips.length ? <View style={{ flexGrow: 1, minHeight: 170, alignItems: "center", justifyContent: "center", gap: 12 }}>
        <View style={{ transform: [{ rotate: "-8deg" }] }}>
          <LineIcon name="postcard" size={80} strokeWidth={0.85} color={c.action} />
        </View>
        <Text style={{ color: c.muted, fontSize: 15, fontWeight: "500" }}>No trips yet</Text>
      </View> : <View nativeID="trip-library-grid" style={Platform.OS === "web" ? undefined : { flexDirection: desktop ? "row" : "column", flexWrap: "wrap", justifyContent: "space-between", rowGap: 20 }}>
        {library.trips.map(trip => {
          const receiptCountLabel = `${trip.receiptCount} ${trip.receiptCount === 1 ? "receipt" : "receipts"}`;
          const tripTotal = money(trip.totalCents, trip.currency);
          const tripProfiles = profilesForTrip(trip, library.profiles);
          return <Panel key={trip.id} style={{ width: Platform.OS === "web" ? "100%" : desktop ? "49%" : "100%", padding: 0, gap: 0, overflow: "hidden" }}>
        <Pressable {...(tripHref ? { href: tripHref(trip) } : {})} accessibilityRole={tripHref ? "link" : "button"}
          accessibilityLabel={`Open ${trip.name}, ${receiptCountLabel}, ${tripTotal}`} onPress={tripHref ? undefined : () => onOpen(trip, tripProfiles)}
          style={({ pressed }) => ({ opacity: pressed ? .8 : 1 })}>
          <TripArt trip={trip} />
          <View {...(Platform.OS === "web" ? { dataSet: { tripCardCaption: "" } } : {})} style={{ padding: 16, paddingBottom: 12 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} {...iconHint(trip.name)}
              style={{ fontFamily: displayFace, fontSize: Platform.OS === "web" ? undefined : desktop ? 32 : 28, fontStyle: "italic", fontWeight: "700", color: c.ink }}>
              {trip.emoji ? trip.emoji + " " : ""}{trip.name}
            </Text>
            <View style={[s.row, { marginTop: 6 }]}>
              <Text style={{ color: c.muted, flex: 1 }}>{receiptCountLabel}</Text>
              <Text style={{ color: c.ink, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{tripTotal}</Text>
            </View>
          </View>
        </Pressable>
        <View style={[s.bar, { marginHorizontal: 16, marginTop: "auto", marginBottom: 0, paddingVertical: 6, borderTopWidth: 1, borderColor: c.line, gap: 8 }]}>
        <View pointerEvents="box-none" style={[s.row, { flex: 1, columnGap: 12, rowGap: 4 }]}>{trip.members.map(person => {
          const account = Object.hasOwn(tripProfiles, person) ? tripProfiles[person] : undefined;
          const profile = account ?? { displayName: person, photo: null };
          return <Pressable key={person} pointerEvents={account ? "auto" : "none"} disabled={!account} accessibilityRole={account ? "button" : undefined}
            accessibilityLabel={account ? `View ${profile.displayName}'s profile` : person}
            onPress={account ? () => setTraveller(account) : undefined}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 7, minHeight: 44, maxWidth: "100%", opacity: pressed ? .7 : 1 })}>
            <Avatar profile={profile} size={32} /><Text style={{ color: c.ink, fontSize: 15, flexShrink: 1 }}>{profile.displayName}</Text>
          </Pressable>;
        })}</View>
          {trip.canDelete && <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${trip.name}`}
            onPress={() => { setError(""); setNotice(""); setRemove(trip); }}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><LineIcon name="trash" color={c.danger} /></Pressable>}
        </View>
      </Panel>;
        })}</View>}
      {traveller && <TripDialog title={traveller.displayName} onClose={() => setTraveller(null)}>
        <View style={s.row}><Avatar profile={traveller} size={60} /><Label>@{traveller.username}</Label></View>
        <Action quiet onPress={() => setTraveller(null)}>Close</Action>
      </TripDialog>}
      {creating && pickingEmoji && <ItemEmojiPicker choices={tripEmojis} value={emoji ?? undefined}
        onChange={choice => setEmoji(choice ?? null)} onClose={() => setPickingEmoji(false)} />}
      {creating && !pickingEmoji && <TripDialog title="New trip" onClose={closeDialog} dismissOnBackdropPress footer={
        <View style={[s.row, { justifyContent: "flex-end", borderTopWidth: 1, borderColor: c.line, paddingVertical: 12, paddingHorizontal: 20 }]}>
          <Action quiet disabled={busy} onPress={closeDialog}>Cancel</Action>
          <Action disabled={busy || !name.trim()} onPress={create}>{busy ? "Creating…" : "Create trip"}</Action></View>
      }>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
          <View style={{ gap: 6 }}>
            <Label>Emoji</Label>
            <Pressable accessibilityRole="button" accessibilityLabel="Choose trip emoji" disabled={busy}
              onPress={() => setPickingEmoji(true)} style={{ width: 52, height: 46, borderWidth: 1, borderColor: c.line,
                borderRadius: 10, alignItems: "center", justifyContent: "center" }}>
              {emoji ? <Text style={{ fontSize: 26 }}>{emoji}</Text> : emoji === null
                ? <Text style={{ color: c.muted, fontSize: 22 }}>∅</Text> : <LineIcon name="face" color={c.muted} size={18} />}
            </Pressable>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}><Field label="Trip name" value={name} onChangeText={setName}
            editable={!busy} placeholder="e.g. Italy 2027" maxLength={80} /></View>
        </View>
        {emoji === undefined && library.canSuggestEmoji && <Label muted>Leave the emoji blank to let AI pick one from the trip name.</Label>}
        <CurrencyField value={currency} disabled={busy} onChange={setCurrency} />
        <Label>Cover illustration</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 }}>
          {(Object.keys(tripCovers) as TripCover[]).map(key => <Pressable key={key} accessibilityRole="button"
            accessibilityLabel={tripCovers[key] + " cover"} aria-pressed={cover === key} disabled={busy} onPress={() => setCover(key)}
            style={{ width: "49%", overflow: "hidden", borderWidth: 2, borderRadius: 10, borderColor: cover === key ? c.action : c.line }}>
            <TripArt trip={{ id: key, name: tripCovers[key], cover: key }} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 5, paddingHorizontal: 8 }}>
              <Text style={{ color: c.ink, fontWeight: "600" }}>{tripCovers[key]}</Text>
              {cover === key && <LineIcon name="check" size={16} color={c.action} />}
            </View>
          </Pressable>)}
        </View>
        <Label>Who’s going?</Label>
        <View style={s.row}>{library.availableMembers.map(person => {
          const selected = members.includes(person);
          return <PersonChoice key={person} profile={memberProfile(library.profiles, person)} selected={selected} disabled={busy || person === library.currentPerson}
            onPress={() => setMembers(current => current.includes(person) ? current.filter(member => member !== person) : [...current, person])} />;
        })}</View>
        {error ? <Label alert>{error}</Label> : null}
      </TripDialog>}
      {remove && <TripDialog title={`Delete ${remove.name}?`} onClose={closeDialog}>
        <Label muted>This deletes receipts, balances, payments, shopping items and history for everyone on this trip. A safety snapshot is created first.</Label>
        <Field label={`Type “${remove.name}” to confirm`} value={confirmation} onChangeText={setConfirmation} autoCorrect={false} />
        {error ? <Label alert>{error}</Label> : null}
        <View style={s.row}><Action quiet disabled={busy} onPress={closeDialog}>Cancel</Action>
          <Action quiet danger disabled={busy || confirmation !== remove.name} onPress={confirmDelete}>Delete permanently</Action></View>
      </TripDialog>}
    </>}
  </AppShell>;
}
