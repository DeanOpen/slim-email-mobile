/**
 * The demo: a sample mailbox anyone can open without an account or a network.
 *
 * The flag sits in the session: it survives the reload that starts the demo and
 * is gone when the demo is left or the app is closed. The first script in
 * index.html reads it before any module runs: it gives the demo storage of its
 * own and tells the web view to refuse everything from outside the app.
 */
const FLAG = "slimemail.demo";

export const DEMO = typeof document !== "undefined" && document.documentElement.dataset.demo != null;

export function startDemo() {
  sessionStorage.clear();
  sessionStorage.setItem(FLAG, "1");
  location.reload();
}

/** Everything the demo holds is in memory, so the reload is what erases it. */
export function leaveDemo() {
  sessionStorage.clear();
  location.reload();
}
