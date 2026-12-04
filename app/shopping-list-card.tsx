"use client";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api, errorMessage } from "@/client/api";
import { Avatar } from "@/client/avatar";
import { iconHint } from "@/client/icon-hint";
import { ItemEmojiPicker } from "@/client/item-emoji-picker";
import { LineIcon } from "@/client/line-icon";
import { TripDialog } from "@/client/trip-dialog";
import { Action, Label, Panel, usePalette } from "@/client/ui";
import { memberProfile, type MemberProfiles } from "@/lib/account-profile";
import { colorForPerson } from "@/lib/person-color";
import type { ShoppingListItem } from "@/lib/model";

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Vienna" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });

function useShoppingList(tripId: string) {
  const endpoint = `/api/shopping-list?tripId=${encodeURIComponent(tripId)}`;
  const [items, setItems] = useState<ShoppingListItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<ShoppingListItem[]>([]);
  const nextLocalId = useRef(-1);
  const createsInFlight = useRef(0);
  const newestPendingId = items?.reduce((latest, item) => item.emojiPending ? Math.max(latest, item.id) : latest, 0) ?? 0;
  const version = useRef(0);
  const writing = useRef(false);

  useEffect(() => {
    let active = true;
    let loading = false;
    async function refresh() {
      if (!active || loading || writing.current || createsInFlight.current || AppState.currentState === "background") return;
      const start = version.current;
      loading = true;
      try {
        const result = await api<{ items: ShoppingListItem[] }>(endpoint);
        if (active && start === version.current) setItems(result.items);
      } catch (caught) {
        if (active && start === version.current) setError(errorMessage(caught));
      } finally { loading = false; }
    }
    void refresh();
    const timer = setInterval(refresh, 3000);
    // Briefly poll faster while a decision is in flight, then resume normal trip sync.
    const fastTimer = newestPendingId ? setInterval(refresh, 400) : undefined;
    const stopFastTimer = fastTimer ? setTimeout(() => clearInterval(fastTimer), 6000) : undefined;
    const listener = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    return () => { active = false; clearInterval(timer); clearInterval(fastTimer); clearTimeout(stopFastTimer); listener.remove(); };
  }, [endpoint, newestPendingId]);

  async function create(text: string, emoji: string | null | undefined, addedBy: string | null) {
    const id = nextLocalId.current--;
    createsInFlight.current++;
    version.current++;
    setError("");
    setAdding(current => [{ id, text, emoji: emoji ?? null, addedBy, createdAt: new Date().toISOString(),
      completedAt: null, completedBy: null }, ...current]);
    try {
      const { item } = await api<{ item: ShoppingListItem }>(endpoint + "&deferEmoji=1", "POST", { text, emoji });
      setItems(current => [item, ...(current ?? []).filter(entry => entry.id !== item.id)]);
      return true;
    } catch (caught) {
      setError(`Couldn’t add “${text}”. ${errorMessage(caught)}`);
      return false;
    } finally {
      createsInFlight.current--;
      version.current++;
      setAdding(current => current.filter(entry => entry.id !== id));
    }
  }

  async function mutate(method: "PATCH" | "DELETE", body: { id?: number; text?: string; emoji?: string | null; permanent?: boolean }, beforeCommit?: () => Promise<void>) {
    if (writing.current) return false;
    writing.current = true;
    version.current++;
    setBusy(true); setError("");
    try {
      const result = await api<{ item: ShoppingListItem } | { deletedId: number }>(endpoint, method, body);
      await beforeCommit?.();
      setItems(current => {
        const previous = current ?? [];
        if ("deletedId" in result) return previous.filter(entry => entry.id !== result.deletedId);
        return [result.item, ...previous.filter(entry => entry.id !== result.item.id)];
      });
      return true;
    } catch (caught) { setError(errorMessage(caught)); return false; }
    finally { version.current++; writing.current = false; setBusy(false); }
  }
  return { items, adding, busy, error, create, mutate };
}

type RowProps = {
  item: ShoppingListItem; profiles: MemberProfiles; busy: boolean; reducedMotion: boolean; entering: boolean;
  onIcon: () => void; onDelete: () => void; onToggle: (beforeCommit?: () => Promise<void>) => Promise<boolean>;
};

