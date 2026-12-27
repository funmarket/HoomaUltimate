import type { HoomaGPreset } from "@hooma/contracts/whistle";
import { useHoomaTranslation } from "@hooma/ui";
import { hoomaGBallSizing, hoomaGCaption, hoomaGImage } from "../whistle/hooma-g";
import "./arena-parts.css";

/** HOOMA-G as Whistle knows it: the face and what it says, in the reader's language. */
export function HoomaGSay({ preset }: { readonly preset: HoomaGPreset }) {
  const { language } = useHoomaTranslation("common");
  return (
    <span className="arena-say" dir="auto">
      <img src={hoomaGImage(preset)} alt="" style={hoomaGBallSizing(preset)} />
      {hoomaGCaption(preset, language)}
    </span>
  );
}
