import type { ReactNode } from "react";
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Defs, Image as SvgImage, Path, Pattern, RadialGradient, Rect, Stop } from "react-native-svg";
import type { LoginProps } from "./auth-screen";
import { Brand } from "./brand";
import { displayFace } from "./postcards";
import { postcardSources } from "./postcard-sources";
import { Action, Field, Label, usePalette, useResolvedTheme } from "./ui";

type PostcardProps = { title: string; description: string; countryside?: boolean; children: ReactNode };
export function AuthPostcard({ title, description, countryside, children }: PostcardProps) {
  const c = usePalette();
  const dark = useResolvedTheme() === "dark";
  const { width, height } = useWindowDimensions();
  const short = height <= 650;
  const paper = dark ? "#25382e" : "#fffaf0";
  const artHeight = countryside ? 145 : short ? 142 : Math.min(245, Math.max(182, height * .26));
  return <ScrollView style={{ flex: 1, backgroundColor: dark ? "#152e25" : "#244e41" }} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: short ? 14 : 22, paddingHorizontal: 16 }}>
    <View style={{ width: "100%", maxWidth: 430 }}>
      <View style={styles.print}>
        <View style={{ minHeight: artHeight, backgroundColor: "#fff0a1", justifyContent: "flex-start", padding: short ? 9 : 14 }}>
          <View pointerEvents="none" accessible={false} aria-hidden style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%">
              <Defs><RadialGradient id="sky" cx="19%" cy="10%" rx="67%" ry="84%">
                <Stop offset="0" stopColor="#fff0a1" /><Stop offset=".64" stopColor="#fff0a1" /><Stop offset="1" stopColor="#fff0a1" stopOpacity="0" />
              </RadialGradient></Defs>
              <SvgImage href={countryside ? postcardSources.tuscany : postcardSources.valencia} width="100%" height="100%" preserveAspectRatio="xMidYMax slice" />
              <Rect width="100%" height="100%" fill="url(#sky)" />
            </Svg>
          </View>
          <Brand />
          <Text style={{ marginTop: 6, color: "#174237", fontFamily: displayFace, fontWeight: "bold", fontStyle: "italic",
            letterSpacing: -2, fontSize: short ? 36 : 44, lineHeight: short ? 35 : 42 }}>{"Put it on\nthe trip."}</Text>
        </View>
      </View>
      <View style={{ backgroundColor: paper, borderWidth: 1, borderColor: dark ? c.line : "#e8ddbd" }}>
        <View style={{ gap: 14, paddingHorizontal: 18, paddingTop: short ? 22 : 29, paddingBottom: 21 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text accessibilityRole="header" style={{ color: c.ink, fontFamily: displayFace, fontSize: width <= 360 ? 26 : 32, fontWeight: "bold", letterSpacing: -1 }}>{title}</Text>
              <Label muted>{description}</Label>
            </View>
            <View accessible={false} aria-hidden style={styles.stamp}>
              <Image accessible={false} source={postcardSources.tyrol} resizeMode="cover" style={{ width: "100%", height: "100%" }} />
            </View>
          </View>
          {children}
        </View>
        <Svg width="100%" height={5} accessible={false} aria-hidden><Defs>
          <Pattern id="airmail" x={0} y={0} width={48} height={5} patternUnits="userSpaceOnUse">
            <Path d="M4 0h13l-4 5H0Z" fill="#a73524" /><Path d="M28 0h13l-4 5H24Z" fill="#366b6b" />
          </Pattern>
        </Defs><Rect width="100%" height={5} fill="url(#airmail)" /></Svg>
      </View>
    </View>
  </ScrollView>;
}

export function LoginPostcard({ name, password, setName, setPassword, busy, error, submit, registration, onRegister, setup }: LoginProps) {
  return <AuthPostcard countryside={!!setup} title={setup ? "Set up Splittrip." : "Welcome back."}
    description={setup ? "Create your administrator account to start inviting travelers." : "Sign in to your trips."}>
    {setup && <><Field label="Host setup code" secret autoComplete="off" value={setup.code} onChangeText={setup.setCode} />
      <Label muted>Use the host’s SPLITTRIP_INITIAL_PASSWORD setting.</Label></>}
    <Field label={setup ? "Admin username" : "Username"} value={name} onChangeText={setName} autoComplete="username" autoCapitalize="none" autoCorrect={false} maxLength={40} />
    <Field label={setup ? "Password · At least 8 characters" : "Password"} value={password} onChangeText={setPassword}
      autoComplete={setup ? "new-password" : "current-password"} secret maxLength={128} onSubmitEditing={setup ? undefined : submit} />
    {setup && <Field label="Confirm password" secret value={setup.confirmation} onChangeText={setup.setConfirmation} autoComplete="new-password" maxLength={128} onSubmitEditing={submit} />}
    {error ? <Label alert>{error}</Label> : null}
    <Action disabled={busy || !name.trim() || !password || (!!setup && (!setup.code || password.length < 8 || !setup.confirmation))} onPress={submit}>{setup ? (busy ? "Creating account…" : "Create administrator account") : (busy ? "Signing in…" : "Sign in")}</Action>
    {!setup && registration && (registration.full ? <Label muted>Registration is full.</Label> : registration.mode === "open" ?
      <Action quiet onPress={onRegister}>Create an account</Action> : <Label muted>New here? Ask the host for an invitation link.</Label>)}
  </AuthPostcard>;
}

const styles = StyleSheet.create({
  print: { zIndex: 1, marginHorizontal: 5, padding: 7, backgroundColor: "#fff6d8", transform: [{ rotate: "-2deg" }],
    shadowColor: "#10281d", shadowOffset: { width: 0, height: 3 }, shadowOpacity: .22, shadowRadius: 4, elevation: 3 },
  stamp: { width: 42, height: 36, padding: 4, backgroundColor: "#fcf3d9", borderColor: "#b9b08e", borderWidth: 1,
    borderStyle: "dashed", transform: [{ rotate: "7deg" }] },
});
