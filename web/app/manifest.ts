import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Prospectra",
    short_name: "Prospectra",
    description: "Find the right companies, see the evidence, and contact them with permission.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f7f4",
    theme_color: "#193c33",
    icons: [
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
