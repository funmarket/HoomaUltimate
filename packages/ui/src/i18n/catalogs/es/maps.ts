import type { MapsCatalog } from "../types.js";

/** Shared map controls used by every product's location pickers. */
const maps = {
  addressOrPlace: "Dirección o lugar",
  search: "Buscar",
  showMap: "Mostrar mapa",
  hideMap: "Ocultar mapa",
  chooseOnMap: "Elige la ubicación en el mapa",
  selectMapCenter: "Seleccionar el centro del mapa",
  confirmLocation: "Confirmar ubicación",
  cancel: "Cancelar",
} satisfies MapsCatalog;

export default maps;
