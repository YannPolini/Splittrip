import { Image } from "react-native";
import { lockup, wordmark } from "./brand-assets";

export function Brand({ showTagline = false }: { showTagline?: boolean }) {
  return <Image source={showTagline ? lockup : wordmark} resizeMode="contain"
    accessibilityLabel={showTagline ? "Splittrip. Put it on the trip." : "Splittrip"}
    style={showTagline ? { width: 204, height: 204, borderRadius: 16 }
      : { width: 140, height: 40, borderRadius: 5 }} />;
}
