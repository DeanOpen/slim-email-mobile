import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@core/queries/client";
import "@core/i18n";
import "./i18n/mobile";
import "@fontsource-variable/geist";
import "@fontsource-variable/inter";
import "./styles/app.css";
import App from "./App";
import { DemoBar } from "./demo/DemoBar";
import { StartGate } from "./screens/StartGate";

// Shared code takes the look off again where storage is blocked.
document.documentElement.dataset.ui = "beta";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <StartGate><App /></StartGate>
      <DemoBar />
    </QueryClientProvider>
  </React.StrictMode>,
);
