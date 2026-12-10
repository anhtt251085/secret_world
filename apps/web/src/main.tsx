import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { detectLocale } from "./i18n";
import { useApp } from "./state/store";
import "./styles.css";

useApp.getState().set({ locale: detectLocale() });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
