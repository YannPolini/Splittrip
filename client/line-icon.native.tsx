import Svg, { Path } from "react-native-svg";
import { iconPaths, type IconProps } from "./icon-paths";
export function LineIcon({ name, color, size = 20, strokeWidth = 1.8 }: IconProps) {
  return <Svg accessible={false} width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d={iconPaths[name]} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}
