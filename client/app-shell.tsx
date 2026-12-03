import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useViewportWidth } from "./use-viewport-width";
import { NavigationHeader } from "./navigation-header";
import { Avatar } from "./avatar";
import { loadViewer } from "./viewer";
import type { AccountProfile } from "@/lib/account-profile";
import { displayFace } from "./postcards";
import { Brand } from "./brand";
import { usePalette } from "./ui";

type Destination = "trips" | "account";
export type Navigate = (to: Destination) => void;

const isWeb = Platform.OS === "web";
export function useDesktopLayout() {
  return useViewportWidth() >= 760;
}

export function SectionIcon({ kind, color }: { kind: Destination; color: string }) {
  return <View accessible={false} aria-hidden style={styles.icon}>
    {kind === "trips" ? <>
      <View style={[styles.handle, { borderColor: color }]} />
      <View style={[styles.case, { borderColor: color }]} />
    </> : <>
      <View style={[styles.head, { borderColor: color }]} />
      <View style={[styles.shoulders, { borderColor: color }]} />
    </>}
  </View>;
}

function Navigation({ current, onNavigate, desktop, header = false, profile }: { header?: boolean; profile?: AccountProfile | null; current: Destination; onNavigate?: Navigate; desktop: boolean }) {
  const c = usePalette();
  const destinations: Destination[] = header && !desktop ? ["account"] : ["trips", "account"];
  return <View role={isWeb ? "navigation" : undefined} accessibilityLabel={header ? "Header navigation" : "Main navigation"}
    style={{ flexDirection: "row", gap: desktop ? 8 : 0 }}>
    {destinations.map(to => {
      const active = current === to;
      const avatarLink = header && to === "account";
      const color = avatarLink ? "#59342b" : desktop ? active ? "#ffffff" : "#59342b" : active ? c.action : c.muted;
      return <Pressable key={to} {...(isWeb ? { href: "/" + to, "aria-current": active ? "page" as const : undefined } : {})}
        accessibilityLabel={to === "trips" ? "Trips" : profile ? `Open ${profile.displayName}'s account` : "Open account"} accessibilityRole={isWeb ? "link" : "tab"} accessibilityState={{ selected: active }}
        onPress={onNavigate ? () => onNavigate(to) : undefined}
        style={({ pressed }) => [styles.tab, avatarLink ? styles.avatarTab : desktop ? styles.desktopTab : styles.phoneTab, {
          backgroundColor: desktop && active && !avatarLink ? "#9e2018" : "transparent",
          borderColor: avatarLink && active ? "#9e2018" : "transparent", opacity: pressed ? 0.75 : 1,
        }]}>
        {to === "account" && profile ? <Avatar profile={profile} size={avatarLink ? 36 : 24} /> : <SectionIcon kind={to} color={color} />}
        {!avatarLink && <Text style={{ color, fontSize: desktop ? 15 : 12, fontWeight: active ? "700" : "500" }}>
          {to === "trips" ? "Trips" : "Account"}
        </Text>}
      </Pressable>;
    })}
  </View>;
}

export function AppShell({ current, onNavigate, title, action, children, profile, contentWidth, fillContent = false }: {
  profile?: AccountProfile | null;
  contentWidth?: number;
  fillContent?: boolean;
  current: Destination; onNavigate?: Navigate; title: string; action?: ReactNode; children: ReactNode;
}) {
  const desktop = useDesktopLayout();
  const c = usePalette();
  const inset = desktop ? 40 : 20;
  const [viewerProfile, setViewerProfile] = useState<AccountProfile>();
  useEffect(() => {
    if (profile !== undefined) return;
    let active = true;
    loadViewer().then(viewer => { if (active) setViewerProfile(viewer.profile); }).catch(() => {});
    return () => { active = false; };
  }, [profile]);
  const accountProfile = profile === undefined ? viewerProfile : profile;
  return <View nativeID="library-shell" style={{ flex: 1, backgroundColor: c.canvas }}>
    {isWeb ? <NavigationHeader current={current} profile={accountProfile ?? undefined} /> : <View style={{ backgroundColor: "#fff0a1", alignItems: "center" }}>
      <View style={[styles.bound, styles.bar, { paddingHorizontal: inset, minHeight: desktop ? 72 : 54 }]}>
        <Pressable {...(isWeb ? { href: "/trips" } : {})} accessibilityRole={isWeb ? "link" : "button"} accessibilityLabel="Splittrip home"
          onPress={onNavigate ? () => onNavigate("trips") : undefined}><Brand /></Pressable>
        <Navigation current={current} desktop={desktop} header profile={accountProfile} onNavigate={onNavigate} />
      </View>
    </View>}
    <ScrollView nativeID="library-content-scroll" keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ alignItems: "center", flexGrow: fillContent ? 1 : 0 }}>
      <View nativeID="library-content" role={isWeb ? "main" : undefined} style={[styles.bound, {
        flexGrow: fillContent ? 1 : 0,
        maxWidth: contentWidth ?? (current === "account" ? 860 : 1120), ...(isWeb ? {} : { paddingHorizontal: inset, paddingTop: desktop ? 54 : 26, paddingBottom: desktop ? 64 : 28, gap: desktop ? 26 : 20 }),
      }]}>
        <View style={[styles.bar, { flexWrap: "wrap" }]}>
          <Text nativeID="library-title" accessibilityRole="header" aria-level={1} style={{ color: c.ink, fontWeight: "700",
            fontFamily: displayFace, ...(isWeb ? {} : { fontSize: desktop ? 50 : 36, letterSpacing: desktop ? -1.8 : -1 }), flexShrink: 1 }}>{title}</Text>
          {action}
        </View>
        {children}
      </View>
    </ScrollView>
    {(isWeb || !desktop) && <View nativeID="library-bottom-nav" style={{ borderTopWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>
      <Navigation current={current} profile={accountProfile} desktop={false} onNavigate={onNavigate} />
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  bound: { width: "100%", maxWidth: 1120 },
  bar: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 12 },
  tab: { alignItems: "center", justifyContent: "center" },
  avatarTab: { width: 44, height: 44, borderRadius: 22, borderWidth: 2 },
  desktopTab: { minHeight: 44, paddingHorizontal: 18, flexDirection: "row", gap: 9, borderRadius: 10 },
  phoneTab: { flex: 1, minHeight: 60, gap: 4 },
  icon: { width: 20, height: 20, alignItems: "center", justifyContent: "flex-end" },
  handle: { width: 9, height: 5, borderWidth: 1.7, borderBottomWidth: 0, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  case: { width: 19, height: 13, borderRadius: 3, borderWidth: 1.7, marginBottom: 1 },
  head: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.7, marginBottom: 2 },
  shoulders: { width: 17, height: 8, borderWidth: 1.7, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, marginBottom: 1 },
});
