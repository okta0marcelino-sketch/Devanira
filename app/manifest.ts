export default function manifest() {
  return {
    name: "Devanira",
    short_name: "Devanira",
    display: "standalone",
    start_url: "/",
    theme_color: "#103D32",
    background_color: "#F8F5ED",
    icons: [192, 512].map((size) => ({
      src: "/icon-" + size + ".png",
      sizes: size + "x" + size,
      type: "image/png",
    })),
  };
}
