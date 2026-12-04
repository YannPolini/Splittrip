import { iconHint } from "./icon-hint";
import { useState, type ReactNode } from "react";
import { useViewportWidth } from "./use-viewport-width";
import { Pressable, Text, View } from "react-native";
import { allocateCents, allocationStatus } from "@/lib/allocations";
import { useTripMoney } from "@/client/trip-currency";
import { type Item, type Person, type Receipt, type SplitMode } from "@/lib/model";
import { ReceiptShares, ReceiptTotal } from "./receipt-shares";
import { Action, AddButton, Field, Label, Panel, s, usePalette } from "./ui";
import { NumberField } from "./number-field";
import { ItemEmojiPicker } from "./item-emoji-picker";
import { LineIcon } from "./line-icon";
import { memberProfile, type MemberProfiles } from "@/lib/account-profile";
import { PersonChoice } from "./person-choice";


export type ReceiptEditorProps = {
  emojiControl?: ReactNode;
  categoryField?: (item: Item) => ReactNode;
  onCategorize: (item: Item, category?: Item["category"]) => Promise<void>;
  profiles: MemberProfiles;
  expandedItem: string | null;
  onNormalizeCustom: (item: Item) => void;
  onRequestItemRemoval: (itemId: string) => void;
  onRestoreItem: (itemId: string) => void;
  onSetExpandedItem: (itemId: string | null) => void;
  onSetSplitMode: (item: Item, mode: SplitMode) => void;
  onTogglePerson: (item: Item, person: Person) => void;
  onUpdateItem: (itemId: string, patch: Partial<Item>) => void;
  onUpdateItemQuantity: (item: Item, quantity: number) => void;
  onUpdatePercentage: (item: Item, person: Person, percentage: number) => void;
  onUpdateReceipt: (patch: Partial<Receipt>) => void;
  onUpdateUnits: (item: Item, person: Person, units: number) => void;
  receipt: Receipt;
  onAddItem: () => void;
  people?: readonly Person[];
};

const halfField = { flex: 1, minWidth: 0, gap: 6 };

function TextButton({ children, onPress, expanded, danger, disabled }: {
  children: string; onPress: () => void; expanded?: boolean; danger?: boolean; disabled?: boolean;
}) {
  const c = usePalette();
  return <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled }} disabled={disabled}
    onPress={onPress} style={{ alignSelf: "flex-start", minHeight: 40, justifyContent: "center" }}>
    <Text style={{ color: danger ? c.danger : c.action, fontSize: 15, fontWeight: "600", opacity: disabled ? .5 : 1 }}>{children}</Text>
  </Pressable>;
}

type ItemProps = { item: Item; controls: ReceiptEditorProps; people: readonly Person[] };

function SplitFields({ item, controls, people }: ItemProps) {
  const { money } = useTripMoney();
  const locked = controls.receipt.locked;
  const shares = allocateCents(item);
  const state = allocationStatus(item);
  const c = usePalette();
  const compact = useViewportWidth() < 600;
  const modes = [["equal", "Equal", "equal"], ["custom", "Percentage", "percent"], ["units", "By quantity", "quantity"]] as const;
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignSelf: compact ? "stretch" : "flex-start", gap: 2, padding: 2,
      borderRadius: 9, backgroundColor: c.canvas, borderWidth: 1, borderColor: c.line }}>{modes.map(([mode, label, icon]) => {
      const selected = item.mode === mode;
      const disabled = locked || (mode === "units" && (!Number.isSafeInteger(item.quantity) || item.quantity <= 0));
      return <Pressable key={mode} accessibilityRole="button" aria-pressed={selected} accessibilityLabel={label}
        accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => controls.onSetSplitMode(item, mode)}
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 40,
          flex: compact ? 1 : undefined, minWidth: 0, paddingHorizontal: compact ? 2 : 12, borderWidth: 1,
          borderRadius: 6, backgroundColor: selected ? c.paper : "transparent", borderColor: selected ? c.line : "transparent" }}>
        <LineIcon name={icon} size={15} color={selected ? c.action : c.muted} />
        <Text style={{ color: selected ? c.action : c.muted, fontSize: 13, fontWeight: selected ? "700" : "500" }}>{compact && mode !== "equal" ? (mode === "units" ? "Quantity" : "Percent") : label}</Text>
      </Pressable>;
    })}</View>
    <View style={[s.row, { alignItems: "flex-start" }]}>{people.map(person => {
      const profile = memberProfile(controls.profiles, person);
      const included = item.included.includes(person);
      return <View key={person} style={{ gap: 4, minWidth: 0, flexBasis: compact ? "46%" : 150, flexGrow: 1, padding: 5, borderWidth: 1, borderRadius: 9, borderColor: included ? c.action : c.line, backgroundColor: c.paper }}>
        <PersonChoice profile={profile} selected={included} detail={included ? money(shares[person]) : "—"}
          disabled={locked} onPress={() => controls.onTogglePerson(item, person)} />
        {item.mode === "custom" && <NumberField inlineUnit="%" label={profile.displayName + " (%)"} max={100} disabled={locked || !included}
          value={item.percentages[person]} onChange={value => controls.onUpdatePercentage(item, person, value)} />}
        {item.mode === "units" && <NumberField inlineUnit="qty" label={profile.displayName + " (quantity)"} integer max={item.quantity} disabled={locked || !included}
          value={item.units[person]} onChange={value => controls.onUpdateUnits(item, person, value)} />}
      </View>;
    })}</View>
    {!state.valid && <Label alert>{item.mode === "units" ? `${state.total} of ${item.quantity} assigned` : "Check the split."}</Label>}
    {!locked && item.mode === "custom" && !state.valid && item.included.length > 0 &&
      <TextButton onPress={() => controls.onNormalizeCustom(item)}>Normalize to 100%</TextButton>}
  </View>;
}

