import { createContext, type RefCallback } from "react";

export const PageBannerBackSlot = createContext<RefCallback<HTMLDivElement> | null>(null);
