import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HoomaRouter } from "./app/router/HoomaRouter";
import "@fontsource/pridi/500.css";
import "@fontsource/pridi/600.css";
import "@fontsource/saira-semi-condensed/700.css";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/500.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/source-sans-3/700.css";
import "@fontsource/noto-sans-arabic/400.css";
import "@fontsource/noto-sans-arabic/500.css";
import "@fontsource/noto-sans-arabic/600.css";
import "@fontsource/noto-sans-arabic/700.css";
import "@hooma/ui/bottom-nav.css";
import "./styles.css";
import "./theme.css";
import "@hooma/ui/typography.css";
import "@hooma/ui/palettes.css";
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
