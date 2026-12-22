import type { MetadataRoute } from "next";

// Colors mirror --primary / --background in globals.css. A manifest holds a
// single value, so the dark background is used for the splash screen and the
// light --background stays in the page's own theme-color handling. (#1154)
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "C-Address Bridge",
    short_name: "C-Bridge",
    description:
      "Fund any Soroban smart account (C-address) from a CEX, a fiat onramp, or an existing G-address.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0a0b0e",
    theme_color: "#6c5ce7",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
