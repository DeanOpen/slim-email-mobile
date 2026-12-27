/**
 * The shared sample data uses real companies, products and one real author. The
 * demo ships in the stores, so `build/redirects.ts` runs this over those files
 * while building: invented names, and addresses under .example, which belong to
 * nobody. `test/demo.test.ts` fails when one of REAL is left.
 */

/** Longer names first: "Hacker Newsletter" before "Hacker News". */
const NAMES: [string, string][] = [
  ["Matt Levine (Bloomberg)", "Nora Feld (Market Notes)"], ["Matt Levine", "Nora Feld"], ["Bloomberg", "Market Notes"], ["Money Stuff", "Loose Change"],
  ["The Pragmatic Engineer", "The Steady Builder"], ["THE PRAGMATIC ENGINEER", "THE STEADY BUILDER"], ["pragmaticengineer", "steadybuilder"],
  ["Changelog News", "Patch Notes Weekly"], ["Hacker Newsletter", "Builder Digest"], ["Hacker News", "the builder boards"], ["Show HN: a", "A"],
  ["Berlin Systems Meetup", "Berlin Systems Evening"], ["RustConf", "SystemsConf"], ["Meetup", "Gatherings"],
  ["Hetzner Online", "Rackhaus Online"], ["Hetzner", "Rackhaus"], ["DigitalOcean", "Cloudpond"], ["Cloudflare", "Edgewall"], ["Tailscale", "Meshline"],
  ["Namecheap", "Domainbarn"], ["Vercel", "Shiplet"], ["Stripe", "Payfold"], ["Figma", "Sketchroom"], ["Notion", "Pagewell"], ["Calendly", "Meetslot"],
  ["GitHub", "Codeyard"], ["Linear", "Tasklane"], ["LIN-", "TSK-"], ["LinkedIn", "Workcircle"],
  ["Amazon.com", "Parcelbay"], ["Amazon", "Parcelbay"], ["Spotify", "Tunewell"], ["Discover Weekly", "Weekly Mix"], ["Release Radar", "New Releases list"],
  ["Duolingo", "Lingopath"], ["AIRBNB", "STAYS"], ["Airbnb", "Stays"], ["TopCV", "Jobs"], ["Kleinanzeigen", "Flohmarkt"], ["Mercari", "Koyabashi Pay"], ["LINE", "Hibiki Chat"],
  ["Pingo Doce", "Groceries"], ["Anker 65W", "65W"], ["Visa ••••", "card ••••"], ["Acme", "Ardent Labs"],
  ["Apple Support", "Account Support"], ["Apple ID", "account ID"], [" chez Apple", ""], ["l'app iOS", "l'app mobile"],
  ['"Google Meet', '"Video call'], ["Google Meet", "video call"], ['"Zoom"', '"Video call"'], ['"Google Calendar"', '"Calendar"'], ["Calendar (Outlook)", "Calendar"], [" (Outlook)", ""],
  ["Fastmail throttled us", "One provider throttled us"], ["Gmail: no, Fastmail: yes, Dovecot: yes", "two of the three servers we tried"], ["Yahoo's", "slow providers'"],
  ["Postgres replication", "database replication"], ["Terraform:", "Infrastructure:"], ["PostgreSQL, Kafka", "SQL, queues"], ["M1 Air", "small laptop"], ["Chrome on Windows", "a browser on a laptop"],
  ["Meridian Health", "Larkmoor Clinics"], ["NDA-Meridian", "NDA-Larkmoor"], ["Meridian", "Larkmoor"],
  ["Ferrous Systems", "Ironwood Systems"], ["ferrous-systems", "ironwood"], ["Northbeam", "Norrwick"], ["northbeam", "norrwick"], ["Brightline", "Birkeskog"], ["TalentBridge", "Hirewell"],
  ["Slim Email Cloud", "Slim Email"], ["Comail mock PDF", "Sample document"], ["mock/gpt", "demo-model"], ["Added (mock)", "Added"], ["comail-web", "norrwick-web"], ["Drafts in comail", "Drafts"],
];

