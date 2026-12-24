import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { offlineTraining } from "./offline/offline-build";

export default defineConfig({
  plugins: [react(), offlineTraining({ enabled: process.env.HOOMA_OFFLINE !== "off" })],
  publicDir: "public",
  build: {
    sourcemap: true,
    manifest: true,
  },
});
