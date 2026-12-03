import { displayFace } from "./postcards";
import { useState } from "react";
import { useViewportWidth } from "./use-viewport-width";
import { Pressable, Text, View } from "react-native";
import { iconHint } from "./icon-hint";
import { Avatar } from "./avatar";
import { LineIcon } from "./line-icon";
import { PortraitPicker } from "./portrait-picker";
import { validDisplayName, type AccountProfile } from "@/lib/account-profile";
import { api, errorMessage } from "./api";
import { PhotoPicker } from "./photo-picker";
import { writePreview } from "./preview-profile";
import { Action, Field, Label, Panel, s, usePalette } from "./ui";

export function ProfileEditor({ initial, username, onAuthError, onSaved }: {
  initial: AccountProfile; onSaved: (profile: AccountProfile) => void; username?: string; onAuthError?: (error: unknown) => void;
}) {
  const c = usePalette();
  const width = useViewportWidth();
  const [choosingPortrait, setChoosingPortrait] = useState(false);
  const [saved, setSaved] = useState(initial);
  const [name, setName] = useState(initial.displayName);
  const [photo, setPhoto] = useState(initial.photo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = photo !== saved.photo || name.trim() !== saved.displayName;
  function clearMessage() { setError(""); setNotice(""); }
  async function save() {
    if (busy || !dirty || !validDisplayName(name)) return;
    const updated = { displayName: name.trim(), photo };
    clearMessage(); setBusy(true);
    try {
      if (username) await api("/api/account/profile", "PUT", updated);
      else await writePreview(updated);
      setSaved(updated); onSaved(updated); setName(updated.displayName); setNotice("Saved");
    } catch (caught) { setError(errorMessage(caught)); onAuthError?.(caught); }
    finally { setBusy(false); }
  }
  return <Panel style={{ gap: 0, padding: 0, overflow: "hidden" }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16, padding: 20, backgroundColor: "#173e35" }}>
      <PhotoPicker disabled={busy} onPhoto={value => { clearMessage(); setPhoto(value); }}
        onError={message => { setNotice(""); setError(message); }}>
        <View style={{ padding: 3, borderRadius: 48, borderWidth: 1, borderColor: "#a9c5af" }}>
          <Avatar profile={{ displayName: saved.displayName, photo }} size={66} />
          <View style={{ position: "absolute", bottom: -1, right: -3, width: 26, height: 26, borderRadius: 13,
            alignItems: "center", justifyContent: "center", backgroundColor: "#fff0a1", borderWidth: 2, borderColor: "#173e35" }}>
            <LineIcon name="camera" size={14} color="#173e35" />
          </View>
        </View>
      </PhotoPicker>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ color: "#fff8df", fontFamily: displayFace, fontSize: 28, fontWeight: "700" }}>{saved.displayName}</Text>
        <Text style={{ color: "#deebda" }}>{username ? "@" + username : "Local profile"}</Text>
      </View>
      {photo && <Pressable accessibilityRole="button" accessibilityLabel="Remove photo" {...iconHint("Remove photo")}
        disabled={busy} onPress={() => { clearMessage(); setPhoto(null); }}
        style={({ pressed }) => ({ minWidth: 44, minHeight: 44, paddingHorizontal: width < 480 ? 0 : 12,
          flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 9,
          borderWidth: 1, borderColor: "#74948a", opacity: pressed || busy ? .7 : 1 })}>
        <LineIcon name="trash" size={17} color="#fff8df" />
        {width >= 480 && <Text style={{ color: "#fff8df", fontWeight: "600" }}>Remove photo</Text>}
      </Pressable>}
    </View>
    <View style={{ padding: 20, gap: 16 }}>
      <View style={{ alignSelf: "flex-start" }}>
        <Action quiet disabled={busy} onPress={() => setChoosingPortrait(true)}>Choose a portrait</Action>
      </View>
      {choosingPortrait && <PortraitPicker value={photo} signedIn={Boolean(username)} onClose={() => setChoosingPortrait(false)}
        onChoose={path => { clearMessage(); setPhoto(path); setChoosingPortrait(false); }} />}
      <View style={{ gap: 14 }}>
        <View style={{ width: "100%", maxWidth: 255 }}><Field label="Display name" value={name}
          onChangeText={value => { clearMessage(); setName(value); }} maxLength={64} editable={!busy} /></View>
        <View style={[s.row, { justifyContent: "flex-end", paddingTop: 14, borderTopWidth: 1, borderColor: c.line }]}>
          {dirty && <Action quiet disabled={busy} onPress={() => { setPhoto(saved.photo); setName(saved.displayName); clearMessage(); }}>Discard</Action>}
          <Action disabled={busy || !dirty || !validDisplayName(name)} onPress={save}>{busy ? "Saving…" : notice || "Save profile"}</Action>
        </View>
      </View>
      {error ? <Label alert>{error}</Label> : null}
    </View>
  </Panel>;
}