/** Address to address. Subdomains follow, and so do the escaped dots of a pattern. */
const DOMAINS: [string, string][] = [
  ["news.bloomberg.com", "marketnotes"], ["email.meetup.com", "gatherings"], ["notify.cloudflare.com", "edgewall"], ["makernotes.notion.site", "pagewell"], ["notion.site", "pagewell"],
  ["cloudflare.com", "edgewall"], ["substack.com", "letters"], ["github.com", "codeyard"], ["linear.app", "tasklane"], ["stripe.com", "payfold"], ["vercel.com", "shiplet"], ["figma.com", "sketchroom"],
  ["changelog.com", "patchnotes"], ["amazon.com", "parcelbay"], ["calendly.com", "meetslot"], ["digitalocean.com", "cloudpond"], ["tailscale.com", "meshline"], ["rustconf.com", "systemsconf"],
  ["hackernewsletter.com", "builderdigest"], ["namecheap.com", "domainbarn"], ["duolingo.com", "lingopath"], ["spotify.com", "tunewell"], ["hetzner.com", "rackhaus"], ["linkedin.com", "workcircle"],
  ["sailthru.com", "mailroute"], ["cal.com", "meetslot"], ["photos.app", "pictures"], ["appleid-verify.top", "account-verify"], ["meet.google.com", "meet"], ["zoom.us", "meet"], ["teams.microsoft.com", "meet"],
  ["comail.app", "slimemail"], ["harborlabs.com", "harborlabs"], ["example.org", "elsewhere"], ["northbeam.com", "norrwick"], ["northbeam.internal", "internal.norrwick"], ["quietloop.dev", "quietloop"], ["helvetic.io", "wehrli"], ["brightline.se", "birkeskog"], ["atlaslegal.com", "bell-legal"],
  ["ferrous.systems", "ironwood"], ["ensci.fr", "fontaine"], ["studio-ma.jp", "watanabe"], ["atelier-lyon.fr", "atelier"], ["imobiliaria-baixa.pt", "imobiliaria"], ["casadorio.pt", "casadorio"],
  ["meridianhealth.example.com", "larkmoor"], ["meridianhealth.org", "larkmoor"], ["talentbridge.io", "hirewell"], ["saigonlabs.vn", "saigon"], ["jansen.nl", "jansen"], ["novak.cz", "novak"], ["obsly.io", "obsly"], ["pulsewatch.io", "pulsewatch"],
  ["skyway.air", "skyway"], ["ledgerline.bank", "ledgerline"], ["grubline.com", "grubline"], ["margins.email", "margins"], ["fieldnotes.coffee", "coffee"], ["fieldnotes.blog", "notes"], ["lumennotes.app", "lumennotes"],
  ["systemsdigest.dev", "systemsdigest"], ["threadline.social", "threadline"], ["urbanwear.shop", "urbanwear"], ["parcelpass.app", "parcelpass"], ["parcelroute.eu", "parcelroute"], ["prize-notify.xyz", "prizes"], ["acme.dev", "ardent"],
  ["doctolib.de", "praxis"], ["gmail.com", "mailbox"], ["outlook.com", "postbox"], ["fastmail.com", "letterbox"], ["proton.me", "inbox"], ["gmx.de", "postfach"], ["web.de", "briefkasten"],
];

/** What must be gone from the text that ships. */
export const REAL = [
  /\b(?:Matt Levine|Bloomberg|Money Stuff|Pragmatic Engineer|Changelog News|Hacker News|RustConf|Meetup|Hetzner|DigitalOcean|Cloudflare|Tailscale|Namecheap|Vercel|Stripe|Figma|Notion|Calendly|GitHub|Linear|LinkedIn|Amazon|Spotify|Discover Weekly|Release Radar|Duolingo|Airbnb|AIRBNB|TopCV|Kleinanzeigen|Mercari|Pingo Doce|Anker|Google Meet|Meridian|Northbeam|Ferrous|Apple ID|Apple Support)\b/,
  /picsum\.photos/,
  /@(?![\w.-]*\.example\b|example\.com\b)[\w-]+(?:\.[\w-]+)*\.(?:com|dev|app|io|email|systems|site|social|shop|coffee|blog|bank|air|eu|de|fr|jp|se|pt|nl|cz|vn|me|org|xyz|top)\b/,
];

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A whole word: "Linear" must not touch "linearGradient", nor "LINE" "OUTLINE". The n of a written-out "\\n" is no letter. */
const word = (text: string) => new RegExp(`${/^\w/.test(text) ? "(?:(?<!\\w)|(?<=\\\\[nt]))" : ""}${literal(text)}${/\w$/.test(text) ? "(?!\\w)" : ""}`, "g");
const names = NAMES.map(([real, ours]) => [word(real), ours] as const);
const domains = DOMAINS.map(([real, ours]) => [new RegExp(`(?<![\\w-])${literal(real).replaceAll("\\.", "(\\\\?)\\.")}(?![\\w-])`, "g"), ours] as const);

/** The logos drawn for the real companies become a letter in a plain colour. */
const TILE = /^( {2}"([\w.-]+)": tile\().*\),$/gm;
const COLOURS = ["#3b5bdb", "#0f766e", "#b45309", "#7c3aed", "#be123c", "#334155", "#15803d", "#0369a1"];

/** A picture from the web becomes one drawn in place, so the demo needs no network. */
const PICTURE = /https:\/\/picsum\.photos\/seed\/([\w-]+)\/(\d+)\/(\d+)/g;
function drawn(seed: string, width: number, height: number): string {
  const hue = [...seed].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 7);
  const at = (part: number) => Math.round(height * part);
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'>` +
    `<rect width='${width}' height='${height}' fill='hsl(${hue} 60% 86%)'/><circle cx='${Math.round(width * 0.7)}' cy='${at(0.35)}' r='${at(0.14)}' fill='hsl(${(hue + 40) % 360} 80% 94%)'/>` +
    `<path d='M0 ${at(0.7)}Q${Math.round(width * 0.3)} ${at(0.4)} ${Math.round(width * 0.6)} ${at(0.72)}T${width} ${at(0.6)}V${height}H0z' fill='hsl(${hue} 38% 56%)'/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg).replaceAll("'", "%27")}`;
}

/** The sample PDF is stored as base64; its text changes in place, at the same length, so its index stays right. */
const PDF = /"(JVBERi[A-Za-z0-9+/=]+)"/g;

/** One of the shared sample files, with nothing real left in it. */
export function invented(code: string): string {
  let out = code
    .replace(PDF, (_all, data: string) => `"${btoa(atob(data).replaceAll("Comail mock PDF", "Sample document"))}"`)
    .replace(TILE, (_all, start: string, domain: string) => {
      const ours = DOMAINS.find(([real]) => real === domain)?.[1] ?? domain;
      return `${start}"${COLOURS[ours.length % COLOURS.length]}", letter("${ours[0].toUpperCase()}")),`;
    })
    .replace(PICTURE, (_all, seed: string, width: string, height: string) => drawn(seed, Number(width), Number(height)));
  for (const [real, ours] of domains) out = out.replace(real, (_all, ...dots) => `${ours}${dots[0]}.example`);
  for (const [real, ours] of names) out = out.replace(real, ours);
  return out;
}
