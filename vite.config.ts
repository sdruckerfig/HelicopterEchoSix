import { defineConfig } from "vite";
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Replacing a take invalidates only that recording in the HTTP cache.
const voices = Object.fromEntries(
  readdirSync("public/voices")
    .filter((n) => n.endsWith(".mp3"))
    .map((name) => [
      name,
      createHash("sha256")
        .update(readFileSync("public/voices/" + name))
        .digest("hex")
        .slice(0, 12),
    ]),
);
export default defineConfig({
  base: "./",
  define: {
    __RADIO_CLIPS__: JSON.stringify(voices),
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
