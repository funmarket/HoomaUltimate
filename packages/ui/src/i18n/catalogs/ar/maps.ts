import type { MapsCatalog } from "../types.js";

/** Shared map controls used by every product's location pickers. */
const maps = {
  addressOrPlace: "العنوان أو المكان",
  search: "بحث",
  showMap: "أظهر الخريطة",
  hideMap: "أخفِ الخريطة",
  chooseOnMap: "اختر الموقع على الخريطة",
  selectMapCenter: "اختر مركز الخريطة",
  confirmLocation: "أكّد الموقع",
  cancel: "إلغاء",
} satisfies MapsCatalog;

export default maps;
