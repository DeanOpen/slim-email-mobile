import i18n from "@core/i18n";
import "./strings"; // First: this adds to it and renames two pages.

const set = {
  test: "Test", done: "Done", clear: "Clear", restore: "Restore", custom: "Custom", standard: "Standard", removeSure: "Tap again to remove",
  color: "Color {{n}}", otherColor: "Any other color",
  find: "Search settings", found_one: "{{count}} setting", found_other: "{{count}} settings",
  accounts: {
    markers: "Marking accounts", markersHint: "Set each account's color and short name on its own page above.", each: "An account's name, color and theme",
    signIn: "Signing in", appsHint: "Only if you registered your own.", sync: "Mail check", themeHint: "Used while only this account's mail is shown.",
  },
  server: { apps: "Other AI apps can use your mail through Slim Email on a computer. A phone can't offer that, because the system pauses apps in the background." },
  inbox: { previewHint: "How many lines is on the Layout page.", computer: "On a computer", computerHint: "This device follows the Layout page instead." },
  reading: { messages: "Messages", after: "After you act on one" },
  writing: { recipients: "Recipients", recipientsHint: "Off suggests only people from the account you write from." },
  notify: { tabs: "Tabs that notify" },
  look: {
    colors: "Change single colors", region: "Dates", regionHint: "For example {{example}}", otherFont: "Another font", otherFontHint: "The name of any Google font. Leave it empty for the standard one.",
  },
  calendar: {
    of: "Calendars of {{email}}", contactsOf: "Contacts of {{email}}", server: "Connect a calendar server", books: "Connect an address book",
    google: "Google Calendar", microsoft: "Microsoft Calendar", consent: "Asks once for permission.", sync: "Check for changes", hidden: "Hidden",
    show: "Show in the calendar", forNew: "Used for new events", disconnect: "Disconnect calendars", disconnectSure: "Tap again to disconnect",
    contactsOff: "Disconnect contacts", url: "Server address", reuse: "Use the calendar sign-in",
    contactsHint: "Contacts are read only. Their names and photos show up in search and when you write. Works with Fastmail, iCloud, Nextcloud and other CardDAV servers.",
  },
  tabs: {
    order: "Order of tabs", orderHint: "Mail lands in the first tab that matches, from top to bottom. Important stays first and Other stays last.",
    new: "New tab", create: "Create tab", delete: "Delete tab", bundles: "Bundles", what: "What lands here", shown: "How it shows",
    relabelHint: "Sorts the mail you already have.", needName: "Give the tab a name.", needMatch: "Fill in at least one thing to match, or an AI check.",
  },
  labels: { asTab: "Show as an inbox tab", delete: "Delete label" },
  snippets: { use: "Type ; and the shortcut while writing to insert one.", delete: "Delete snippet" },
  rules: {
    existing: "Mail you already have", existingHint: "Runs tabs, categories and rules on every conversation again.",
    conditionHint: "By sender, recipient, subject, label or attachment. Off checks every new email.", readBodyHint: "Otherwise it sees only the sender, the subject and the first line.",
    step: "Action {{n}}", up: "Move action {{n}} up", down: "Move action {{n}} down", label: "Label", text: "Text", tokenHint: "Only if the receiver asks for one.", delete: "Delete rule",
  },
  cond: {
    match: "How tests combine", all: "All match", any: "Any matches", none: "None match", removeGroup: "Remove group",
    notGroup: "none of ({{text}})", notAll: "not all of ({{text}})", some: "Not all match", label: "Has label {{name}}", notLabel: "No label {{name}}", noAttachment: "No attachment",
    turn: "Reverse", turnHint: "Matches when this is not true.", byChat: "Answered by {{model}}.", usual: "Usual ({{pct}}%)",
  },
  sort: {
    tabChecks: "Tab AI checks", missing_one: "{{count}} standard category removed", missing_other: "{{count}} standard categories removed",
    belongs: "What belongs here", blank: "Leave it empty for the standard description.", remove: "Remove category",
    ownKey: "Change its API key", keyHint: "Without a key of its own it uses your AI key.", first: "Try this one first",
  },
  ai: {
    localHint: "On a phone, localhost is the phone. Use your computer's address on your network.",
    test: "Check that it works", testHint: "Sends two words to {{model}}.", testOk: "{{model}} answered in {{ms}} ms",
    blank: "Default means {{model}}.", jobs: "Which model does what", default: "Default", findModel: "Find a model", models: "Models", useDefault: "Default ({{model}})",
    moreModels: "{{count}} more. Search to find them.", useTyped: "Use {{model}}", period: "Period",
    learn: "Learn", relearn: "Learn again", viewVoice: "What it learned", clearVoice: "Forget my voice", clearVoiceSure: "Tap again to forget",
  },
  translate: {
    llm: "The email's text goes to your AI provider.", on_device: "Private and free. Nothing leaves this device.",
    languages: "Languages you haven't downloaded in the system's settings go to the AI model instead.",
  },
  search: { cost: "The first index takes a while and uses the battery. Keep the device charging.", download: "Downloads about {{size}} once.", rebuild: "Build the index again", history: "Forget what I opened" },
  storage: { used: "Space used", about: "Mail, attachments and the search index. The system decides where apps keep their data." },
  transfer: { export: "Export settings", exportHint: "To a file, as a backup or for another device.", import: "Import settings", save: "Save file" },
  stats: { show: "Mail", pair: "{{sent}} sent, {{received}} received", daily: "Emails a day. Tap a bar for its numbers.", weekly: "Emails a week. Tap a bar for its numbers.", totals: "Totals" },
  keys: {
    about: "For a tablet or a docked phone with a keyboard. Changes also apply to your computers.", changed_one: "{{count}} shortcut changed", changed_other: "{{count}} shortcuts changed",
    computer: "With a mouse and keyboard", computerHint: "These change how Slim Email works on a computer.", selectHint: "The cursor moves to the next email after you select one.",
    reset: "Go back to the standard keys", change: "Change", add: "Add a shortcut", back: "Back to standard", recordHint: "Press a key, a combination, or two keys in a row. Esc cancels.",
  },
  signature: { write: "Write with AI", html: "Edit as HTML" },
  apps: { more: "More help", guide: "Full guide with pictures" },
};

const settings = {
  group: { organize: "Organize", ai: "AI" },
  page: {
    reading: "Reading", writing: "Writing", calendar: "Calendar and contacts", tabs: "Inbox tabs", labels: "Labels", snippets: "Snippets", rules: "Rules",
    ai: "AI model and writing", sorting: "Sorting", translation: "Translation", search: "Search", shortcuts: "Keyboard shortcuts", stats: "Email activity",
    storage: "Storage and backup", apps: "Your own sign-in apps", tab: "Edit tab", newTab: "New tab", rule: "Rule",
  },
};

i18n.addResourceBundle("en", "mobile", { set, settings }, true, true);
