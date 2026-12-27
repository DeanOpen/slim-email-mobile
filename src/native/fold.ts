import { addPluginListener, invoke } from "@tauri-apps/api/core";
import type { FactSource, WindowFacts } from "../layout/screen";

/** The native half is `plugins/window-fold`. */
export const windowFold: FactSource = {
  listen: (onFacts) => addPluginListener<WindowFacts>("window-fold", "change", onFacts),
  read: () => invoke<WindowFacts>("plugin:window-fold|current"),
};
