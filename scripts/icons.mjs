// Makes every icon of the app from the brand artwork:
//   node scripts/icons.mjs ~/code_env/slim-email-website/brand
// Chrome draws them, because other converters skip some of the glass effects.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const brand = process.argv[2];
if (!brand) throw new Error("Give the folder with the brand artwork");
const root = resolve(import.meta.dirname, "..");
const art = (name) => readFileSync(join(brand, `${name}.svg`), "utf8");
const work = mkdtempSync(join(tmpdir(), "icons-"));

/** One change that has to apply, so new artwork can't quietly give a wrong icon. */
function swap(svg, from, to) {
  if (!(typeof from === "string" ? svg.includes(from) : from.test(svg))) throw new Error(`The artwork changed: ${from}`);
  return svg.replace(from, to);
}

// Always drawn at full size and scaled down after: Chrome has no small windows.
const FULL = 1024;
let page = 0;
function draw(svg, size, file, { clear = false, grey = false } = {}) {
  const out = resolve(root, file);
  mkdirSync(dirname(out), { recursive: true });
  const html = join(work, `${page++}.html`);
  const sized = svg.replace(/(<svg[^>]*?) width="\d+" height="\d+"/, `$1 width="${FULL}" height="${FULL}"`);
  writeFileSync(html, `<!doctype html><style>html,body{margin:0;overflow:hidden}svg{display:block${grey ? ";filter:grayscale(1)" : ""}}</style>${sized}`);
  execFileSync(CHROME, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--user-data-dir=${join(work, "profile")}`,
    ...(clear ? ["--default-background-color=00000000"] : []),
    `--window-size=${FULL},${FULL}`, `--screenshot=${out}`, `file://${html}`,
  ], { stdio: "ignore" });
  if (size !== FULL) execFileSync("sips", ["-z", `${size}`, `${size}`, out], { stdio: "ignore" });
}

// The glass is a circle of 576 around (512, 500). A launcher shows the middle 72 of the
// layer's 108dp, so 50dp gives the glass the same 70% of the icon as on a computer.
const SPAN = (576 * 108) / 50;
const LAYER = `viewBox="${512 - SPAN / 2} ${500 - SPAN / 2} ${SPAN} ${SPAN}"`;
const TILE = /\n<g clip-path="url\(#tileC\)">[\s\S]*?\n<\/g>\n/;
const EDGE = /<rect x="10[01]" y="10[01]" width="82[24]" height="82[24]"[^>]*fill="none"[^>]*\/>/;
const GLASS = /<!-- ===== glass blob ===== -->[\s\S]*(?=<\/svg>)/;

const dark = art("dark-square");
const glass = (svg) => {
  const bare = swap(svg, TILE, "\n");
  return EDGE.test(bare) ? bare.replace(EDGE, "") : bare;
};
const layer = (svg) => swap(svg, /viewBox="[^"]*"/, LAYER);
/** The layer is larger than the artwork's canvas: the colour behind it has to reach the edges. */
const spread = (svg) => swap(swap(svg, /<clipPath id="tileC">[\s\S]*?<\/clipPath>/, '<clipPath id="tileC"><rect x="-200" y="-200" width="1424" height="1424"/></clipPath>'),
  '<rect x="0" y="0" width="1024" height="1024" fill="url(#tile)"/>', '<rect x="-200" y="-200" width="1424" height="1424" fill="url(#tile)"/>');
const behind = spread(swap(dark, GLASS, ""));

// Themed icons use one colour: the outline of the glass and the fold of the envelope.
const blob = /<clipPath id="g"><path d="([^"]+)"/.exec(dark)[1];
const mono = `<svg xmlns="http://www.w3.org/2000/svg" ${LAYER} width="1024" height="1024">
<defs><clipPath id="g"><path d="${blob}"/></clipPath></defs>
<g fill="none" stroke="#fff" stroke-linejoin="round"><path d="${blob}" stroke-width="72" clip-path="url(#g)"/><path d="M236 380 L512 566 L788 380" stroke-width="40" clip-path="url(#g)"/></g>
</svg>`;

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const round = swap(dark, /viewBox="[^"]*"/, 'viewBox="100 88 824 824"').replace(/(<svg[^>]*>)/, '$1<style>:root{clip-path:circle(50%)}</style>');
for (const [name, scale] of Object.entries(DENSITIES)) {
  const dir = `icons/android/mipmap-${name}`;
  draw(layer(glass(dark)), 108 * scale, `${dir}/ic_launcher_foreground.png`, { clear: true });
  draw(layer(behind), 108 * scale, `${dir}/ic_launcher_background.png`);
  draw(mono, 108 * scale, `${dir}/ic_launcher_monochrome.png`, { clear: true });
  draw(swap(art("dark-app"), /viewBox="[^"]*"/, 'viewBox="70 70 884 884"'), 48 * scale, `${dir}/ic_launcher.png`, { clear: true });
  draw(round, 48 * scale, `${dir}/ic_launcher_round.png`, { clear: true });
}
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`;
mkdirSync(join(root, "icons/android/mipmap-anydpi-v26"), { recursive: true });
for (const name of ["ic_launcher", "ic_launcher_round"]) writeFileSync(join(root, `icons/android/mipmap-anydpi-v26/${name}.xml`), adaptive);
draw(dark, 512, "icons/android/store-512.png");

// iOS draws its own background behind the dark one, and colours the grey one.
const set = "icons/ios/AppIcon.appiconset";
draw(art("light-square"), 1024, `${set}/light.png`);
draw(glass(dark), 1024, `${set}/dark.png`, { clear: true });
draw(dark, 1024, `${set}/tinted.png`, { grey: true });
const image = (filename, value) => ({
  ...(value && { appearances: [{ appearance: "luminosity", value }] }), filename, idiom: "universal", platform: "ios", size: "1024x1024",
});
writeFileSync(join(root, set, "Contents.json"), `${JSON.stringify({
  images: [image("light.png"), image("dark.png", "dark"), image("tinted.png", "tinted")], info: { author: "xcode", version: 1 },
}, null, 2)}\n`);

// Inside the app and in a browser.
draw(art("light-small"), 160, "public/logo-light.png", { clear: true });
draw(art("dark-small"), 160, "public/logo-dark.png", { clear: true });
draw(dark, 180, "public/apple-touch-icon.png");
draw(dark, 512, "public/icon-512.png");
draw(dark, 192, "public/icon-192.png");
draw(layer(spread(dark)), 512, "public/icon-maskable-512.png");

rmSync(work, { recursive: true, force: true });
