import { defineConfig } from "vite";
import { readdirSync } from "node:fs";

// Only filenames are embedded. Voice recordings are fetched individually on cue.
export default defineConfig({
  base: "./",
  define: {
    __RADIO_CLIPS__: JSON.stringify(
      readdirSync("public/voices").filter((n) => n.endsWith(".mp3")),
    ),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three/")) return "three";
        },
      },
    },
  },
});
