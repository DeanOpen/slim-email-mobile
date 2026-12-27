import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";

export const mayNotify = () => isPermissionGranted().catch(() => false);

/** Shows the system's own question. Only ever from a tap, after saying what it is for. */
export const askToNotify = () => requestPermission().then((answer) => answer === "granted", () => false);
