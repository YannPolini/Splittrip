import { useState } from "react";
import { launchImageLibraryAsync } from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { photoPrefix } from "@/lib/account-profile";
import { Pressable } from "react-native";
import type { PhotoPickerProps } from "./photo-picker";

export function PhotoPicker({ onPhoto, onError, disabled, children }: PhotoPickerProps) {
  const [reading, setReading] = useState(false);
  async function choose() {
    setReading(true);
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], shape: "oval" });
      if (result.canceled) return;
      const asset = result.assets[0];
      const side = Math.min(asset.width, asset.height);
      const context = ImageManipulator.manipulate(asset.uri);
      try {
        context.crop({ originX: Math.floor((asset.width - side) / 2), originY: Math.floor((asset.height - side) / 2), width: side, height: side });
        context.resize({ width: Math.min(side, 384), height: Math.min(side, 384) });
        const image = await context.renderAsync();
        try {
          const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
          if (!saved.base64) throw new Error();
          onPhoto(photoPrefix + saved.base64);
        } finally { image.release(); }
      } finally { context.release(); }
    } catch { onError("Could not read this photo. Try a different image."); }
    finally { setReading(false); }
  }
  return <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" disabled={disabled || reading}
    onPress={choose} style={{ borderRadius: 48, opacity: reading ? .6 : 1 }}>{children}</Pressable>;
}
