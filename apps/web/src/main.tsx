import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HoomaRouter } from "./app/router/HoomaRouter";
import "@fontsource/pridi/500.css";
import "@fontsource/pridi/600.css";
import "@fontsource/saira-semi-condensed/700.css";
import "@hooma/ui/bottom-nav.css";
import "./styles.css";
import "./theme.css";
import "@hooma/ui/palettes.css";
import "@hooma/ui/fonts.css";
import "@hooma/ui/controls.css";
import "@hooma/ui/text-direction.css";
import "./hooma-membership.css";
import "./entity-lifecycle.css";
import "./account/account.css";
import "./telegram/runtime.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HoomaRouter />
  </StrictMode>,
);
