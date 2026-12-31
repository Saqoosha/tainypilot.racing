import { defineConfig } from "astro/config";
// SITE is the public address. hreflang links need it. Without it they point to the preview.
export default defineConfig({
  site: process.env.SITE ?? "http://localhost:4330",
  i18n: { defaultLocale: "en", locales: ["en", "ja"], routing: { prefixDefaultLocale: false } },
  build: { format: "directory" },
  devToolbar: { enabled: false },
});
