import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ART Workout Organiser",
    short_name: "ART Gym",
    description:
      "Minimal mobile-first old-school bodybuilding workout program organiser with 4-week cycles, drop sets, supersets, giant sets, rest-pause, and offline IndexedDB tracking.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#050707",
    theme_color: "#0a0e0d",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
