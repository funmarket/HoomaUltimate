import { useState } from "react";
import { AppearanceOptions } from "@hooma/ui/settings";
import { ArenaSheet } from "./ArenaSheet";
import type { ArenaAppearance } from "./ArenaThemeButton";

/** HOOMA's themes to choose from; the page behind it changes at once. */
export function ArenaThemeSheet({
  choices,
  current,
  choose,
  onClose,
}: ArenaAppearance & { readonly onClose: () => void }) {
  const [mode, setMode] = useState(current);
  return (
    <ArenaSheet title="Theme" onClose={onClose}>
      <AppearanceOptions
        mode={mode}
        choices={choices}
        onChange={(value) => {
          choose(value);
          setMode(value);
        }}
      />
    </ArenaSheet>
  );
}
