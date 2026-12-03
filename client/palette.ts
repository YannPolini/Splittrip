export const light = { canvas: "#fafbf6", paper: "#ffffff", ink: "#21332e", muted: "#51615b", line: "#cbd6cc", action: "#a92218", onAction: "#ffffff", danger: "#a23727" };
export const dark: typeof light = { canvas: "#18231f", paper: "#24332c", ink: "#f2f4e9", muted: "#bccbc1", line: "#506459", action: "#ffac9d", onAction: "#38110c", danger: "#ffaaa4" };

const tokens = Object.keys(light) as (keyof typeof light)[];
export const webPalette = Object.fromEntries(tokens.map(key => [key, `var(--screen-${key})`])) as typeof light;

function cssVariables(colors: typeof light) {
  return tokens.map(key => `--screen-${key}:${colors[key]}`).join(";");
}

export const themeStyles = `:root{color-scheme:light dark;${cssVariables(light)}}@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){${cssVariables(dark)}}}:root[data-theme="dark"]{color-scheme:dark;${cssVariables(dark)}}:root[data-theme="light"]{color-scheme:light}html,body{background:var(--screen-canvas);color:var(--screen-ink)}`;
