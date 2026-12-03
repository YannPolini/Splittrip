import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { displayFace } from "./postcards";

export const paperInk = "#293a30";
export function ReceiptPaper({ title, children, stretch = false }: { title: string; children: ReactNode; stretch?: boolean }) {
  return <View style={{ width: "100%", flexGrow: stretch ? 1 : 0, alignSelf: stretch ? "stretch" : "flex-start", paddingBottom: stretch ? 0 : 8 }}>
    <View style={{ padding: 20, flexGrow: stretch ? 1 : 0, gap: 12, borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: "hidden", backgroundColor: "#fff0a1" }}>
      <Text accessibilityRole="header" style={{ color: paperInk, fontFamily: displayFace, fontSize: 24, fontWeight: "700" }}>{title}</Text>
      {children}
    </View>
    <View accessible={false} aria-hidden style={{ height: 7, flexDirection: "row", overflow: "hidden" }}>
      {Array.from({ length: 96 }, (_, i) => <View key={i} style={styles.tooth} />)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  tooth: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 7,
    borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#fff0a1" },
});
