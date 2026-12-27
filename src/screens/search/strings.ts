import i18n from "@core/i18n";

/** What the shared search catalog doesn't already say. */
const en = {
  filters: "Filters",
  unread: "Unread",
  files: "Has files",
  mine: "From me",
  starred: "Starred",
  when: "Any time",
  where: "Everywhere",
  whenTitle: "When",
  whereTitle: "Where",
  results_one: "{{count}} result",
  results_other: "{{count}} results",
  resultsMax: "First {{count}} results",
  people: "People",
  mailFrom: "Mail from {{name}}",
  matched: "Found in: {{where}}",
  removed: "Search removed",
  cleared: "Recent searches cleared",
  failed: "Search didn't work",
  failedHint: "Try again in a moment.",
  noResultsHint: "Try fewer or different words.",
  aiHint: "Turn these words into a filter with AI",
  startTitle: "Find any email",
};

i18n.addResourceBundle("en", "mobile", { searchScreen: en }, true, true);
