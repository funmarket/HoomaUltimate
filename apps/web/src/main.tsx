import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HoomaRouter } from "./app/router/HoomaRouter";
import "@fontsource/pridi/500.css";
import "@fontsource/pridi/600.css";
import "@hooma/ui/bottom-nav.css";
import "@hooma/frontend/communities.css";
import "@hooma/frontend/teams.css";
import "@hooma/frontend/play.css";
import "@hooma/frontend/play-player-listing.css";
import "@hooma/frontend/whistle.css";
import "@hooma/frontend/gamers.css";
import "@hooma/frontend/gamers-home.css";
import "@hooma/frontend/hooma-now.css";
import "./styles.css";
import "./theme.css";
import "@hooma/ui/palettes.css";
import "@hooma/ui/controls.css";
import "@hooma/ui/text-direction.css";
import "./hooma-membership.css";
import "./entity-lifecycle.css";
import "./account/account.css";
import "./profile/profile.css";
import "./profile/user-card.css";
import "./telegram/runtime.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HoomaRouter />
  </StrictMode>,
);