function ItemRow({ item, controls, people }: ItemProps) {
  const { money, currency } = useTripMoney();
  const c = usePalette();
  const locked = controls.receipt.locked;
  const expanded = controls.expandedItem === item.id;
  const [section, setSection] = useState<"split" | "details" | null>(null);
  const [choosingEmoji, setChoosingEmoji] = useState(false);
  const update = (patch: Partial<Item>) => controls.onUpdateItem(item.id, patch);
  const oldPlaceholder = item.english === "English item name" && item.original === "ORIGINAL ITEM";
  const title = oldPlaceholder ? "Unnamed item" : item.english || item.original || "New item";
  const valid = allocationStatus(item).valid;
  const participants = item.included.length === people.length ? "everyone" : item.included.length > 2
    ? item.included.length + " travelers" : item.included.map(person => memberProfile(controls.profiles, person).displayName).join(" and ");
  const split = !participants ? "Choose travelers" : item.mode === "equal" ? "Split equally · " + participants
    : (item.mode === "units" ? "By quantity" : "By percentage") + " · " + participants;
  return <View nativeID={`receipt-item-${item.id}`} style={{ borderTopWidth: 1, borderColor: expanded ? c.action : c.line }}>
    <View style={[s.row, { flexWrap: "nowrap", gap: 8 }]}>
    <Pressable {...iconHint(title)} accessibilityRole="button" accessibilityLabel={`Choose icon for ${title}`} disabled={locked}
      onPress={() => setChoosingEmoji(true)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      {item.emoji ? <Text style={{ fontSize: 26 }}>{item.emoji}</Text> : <LineIcon name="face" color={c.muted} size={18} />}
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${title}, ${money(item.totalCents)}`}
      onPress={() => controls.onSetExpandedItem(expanded ? null : item.id)}
      style={[s.row, { flex: 1, minWidth: 0, gap: 10, flexWrap: "nowrap", minHeight: 56, paddingVertical: 6 }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }}>{title}</Text>
        <Text style={{ fontSize: 14, color: valid ? c.muted : c.danger }}>{valid ? split : "Check split"}</Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: c.ink }}>{money(item.totalCents)}</Text>
        {!expanded && item.quantity !== 1 && <Text style={{ fontSize: 13, color: c.muted }}>{item.quantity} × {money(item.unitCents)}</Text>}
      </View>
      <LineIcon name={expanded ? "down" : "next"} color={c.muted} size={16} />
    </Pressable>
    </View>
    {choosingEmoji && !locked && <ItemEmojiPicker value={item.emoji ?? undefined} onChange={emoji => update({ emoji: emoji ?? null })} onClose={() => setChoosingEmoji(false)} />}
    {expanded && <View style={{ gap: 12, paddingBottom: 16 }}>
      <View style={[s.row, { alignItems: "flex-end" }]}>
        <View style={{ flexGrow: 3, flexShrink: 1, flexBasis: 210, minWidth: 0 }}><Field label="Item name" placeholder="e.g. Train ticket" editable={!locked}
          value={oldPlaceholder ? "" : item.english} onChangeText={english => update(oldPlaceholder ? { english, original: "" } : { english })} /></View>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, flexGrow: 1, flexShrink: 1, flexBasis: 240, minWidth: 0 }}>
          <View style={{ flex: 1, minWidth: 0 }}><NumberField label="Quantity" integer min={1} value={item.quantity} disabled={locked}
            onChange={quantity => controls.onUpdateItemQuantity(item, quantity)} /></View>
          <View style={{ flex: 1.4, minWidth: 0 }}><NumberField label={`Unit price (${currency})`} cents value={item.unitCents} disabled={locked}
            onChange={unitCents => update({ unitCents, totalCents: Math.round(item.quantity * unitCents) })} /></View>
        </View>
      </View>
      <View style={s.row}>
        {(["split", "details"] as const).map(key => {
          const active = section === key;
          const label = key === "split" ? "Split" : "Details";
          return <Pressable key={key} accessibilityRole="button" accessibilityLabel={label} aria-expanded={active}
            onPress={() => setSection(active ? null : key)}
            style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 42, borderRadius: 8, paddingHorizontal: 10,
              borderWidth: 1, borderColor: active ? c.action : c.line, backgroundColor: active ? c.action : c.paper }}>
            <LineIcon name={key === "split" ? "accounts" : "settings"} size={16} color={active ? c.onAction : c.muted} />
            <Text style={{ fontWeight: "600", color: active ? c.onAction : c.ink }}>{label}</Text>
          </Pressable>;
        })}
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${title}`} disabled={locked}
          onPress={() => controls.onRequestItemRemoval(item.id)}
          style={{ marginStart: "auto", width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: locked ? .4 : 1 }}>
          <LineIcon name="trash" color={c.danger} size={19} />
        </Pressable>
        <Action quiet onPress={() => controls.onSetExpandedItem(null)}>Done</Action>
      </View>
      {section === "split" && <SplitFields item={item} controls={controls} people={people} />}
      {section === "details" && <>
        {controls.categoryField?.(item)}
        <Field label="Original name" editable={!locked} value={oldPlaceholder ? "" : item.original} onChangeText={original => update(oldPlaceholder ? { original, english: "" } : { original })} />
        <NumberField label={`Line total (${currency})`} cents value={item.totalCents} disabled={locked} onChange={totalCents => update({ totalCents })} />
      </>}
    </View>}
  </View>;
}

