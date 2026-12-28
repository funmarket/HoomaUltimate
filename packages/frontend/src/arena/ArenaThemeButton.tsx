import { Suspense, useState } from "react";
import type { AppearanceChoice } from "@hooma/ui/settings";
import { lazyWithReload } from "@hooma/ui/lazy";
import { PaletteIcon } from "../ui/HoomaIcons";

const ArenaThemeSheet = lazyWithReload(() =>
  import("./ArenaThemeSheet").then((module) => ({ default: module.ArenaThemeSheet })),
);

/** The app's own themes: the same choice as in Settings. */
export type ArenaAppearance = {
  readonly choices: readonly AppearanceChoice[];
  readonly current: () => string;
  readonly choose: (value: string) => void;
};

/** Changes HOOMA's theme from the corner of the Arena banner. */
export function ArenaThemeButton(appearance: ArenaAppearance) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="arena-theme"
        aria-label="Theme"
        onClick={() => setOpen(true)}
      >
        <PaletteIcon size={16} />
      </button>
      {open ? (
        <Suspense fallback={null}>
          <ArenaThemeSheet {...appearance} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
