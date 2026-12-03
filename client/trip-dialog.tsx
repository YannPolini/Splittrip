import { displayFace } from "./postcards";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { usePalette } from "./ui";

export function TripDialog({ title, children, onClose, header, footer, dismissOnBackdropPress }: {
  title: string; children: ReactNode; onClose: () => void; header?: ReactNode; footer?: ReactNode; dismissOnBackdropPress?: boolean;
}) {
  const c = usePalette();
  return <Modal transparent visible onRequestClose={onClose} animationType="none">
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: "rgba(10,14,22,0.60)", padding: 18, alignItems: "center", justifyContent: "center" }}>
      {dismissOnBackdropPress && <Pressable accessible={false} focusable={false} onPress={onClose} style={StyleSheet.absoluteFill} />}
      <View accessibilityViewIsModal aria-label={title} style={{ maxHeight: "90%", width: "100%", maxWidth: 480,
        backgroundColor: c.paper, borderColor: c.line, borderWidth: 1, borderRadius: 16 }}>
        {header}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: header ? 14 : 22, gap: 16 }}>
          {!header && <Text accessibilityRole="header" style={{ fontFamily: displayFace, fontSize: 26, fontWeight: "700", color: c.ink }}>{title}</Text>}
          {children}
        </ScrollView>
        {footer}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