export function ReceiptEditorView({ controls, dateField, payerField }: {
  controls: ReceiptEditorProps; dateField: ReactNode; payerField: ReactNode;
}) {
  const { money, currency } = useTripMoney();
  const { receipt, people = [], onUpdateReceipt } = controls;
  const width = useViewportWidth();
  const compact = width < 600;
  const wide = width >= 920;
  const panelStyle = compact ? { padding: 12 } : undefined;
  const [showDeleted, setShowDeleted] = useState(false);
  const active = receipt.items.filter(item => !item.deleted);
  const deleted = receipt.items.filter(item => item.deleted);
  return <View style={{ marginHorizontal: "auto", width: "100%", maxWidth: 1440, paddingVertical: 16, gap: 16 }}>
    <Panel style={panelStyle}>
      <View style={s.row}>
        <View style={{ flexGrow: 2, flexBasis: compact ? "100%" : 230, minWidth: 0, flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          {controls.emojiControl}<View style={{ flex: 1, minWidth: 0 }}><Field label="Merchant" value={receipt.merchant} editable={!receipt.locked} onChangeText={merchant => onUpdateReceipt({ merchant })} /></View>
        </View>
        <View style={{ flexDirection: "row", flexGrow: 3, flexBasis: compact ? "100%" : 320, minWidth: 0, gap: 8 }}>
          <View style={halfField}><Label>Receipt date</Label>{dateField}</View>
          <View style={halfField}><Label>Paid by</Label>{payerField}</View>
        </View>
        <View style={{ flexGrow: 1, flexBasis: compact ? "100%" : 130, minWidth: 0 }}><NumberField label={`Receipt total (${currency})`} cents value={receipt.totalCents} disabled={receipt.locked}
            onChange={totalCents => onUpdateReceipt({ totalCents })} /></View>
      </View>
    </Panel>
    <View style={{ flexDirection: wide ? "row" : "column", gap: 16 }}>
    <View style={{ flex: wide ? 2 : undefined, minWidth: 0 }}><Panel style={panelStyle}>
      <View style={[s.row, { justifyContent: "space-between" }]}><Label title>Items</Label>
        <AddButton label="Add item" disabled={receipt.locked} onPress={controls.onAddItem} /></View>
      {active.length ? <View>{active.map(item => <ItemRow key={item.id} item={item} controls={controls} people={people} />)}</View>
        : <Label muted>No items yet.</Label>}
      {deleted.length > 0 && <TextButton expanded={showDeleted} onPress={() => setShowDeleted(!showDeleted)}>
        {`${showDeleted ? "Hide" : "Show"} removed items (${deleted.length})`}</TextButton>}
      {showDeleted && deleted.map(item => <View key={item.id} style={[s.row, { justifyContent: "space-between" }]}>
        <Label>{item.english || item.original || "Unnamed item"} · {money(item.totalCents)}</Label>
        <Action quiet disabled={receipt.locked} onPress={() => controls.onRestoreItem(item.id)}>Restore item</Action></View>)}
      <ReceiptTotal receipt={receipt} />
    </Panel></View>
    <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}><ReceiptShares receipt={receipt} people={people} profiles={controls.profiles} /></View>
    </View>
  </View>;
}
