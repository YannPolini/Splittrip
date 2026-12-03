const variants= [
  { key: "cream", label: "Cream", src: "/apple-touch-icon.png" },
  { key: "light", label: "Light", src: "/apple-touch-icon-light.png" },
  { key: "dark", label: "Dark", src: "/apple-touch-icon-dark.png" },
] as const;

// Serve a complete head up front so the Home Screen installer can read it without running JavaScript.
export async function GET(_request: Request, { params }: { params: Promise<{ style: string }> }) {
  const { style } = await params;
  const selected = variants.find(variant => variant.key === style);
  if (!selected) return new Response("Icon not found", { status: 404 });

  const choices = variants.map(({ key, label, src }) => `
    <a href="/home-icon/${key}"${key === style ? ' aria-current="page"' : ""}>
      <img src="${src}" width="72" height="72" alt="">${label}
    </a>`).join("");
  return new Response(`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Splittrip</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Splittrip">
<link rel="manifest" href="/site.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="${selected.src}">
<link rel="stylesheet" href="/home-icon.css">
</head><body><main class="home-icon-picker">
<a class="home-icon-back" href="/account">← Account</a>
<h1>Home Screen icon</h1>
<nav aria-label="Icon color">${choices}</nav>
<p>In Safari, choose a color, then tap <strong>Share → Add to Home Screen</strong>.</p>
<p>Already have Splittrip on your Home Screen? Add the new icon first, then remove the old one.</p>
</main></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
