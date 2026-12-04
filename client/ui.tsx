import { LineIcon } from "./line-icon";
import { iconHint } from "./icon-hint";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Appearance, Platform,
  type TextInputProps, type ViewStyle,
} from "react-native";

import { displayFace } from "./postcards";
import { postcardSources } from "./postcard-sources";
import { Brand } from "./brand";
import { light, dark, webPalette } from "./palette";
import { getPreference, subscribePreference } from "./theme-store";
function observeTheme(notify: () => void) {
  if (Platform.OS === "web") return () => {};
  const listener = Appearance.addChangeListener(notify);
  const unsubscribe = subscribePreference(notify);
  return () => { listener.remove(); unsubscribe(); };
}
const serverTheme = () => "light";
function getScheme() {
  if (Platform.OS === "web") return "web";
  const preference = getPreference();
  return preference === "system" ? Appearance.getColorScheme() : preference;
}
export function useResolvedTheme() {
  return useSyncExternalStore(observeTheme, getScheme, serverTheme);
}
export function usePalette() {
  const scheme = useResolvedTheme();
  return Platform.OS === "web" ? webPalette : scheme === "dark" ? dark : light;
}

export function Label({ children, muted, title, alert }: {
  children: ReactNode; muted?: boolean; title?: boolean; alert?: boolean;
}) {
  const c = usePalette();
  return <Text accessibilityRole={title ? "header" : alert ? "alert" : undefined}
    style={[title ? s.title : s.text, { color: alert ? c.danger : muted ? c.muted : c.ink }]}>{children}</Text>;
}

export function Screen({ title, children, compact, action, onHome, showTagline }: {
  title: string; children: ReactNode; compact?: boolean; showTagline?: boolean; action?: ReactNode; onHome?: () => void;
}) {
  const c = usePalette();
  return <ScrollView nativeID="splittrip-screen" keyboardShouldPersistTaps="handled" style={{ backgroundColor: c.canvas, minHeight: Platform.OS === "web" ? "100%" : undefined }} contentContainerStyle={s.screen}>
    <View style={{ width: "100%", backgroundColor: "#fff0a1", alignItems: "center" }}>
      <View style={[s.bar, { width: "100%", maxWidth: 1120, minHeight: 64, paddingHorizontal: 20, marginBottom: 0, flexWrap: "wrap" }]}>
        <Pressable {...(Platform.OS === "web" ? { href: "/trips" } : {})} accessibilityRole={Platform.OS === "web" ? "link" : "button"}
          accessibilityLabel="Splittrip home" disabled={Platform.OS !== "web" && !onHome} onPress={onHome}><Brand /></Pressable>{action}
      </View>
    </View>
    <View style={[s.column, { maxWidth: compact ? 490 : 1060, paddingHorizontal: 20, paddingVertical: compact ? 26 : 32 }]}>
      {showTagline && <View style={{ flexDirection: "row", height: 128, overflow: "hidden", borderRadius: 14, backgroundColor: "#173e35" }}>
        <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 18 }}><Text style={{ color: "#fff8df", fontFamily: displayFace, fontWeight: "700", fontStyle: "italic", fontSize: 30 }}>Put it on the trip.</Text></View>
        <Image accessible={false} aria-hidden source={postcardSources.valencia} resizeMode="cover" style={{ width: "52%", height: "100%" }} />
      </View>}
      <Text accessibilityRole="header" style={[s.pageTitle, { color: c.ink }]}>{title}</Text>
      {children}
    </View>
  </ScrollView>;
}

export function Panel({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = usePalette();
  return <View style={[s.panel, { backgroundColor: c.paper, borderColor: c.line }, style]}>{children}</View>;
}

export function Action({ children, onPress, disabled, quiet, danger, selected, href }: {
  children: string; onPress?: () => void; disabled?: boolean; quiet?: boolean; danger?: boolean;
  selected?: boolean; href?: string;
}) {
  const c = usePalette();
  // React Native Web renders Pressable with href as a keyboard-accessible anchor.
  const link = href ? { href } : {};
  return <Pressable {...link} accessibilityRole={href ? "link" : "button"} disabled={disabled}
    accessibilityState={{ disabled, selected }} aria-pressed={selected} onPress={onPress}
    style={({ pressed }) => [s.action, { borderColor: quiet ? c.line : danger ? c.danger : c.action,
      backgroundColor: quiet ? c.paper : danger ? c.danger : c.action, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }]}>
    <Text style={{ color: quiet ? (danger ? c.danger : c.ink) : c.onAction, fontSize: 15, fontWeight: "600" }}>{children}</Text>
  </Pressable>;
}

export function AddButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const c = usePalette();
  return <Pressable {...iconHint(label)} accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center",
      borderRadius: 8, backgroundColor: c.action, opacity: disabled ? .5 : pressed ? .75 : 1 })}>
    <LineIcon name="plus" color={c.onAction} size={22} />
  </Pressable>;
}

export function Field({ label, secret, inlineUnit, ...props }: TextInputProps & { label: string; secret?: boolean; inlineUnit?: string }) {
  const c = usePalette();
  const [visible, setVisible] = useState(false);
  return <View style={{ gap: 6 }}>
    {!inlineUnit && <Label>{label}</Label>}
    <View style={[s.row, inlineUnit ? { flexWrap: "nowrap", position: "relative" } : null]}>
      <TextInput {...props} accessibilityLabel={label} secureTextEntry={secret && !visible}
        placeholderTextColor={c.muted} selectionColor={c.action}
        style={[s.input, inlineUnit ? { minWidth: 0, minHeight: 38, paddingLeft: 10, paddingRight: 37 } : null, { color: c.ink, borderColor: c.line, backgroundColor: c.paper }]} />
      {inlineUnit && <View pointerEvents="none" style={{ position: "absolute", right: 10 }}><Text style={{ color: c.muted, fontSize: 13 }}>{inlineUnit}</Text></View>}
      {secret && <Pressable accessibilityRole="button" accessibilityLabel={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        {...iconHint((visible ? "Hide " : "Show ") + label.toLowerCase())} onPress={() => setVisible(!visible)}
        style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? .7 : 1 })}>
        <LineIcon name={visible ? "eyeOff" : "eye"} size={20} color={c.muted} />
      </Pressable>}
    </View>
  </View>;
}

export const s = StyleSheet.create({
  screen: { flexGrow: 1, alignItems: "center", paddingBottom: 48 },
  column: { width: "100%", gap: 18 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  pageTitle: { fontFamily: displayFace, fontWeight: "700", fontSize: 36, letterSpacing: -1 },
  title: { fontFamily: displayFace, fontWeight: "700", fontSize: 24, letterSpacing: -0.5 },
  text: { fontSize: 15, lineHeight: 22 },
  panel: { padding: 20, borderWidth: 1, borderRadius: 12, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  action: { paddingHorizontal: 14, minHeight: 44, justifyContent: "center", alignItems: "center", borderWidth: 1, borderRadius: 8 },
  input: { flex: 1, minWidth: 80, minHeight: 46, borderWidth: 1, borderRadius: 7, paddingHorizontal: 12, fontSize: 16 },
});
