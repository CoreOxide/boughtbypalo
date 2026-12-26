import { defineConfig, passthroughImageService } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "static",
  site: "https://boughtbypalo.com",
  trailingSlash: "ignore",
  image: {
    service: passthroughImageService(),
  },
  build: {
    inlineStylesheets: "never",
  },
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
});