function ShoppingRow({ item, profiles, busy, reducedMotion, entering, onIcon, onDelete, onToggle }: RowProps) {
  const c = usePalette();
  const bought = Boolean(item.completedAt);
  const actor = bought ? item.completedBy : item.addedBy;
  const profile = actor ? memberProfile(profiles, actor) : null;
  const [toggling, setToggling] = useState(false);
  const [pulse] = useState(() => new Animated.Value(1));
  const [reveal] = useState(() => new Animated.Value(entering && !reducedMotion ? 0 : 1));
  const [fold] = useState(() => new Animated.Value(1));
  const [rowHeight, setRowHeight] = useState(48);
  useEffect(() => {
    if (!entering || reducedMotion) { reveal.setValue(1); return; }
    const animation = Animated.timing(reveal, { toValue: 1, duration: 150, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [entering, reducedMotion, reveal]);
  const checked = toggling ? !bought : bought;
  async function toggle() {
    if (busy || toggling) return;
    setToggling(true);
    if (!reducedMotion) {
      pulse.setValue(.75);
      Animated.timing(pulse, { toValue: 1, duration: 110, useNativeDriver: Platform.OS !== "web" }).start();
    }
    const leave = () => new Promise<void>(resolve => {
      Animated.timing(fold, { toValue: 0, delay: 85, duration: 155, useNativeDriver: false }).start(() => resolve());
    });
    await onToggle(reducedMotion ? undefined : leave);
    setToggling(false);
  }
  return <Animated.View style={{ opacity: toggling ? fold : reveal, ...(toggling && !reducedMotion ? {
    overflow: "hidden", height: fold.interpolate({ inputRange: [0, 1], outputRange: [0, rowHeight] }),
  } : {}) }}>
    <View onLayout={event => setRowHeight(event.nativeEvent.layout.height)} style={[styles.row, { borderBottomColor: c.line }]}>
    <Pressable {...iconHint("Choose icon for " + item.text)} accessibilityRole="button" accessibilityLabel={"Choose icon for " + item.text} disabled={busy}
      onPress={onIcon} style={styles.iconTarget}>
      {item.emoji ? <Text style={{ fontSize: 22 }}>{item.emoji}</Text> : <LineIcon name="face" size={19} color={c.muted} />}
    </Pressable>
    <Pressable accessibilityRole="checkbox" accessibilityLabel={item.text}
      accessibilityHint={bought ? "Return to shopping list" : "Mark as completed"}
      accessibilityState={{ checked, disabled: busy }} aria-checked={checked} disabled={busy} onPress={() => void toggle()}
      style={({ pressed }) => [styles.itemBody, { opacity: pressed ? .76 : 1 }]}>
      <Text style={{ flex: 1, minWidth: 0, fontSize: 16, color: checked ? c.muted : c.ink,
        textDecorationLine: checked ? "line-through" : "none" }}>{item.text}</Text>
      {item.completedAt && <Text style={{ color: c.muted, fontSize: 13 }}>{time.format(new Date(item.completedAt))}</Text>}
      {actor && profile && <View accessibilityLabel={(bought ?  "Completed by " : "Added by ") + profile.displayName}
        style={{ borderColor: colorForPerson(actor), borderWidth: 1, borderRadius: 16 }}>
        <Avatar profile={profile} size={24} /></View>}
      <Animated.View style={[styles.tick, { transform: [{ scale: pulse }], borderColor: checked ? c.action : c.muted,
        backgroundColor: checked ? c.action : "transparent" }]}>
        {checked && <LineIcon name="check" size={16} color={c.onAction} />}
      </Animated.View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={"Delete " + item.text} disabled={busy}
      onPress={onDelete} style={({ pressed }) => [styles.iconTarget, { opacity: pressed ? .65 : 1 }]}>
      <LineIcon name="trash" size={18} color={c.muted} />
    </Pressable>
    </View>
  </Animated.View>;
}

export function ShoppingListCard({ tripId, profiles, currentPerson }: { tripId: string; profiles: MemberProfiles; currentPerson: string | null }) {
  const c = usePalette();
  const { items, adding, busy, error, create, mutate } = useShoppingList(tripId);
  const [text, setText] = useState("");
  const draftVersion = useRef(0);
  const [emoji, setEmoji] = useState<string | null>();
  const [choosing, setChoosing] = useState<"draft" | number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShoppingListItem | null>(null);
  const [history, setHistory] = useState(false);
  const [arrival, setArrival] = useState<{ id: number; completed: boolean } | null>(null);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReducedMotion(value); });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReducedMotion);
    return () => { active = false; sub?.remove(); };
  }, []);
  const pending = [...adding, ...(items ?? []).filter(item => !item.completedAt).sort((a,b) => b.id - a.id)];
  const completed = (items ?? []).filter(item => item.completedAt).sort((a,b) => b.completedAt!.localeCompare(a.completedAt!) || b.id - a.id);
  async function add() {
    if (!text.trim()) return;
    const submitted = ++draftVersion.current;
    setText("");
    setEmoji(undefined);
    if (!await create(text.trim(), emoji, currentPerson) && draftVersion.current === submitted) {
      setText(text);
      setEmoji(emoji);
    }
  }
  function row(item: ShoppingListItem) {
    return <ShoppingRow key={item.id} item={item} profiles={profiles} busy={busy || item.id < 0} reducedMotion={reducedMotion}
      entering={arrival?.id === item.id && arrival.completed === Boolean(item.completedAt)}
      onDelete={() => setDeleteTarget(item)} onIcon={() => setChoosing(item.id)} onToggle={beforeCommit => mutate(item.completedAt ? "PATCH" : "DELETE", { id: item.id }, async () => {
        await beforeCommit?.();
        setArrival({ id: item.id, completed: !item.completedAt });
      })} />;
  }
  const enabled = Boolean(text.trim());
  return <Panel style={{ gap: 12, padding: 16 }}>
    <View style={styles.header}><LineIcon name="bag" color={c.action} size={24} /><Label title>Shopping list</Label></View>
    <View style={[styles.composer, { backgroundColor: c.canvas, borderColor: focused ? c.action : c.line }]}>
      <Pressable {...iconHint("Choose new item icon")} accessibilityRole="button" accessibilityLabel="Choose new item icon" disabled={busy} onPress={() => setChoosing("draft")} style={styles.iconTarget}>
        {emoji ? <Text style={{ fontSize: 22 }}>{emoji}</Text> : <LineIcon name="face" size={19} color={c.muted} />}
      </Pressable>
      <TextInput nativeID="shopping-item-input" accessibilityLabel="Shopping item" placeholder="Add an item…" placeholderTextColor={c.muted}
        value={text} onChangeText={value => { draftVersion.current++; setText(value); }} maxLength={200} returnKeyType="done" submitBehavior="submit"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onSubmitEditing={() => void add()}
        style={{ flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, color: c.ink }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Add shopping item" disabled={!enabled}
        accessibilityState={{ disabled: !enabled }} onPress={() => void add()}
        style={({ pressed }) => [styles.add, { opacity: pressed ? .78 : 1 }]}>
        <View style={[styles.addCircle, { backgroundColor: enabled ? c.action : c.line }]}>
          <LineIcon name="plus" color={enabled ? c.onAction : c.muted} size={19} />
        </View>
      </Pressable>
    </View>
    {error ? <Label alert>{error}</Label> : null}
    {!items && !adding.length && !error ? <Label muted>Loading items…</Label> : null}
    {items && pending.length === 0 && <View style={styles.emptyList}>
      <LineIcon name={completed.length ? "cartChecked" : "cart"} size={36} strokeWidth={1.6} color={c.muted} />
      <Text style={{ color: c.muted, fontSize: 14, fontWeight: "500", textAlign: "center" }}>
        {completed.length ? "All picked up" : "Your list is empty"}
      </Text>
    </View>}
    {pending.length > 0 && <View>{pending.map(row)}</View>}
    {completed.length > 0 && <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Completed (${completed.length})`} accessibilityState={{ expanded: history }}
        onPress={() => setHistory(!history)} style={styles.disclosure}>
        <LineIcon name="check" color={c.action} size={18} />
        <Text style={{ fontSize: 15, fontWeight: "600", color: c.ink }}>Completed</Text>
        <Text style={{ fontSize: 14, color: c.muted, flex: 1 }}>{completed.length}</Text>
        <LineIcon name={history ? "down" : "next"} color={c.muted} size={16} />
      </Pressable>
      {history && completed.map((item, index) => {
        const day = date.format(new Date(item.completedAt!));
        const first = !index || date.format(new Date(completed[index - 1].completedAt!)) !== day;
        return <View key={item.id}>{first && <Text style={{ color: c.muted, fontSize: 13, paddingVertical: 6 }}>{day}</Text>}{row(item)}</View>;
      })}
    </View>}
    {deleteTarget && <TripDialog title="Delete shopping item?" onClose={() => setDeleteTarget(null)} dismissOnBackdropPress>
      <Label>{deleteTarget.text}</Label>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <Action quiet onPress={() => setDeleteTarget(null)}>Cancel</Action>
        <Action quiet danger disabled={busy} onPress={() => {
          void mutate("DELETE", { id: deleteTarget.id, permanent: true });
          setDeleteTarget(null);
        }}>Delete item</Action>
      </View>
    </TripDialog>}
    {choosing !== null && <ItemEmojiPicker value={choosing === "draft" ? emoji ?? undefined : items?.find(item => item.id === choosing)?.emoji ?? undefined}
      onChange={value => {
        if (choosing === "draft") { draftVersion.current++; setEmoji(value ?? null); }
        else void mutate("PATCH", { id: choosing, emoji: value ?? null });
      }} onClose={() => setChoosing(null)} />}
  </Panel>;
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  emptyList: { alignItems: "center", justifyContent: "center", paddingVertical: 16, gap: 8 },
  composer: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingRight: 3 },
  iconTarget: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  add: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  addCircle: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  itemBody: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, paddingRight: 6 },
  tick: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  disclosure: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 6 },
});
