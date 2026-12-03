import { useEffect, useState } from "react";
import { Linking, Platform, Switch, View } from "react-native";
import { loadViewer, saveShoppingPreference, type Viewer } from "./viewer";
import { ProfileEditor } from "./profile-editor";
import { SplitPreferences } from "./split-preferences";
import { AppearancePanel } from "./appearance-panel";
import { api, errorMessage } from "./api";
import { AppShell, type Navigate } from "./app-shell";
import { Action, Field, Label, Panel, s, usePalette } from "./ui";

type Props = { initialViewer?: Viewer; onNavigate?: Navigate; onSignedOut: () => void; onAuthError?: (error: unknown) => void; returnHref?: string };

export function AccountScreen({ onNavigate, onSignedOut, onAuthError, returnHref, initialViewer }: Props) {
  const c = usePalette();
  const [identity, setIdentity] = useState<Viewer | null>(initialViewer ?? null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const user = identity?.user;
  const local = identity?.authenticationDisabled;

  useEffect(() => {
    if (initialViewer && !reload) return;
    let active = true;
    loadViewer().then(result => {
      if (active) setIdentity(result);
    })
      .catch(caught => { if (active) { setError(errorMessage(caught)); onAuthError?.(caught); } });
    return () => { active = false; };
  }, [initialViewer, reload, onAuthError]);

  function closeEditor() {
    setEditing(false); setCurrent(""); setPassword(""); setConfirmation("");
  }
  async function changePassword() {
    if (busy) return;
    if (password !== confirmation) { setError("The two new passwords do not match."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/api/auth/change-password", "POST", { currentPassword: current, newPassword: password, next: "/account" });
      closeEditor(); setNotice("Password changed. Your other sessions were signed out.");
    } catch (caught) { setError(errorMessage(caught)); onAuthError?.(caught); }
    finally { setBusy(false); }
  }
  async function signOut() {
    if (busy) return;
    setBusy(true); setError("");
    try { await api("/api/auth/logout", "POST"); onSignedOut(); }
    catch (caught) { setError(errorMessage(caught)); onAuthError?.(caught); }
    finally { setBusy(false); }
  }
  async function openAdmin() {
    try { await Linking.openURL(new URL("/admin", process.env.EXPO_PUBLIC_API_URL).href); }
    catch { setError("Could not open administration in your browser."); }
  }

  return <AppShell profile={identity?.profile ?? null} current="account" title="Account" onNavigate={onNavigate}
    action={returnHref ? <Action quiet href={returnHref}>Back to trip</Action> : undefined}>
    {error ? <Label alert>{error}</Label> : null}
    {notice ? <Label>{notice}</Label> : null}
    {!identity ? error ? <Action quiet onPress={() => { setError(""); setReload(value => value + 1); }}>Retry</Action>
      : <Label muted>Loading account…</Label> :
      <View style={{ gap: 16 }}>
          {identity.profile && <ProfileEditor initial={identity.profile} onSaved={profile => setIdentity(viewer => viewer && { ...viewer, profile })} username={user?.username} onAuthError={onAuthError} />}
          <Panel><Label title>Preferences</Label>
            <AppearancePanel />
            {Platform.OS === "web" && <a className="ios-home-icon-link" href="/home-icon/cream">Choose Home Screen icon</a>}
            <View style={[s.row, { justifyContent: "space-between", paddingTop: 16, borderTopWidth: 1, borderColor: c.line }]}><Label>Enable shopping lists</Label>
            <Switch accessibilityLabel="Enable shopping lists" disabled={busy} value={identity.showShoppingList}
              onValueChange={async visible => {
                setBusy(true); setError("");
                try { await saveShoppingPreference(identity, visible); setIdentity(viewer => viewer && { ...viewer, showShoppingList: visible }); }
                catch (caught) { setError(errorMessage(caught)); onAuthError?.(caught); }
                finally { setBusy(false); }
              }} /></View></Panel>
          {user && identity.ai?.choices && <SplitPreferences initial={identity.excludedCategories ?? []} />}
          <Panel><Label title>Security</Label>
            {editing ? <>
              <Field label="Current password" secret autoCapitalize="none" autoCorrect={false} editable={!busy} autoComplete="current-password" maxLength={128} value={current} onChangeText={setCurrent} />
              <Field label="New password" secret autoCapitalize="none" autoCorrect={false} editable={!busy} autoComplete="new-password" maxLength={128} value={password} onChangeText={setPassword} />
              <Field label="Confirm new password" secret autoCapitalize="none" autoCorrect={false} editable={!busy} autoComplete="new-password" maxLength={128} value={confirmation} onChangeText={setConfirmation} />
              <Label muted>Use at least 8 characters. Changing your password signs out your other sessions.</Label>
              <View style={s.row}><Action disabled={busy || !current || password.length < 8 || !confirmation} onPress={changePassword}>Update password</Action>
                <Action quiet disabled={busy} onPress={() => { closeEditor(); setError(""); }}>Cancel</Action></View>
            </> : <View style={s.row}><Action quiet disabled={busy || local} onPress={() => { setEditing(true); setError(""); setNotice(""); }}>Change password</Action></View>}
            <View style={[s.row, { borderTopWidth: 1, borderColor: c.line, paddingTop: 14 }]}>
              {local && <Label muted>Sign-in disabled</Label>}
              <View style={s.row}><Action quiet disabled={busy || local} onPress={signOut}>Sign out</Action></View>
            </View>
          </Panel>
          {(local || user?.isAdmin) && <Panel><View style={[s.row, { justifyContent: "space-between" }]}><Label title>Administration</Label><Action quiet href={Platform.OS === "web" ? "/admin" : undefined}
              onPress={Platform.OS === "web" ? undefined : openAdmin}>{Platform.OS === "web" ? "Open administration" : "Open administration in browser"}</Action></View></Panel>
          }
      </View>}
  </AppShell>;
}
