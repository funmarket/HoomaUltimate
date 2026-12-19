import type { CSSProperties } from "react";
import { HOOMA_G_ENGLISH, type HoomaGPreset } from "@hooma/contracts/whistle";

const captions: Record<string, Partial<Record<HoomaGPreset, string>>> = {
  ar: {
    goal: "اضرب يا بدري!",
    miss: "فما حاجة!",
    easy: "بالبارد يا حبيبي!",
    pass: "بالملي يا فنّان!",
    respect: "صحّة ليك يا وحش!",
    how: "شنوة هذا !",
    go: "ولعت",
    no: "ارجع غدوة !",
    calm: "ما فماش ريزو !",
    sorry: "يزي عاد",
    save: "مريڨل ما تخافش",
  },
  fr: {
    goal: "Quel golazo !",
    miss: "À côté !",
    easy: "Trop facile !",
    pass: "Quelle passe !",
    respect: "Respect !",
    how: "Mais comment ?!",
    go: "Allez !",
    no: "Pas aujourd’hui !",
    calm: "Du calme !",
    sorry: "Pour moi !",
    save: "Quel arrêt !",
  },
  it: {
    goal: "Che gol!",
    miss: "Fuori!",
    easy: "Troppo facile!",
    pass: "Che passaggio!",
    respect: "Rispetto!",
    how: "Ma come?!",
    go: "Andiamo!",
    no: "Non oggi!",
    calm: "Tranquilli!",
    sorry: "Colpa mia!",
    save: "Che parata!",
  },
  es: {
    goal: "¡Golazo!",
    miss: "¡La falló!",
    easy: "¡Facilísimo!",
    pass: "¡Qué pase!",
    respect: "¡Respeto!",
    how: "¿¡Cómo!?",
    go: "¡Vamos!",
    no: "¡Hoy no!",
    calm: "¡Calma!",
    sorry: "¡Fue mía!",
    save: "¡Qué paradón!",
  },
  pt: {
    goal: "Golaço!",
    miss: "Perdeu!",
    easy: "Fácil demais!",
    pass: "Que passe!",
    respect: "Respeita!",
    how: "Como assim?!",
    go: "Bora!",
    no: "Hoje não!",
    calm: "Calma aí!",
    sorry: "Foi mal!",
    save: "Que defesa!",
  },
  de: {
    goal: "Was für ein Tor!",
    miss: "Daneben!",
    easy: "Viel zu einfach!",
    pass: "Starker Pass!",
    respect: "Respekt!",
    how: "Wie bitte?!",
    go: "Auf geht’s!",
    no: "Heute nicht!",
    calm: "Ganz ruhig!",
    sorry: "Mein Fehler!",
    save: "Was für ’ne Parade!",
  },
};

export function hoomaGCaption(preset: HoomaGPreset, language: string) {
  return captions[language.toLowerCase().split("-")[0] ?? ""]?.[preset] ?? HOOMA_G_ENGLISH[preset];
}

export function hoomaGImage(preset: HoomaGPreset) {
  return `/hooma-g/hooma-g-${preset}.svg`;
}

// Height of the full SVG canvas and the ball's own silhouette, measured from the original art.
// The keeper's gloves extend sideways; neither gloves nor extra canvas change the ball scale.
const ballHeights = {
  calm: [118, 100.2],
  easy: [122, 100.3],
  go: [124, 100.7],
  goal: [133, 100.5],
  how: [126, 100.8],
  miss: [126, 100.5],
  no: [118, 100.2],
  pass: [118, 100.9],
  respect: [118, 100.6],
  save: [118, 101],
  sorry: [118, 100.3],
} satisfies Record<HoomaGPreset, readonly [number, number]>;

export function hoomaGBallSizing(preset: HoomaGPreset): CSSProperties {
  const [canvas, ball] = ballHeights[preset];
  return { "--hooma-g-art-scale": canvas / ball } as CSSProperties;
}
