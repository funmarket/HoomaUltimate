import type { MapsCatalog } from "../types.js";

/** Shared map controls used by every product's location pickers. */
const maps = {
  addressOrPlace: "Adresse oder Ort",
  search: "Suchen",
  showMap: "Karte anzeigen",
  hideMap: "Karte ausblenden",
  chooseOnMap: "Ort auf der Karte wählen",
  selectMapCenter: "Kartenmitte auswählen",
  confirmLocation: "Ort bestätigen",
  cancel: "Abbrechen",
} satisfies MapsCatalog;

export default maps;
