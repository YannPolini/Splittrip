import { iconPaths, type IconProps } from "./icon-paths";
export function LineIcon({ name, color, size = 20, strokeWidth = 1.8 }: IconProps) {
  return <svg data-line-icon={name} aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>;
}
