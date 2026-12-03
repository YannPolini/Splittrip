import type { ReactNode } from "react";
import { Image, Platform, Text, View, useWindowDimensions } from "react-native";
import type { Trip } from "@/lib/model";
import { postcardSources } from "./postcard-sources";

export const displayFace = Platform.select({ android: "serif", default: "Georgia" });

function coverFor(trip: Pick<Trip, "id" | "name" | "cover">) {
  if (trip.cover && Object.hasOwn(postcardSources, trip.cover)) return trip.cover;
  const name = trip.name.toLowerCase();
  if (/spain|valencia|beach|coast|sea(side)?\b|summer|playa|croatia|greece/.test(name)) return "valencia";
  if (/ski|tyrol|tirol|alps|snow|winter|mountain|alpine/.test(name)) return "tyrol";
  if (/vienna|wien|city|paris|berlin|london|prague|urban/.test(name)) return "vienna";
  if (/tuscan|country|farm|vineyard|hiking|village/.test(name)) return "tuscany";
  const choices = ["valencia", "tyrol", "vienna", "tuscany"] as const;
  const seed = Array.from(trip.id).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 0);
  return choices[seed % choices.length];
}

export function TripArt({ trip }: { trip: Pick<Trip, "id" | "name" | "cover"> }) {
  return <Image accessible={false} aria-hidden source={postcardSources[coverFor(trip)]}
    resizeMode="cover" style={{ width: "100%", aspectRatio: 3.2, backgroundColor: "#fff0a1" }} />;
}

export function TripPostcard({ trip, portraits, icon }: { trip: Trip; portraits?: ReactNode; icon?: ReactNode }) {
  const { width } = useWindowDimensions();
  const narrow = width < 520;
  const compact = width < 850;
  const web = Platform.OS === "web";
  return <View nativeID="trip-postcard" style={{ flexDirection: web ? undefined : narrow ? "column-reverse" : "row", alignItems: "stretch", borderRadius: 16, overflow: "hidden", backgroundColor: "#173e35" }}>
    <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, minHeight: web ? undefined : narrow ? 92 : compact ? 130 : 206, padding: web ? undefined : compact ? 14 : 28, justifyContent: "center", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: web ? undefined : compact ? 8 : 12 }}>{icon}<Text accessibilityRole="header" aria-level={1} numberOfLines={1}
        accessibilityLabel={trip.name} style={{ color: "#fff8df", fontFamily: displayFace, fontStyle: "italic", fontWeight: "700", minWidth: 0,
        flexShrink: 1, fontSize: web ? undefined : narrow ? 30 : compact ? 32 : 48, letterSpacing: -1 }}>{trip.name}</Text></View>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>{portraits}
      <Text style={{ color: "#fff8df", fontSize: 15 }}>{trip.members.length} {trip.members.length === 1 ? "traveller" : "travellers"}</Text></View>
    </View>
    <Image accessible={false} aria-hidden source={postcardSources[coverFor(trip)]} resizeMode="cover"
      style={web ? undefined : narrow ? { width: "100%", height: 72 } : { width: compact ? "33%" : "40%", height: undefined, alignSelf: "stretch" }} />
  </View>;
}
