import i18n from "@core/i18n";

/** What the shared calendar catalog doesn't already say. */
const en = {
  views: "Calendar view",
  agenda: "Agenda",
  day: "Day",
  week: "Week",
  month: "Month",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  settings: "Calendar settings",
  sync: "Sync now",
  useWhen: "Set to {{when}}",
  teamsMade: "Create a Teams meeting",
  pickDate: "Choose a date, {{month}} shown",
  chooseDate: "Choose a date",
  openDay: "Open {{date}}, {{events}}",
  earlier: "Show earlier days",
  later: "Show more days",
  nothingAhead: "Nothing planned in the next {{count}} days",
  answer: "Going?",
  answerFrom: "{{organizer}} is waiting for your answer",
  answered: "Tap another answer to change it",
  newEvent: "New event",
  endsEarly: "The end has to be after the start",
  addEmail: "Add an email address",
  dropped: "Event not saved",
  directions: "Open in maps",
  loadFailed: "Couldn't load your calendar",
  loadFailedHint: "Try again in a moment.",
  allDayMore: "{{count}} more all-day events",
};

i18n.addResourceBundle("en", "mobile", { calendarScreen: en }, true, true);
