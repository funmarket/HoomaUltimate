import { useState } from "react";
import { AppearanceSettings } from "@hooma/ui";
import { getWebAppearanceMode, saveWebAppearanceMode, webAppearanceChoices } from "./theme";

// Use the same global control without leaving an unsaved Ride draft.
export function RideFormAppearance() {
  const [mode, setMode] = useState(getWebAppearanceMode);
  const choices = webAppearanceChoices();
  if (!choices.length) return null;
  return (
    <div className="hooma-lane--content">
      <details>
        <summary className="hooma-outline-control">Appearance</summary>
        <AppearanceSettings
          mode={mode}
          choices={choices}
          onChange={(next) => {
            saveWebAppearanceMode(next);
            setMode(next);
          }}
        />
      </details>
    </div>
  );
}
