import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { postcardPortraits } from "@/lib/account-profile";
import { api, errorMessage } from "./api";
import { Avatar } from "./avatar";
import { LineIcon } from "./line-icon";
import { TripDialog } from "./trip-dialog";
import { Action, Label, usePalette } from "./ui";

export function PortraitPicker({ value, signedIn, onChoose, onClose }: {
  value: string | null; signedIn: boolean; onChoose: (path: string) => void; onClose: () => void;
}) {
  const c = usePalette();
  const [taken, setTaken] = useState<string[] | null>(signedIn ? null : []);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    api<{ taken: string[] }>("/api/account/profile?portraits=1")
      .then(result => { if (active) setTaken(result.taken); })
      .catch(caught => { if (active) setError(errorMessage(caught)); });
    return () => { active = false; };
  }, [signedIn, attempt]);
  return <TripDialog title="Choose a portrait" onClose={onClose} dismissOnBackdropPress header={
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 18, paddingRight: 6, paddingTop: 6 }}>
      <View style={{ flex: 1 }}><Label title>Postcard portraits</Label></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Close portrait picker" onPress={onClose}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <LineIcon name="close" size={20} color={c.muted} />
      </Pressable>
    </View>}>
    {error ? <><Label alert>{error}</Label><Action quiet onPress={() => { setError(""); setAttempt(n => n + 1); }}>Retry</Action></>
      : taken === null ? <Label muted>Checking available portraits…</Label> : <>
        {taken.length > 0 && <Label muted>Characters marked “In use” belong to someone on one of your trips.</Label>}
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 6 }}>
          {postcardPortraits.map(portrait => {
            const selected = value === portrait.path;
            const occupied = taken.includes(portrait.path);
            return <Pressable key={portrait.path} accessibilityRole="button" disabled={occupied}
              accessibilityLabel={portrait.label + (occupied ? ", in use" : "")} accessibilityState={{ selected, disabled: occupied }}
              onPress={() => onChoose(portrait.path)}
              style={({ pressed }) => ({ width: "32%", paddingHorizontal: 2, paddingVertical: 8, gap: 5, alignItems: "center", borderRadius: 12,
                borderWidth: 1, borderColor: selected ? c.action : "transparent", backgroundColor: pressed || selected ? c.canvas : c.paper })}>
              <View style={{ opacity: occupied ? .45 : 1 }}><Avatar profile={{ displayName: portrait.label, photo: portrait.path }} size={54} /></View>
              <Text style={{ textAlign: "center", color: occupied ? c.muted : c.ink, fontSize: 13, fontWeight: "600" }}>{portrait.label}</Text>
              {occupied && <Text style={{ color: c.muted, fontSize: 12 }}>In use</Text>}
            </Pressable>;
          })}
        </View></>}
  </TripDialog>;
}
