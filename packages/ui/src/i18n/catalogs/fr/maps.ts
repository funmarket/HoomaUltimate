import type { MapsCatalog } from "../types.js";

/** Shared map controls used by every product's location pickers. */
const maps = {
  addressOrPlace: "Adresse ou lieu",
  search: "Rechercher",
  showMap: "Afficher la carte",
  hideMap: "Masquer la carte",
  chooseOnMap: "Choisir le lieu sur la carte",
  selectMapCenter: "Sélectionner le centre de la carte",
  confirmLocation: "Confirmer le lieu",
  cancel: "Annuler",
} satisfies MapsCatalog;

export default maps;
