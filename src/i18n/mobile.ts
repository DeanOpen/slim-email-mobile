import i18n from "@core/i18n";
import en from "./locales/en/mobile.json";

// Words only this app needs, one file per language. Everything else comes from
// the shared catalogs. English ships with the app; the others load on demand,
// before the language changes, so the screen never shows a mix.

type Catalog = Record<string, unknown>;

const LOADERS = import.meta.glob(["./locales/*/mobile.json", "!./locales/en/mobile.json"], { import: "default" }) as Record<string, () => Promise<Catalog>>;

/** Texts of the shared catalogs that speak of "this computer", said for a phone. */
function say(lng: string, words: Catalog) {
  i18n.addResourceBundle(lng, "mobile", words, true, true);
  i18n.addResourceBundle(lng, "server", words.serverWords, true, true);
}
say("en", en);

async function load(lng: string | undefined) {
  const base = lng?.split("-")[0];
  const loader = LOADERS[`./locales/${base}/mobile.json`];
  if (!base || !loader || i18n.hasResourceBundle(base, "mobile")) return;
  try {
    say(base, await loader());
  } catch (error) {
    // English stands in, and the next change tries again.
    console.warn(`Couldn't load the ${base} words`, error);
  }
}

const change = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = async (lng, callback) => {
  await load(lng);
  return change(lng, callback);
};
