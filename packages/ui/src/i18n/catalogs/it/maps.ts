import type { MapsCatalog } from "../types.js";

/** Shared map controls used by every product's location pickers. */
const maps = {
  addressOrPlace: "Indirizzo o luogo",
  search: "Cerca",
  showMap: "Mostra mappa",
  hideMap: "Nascondi mappa",
  chooseOnMap: "Scegli il punto sulla mappa",
  selectMapCenter: "Seleziona il centro della mappa",
  confirmLocation: "Conferma il luogo",
  cancel: "Annulla",
} satisfies MapsCatalog;

export default maps;
