export default function manifest() {
  return {
    id: "/",
    name: "Devanira",
    short_name: "Devanira",
    description: "Kantor AI pribadi: tugas, staf AI, dan rutinitas harian.",
    lang: "id",
    display: "standalone" as const,
    start_url: "/",
    scope: "/",
    theme_color: "#103D32",
    background_color: "#F8F5ED",
    icons: [
      ...[192, 512].map((size) => ({
        src: "/icon-" + size + ".png",
        sizes: size + "x" + size,
        type: "image/png",
      })),
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable" as const,
      },
    ],
    shortcuts: [
      { name: "Tugas baru", url: "/#home" },
      { name: "Kantor", url: "/#office" },
      { name: "Tugas", url: "/#tasks" },
    ].map((s) => ({
      ...s,
      icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    })),
  };
}
