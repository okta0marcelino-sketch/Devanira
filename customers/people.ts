// One hundred SIMULATED customers. Each has a device, a need and one concrete
// expectation that a real browser session checks. They are not real people and
// Chromium emulates their devices: Safari, real folds and real hands differ.
import { AxeBuilder } from "@axe-core/playwright";
import type { BrowserContext, Page } from "playwright-core";

export const devices = {
  "iPhone SE": { width: 320, height: 568, scale: 2, touch: true, ua: "iphone" },
  "iPhone 15": { width: 393, height: 852, scale: 3, touch: true, ua: "iphone" },
  "iPhone Pro Max": {
    width: 430,
    height: 932,
    scale: 3,
    touch: true,
    ua: "iphone",
  },
  "iPad mini": { width: 744, height: 1133, scale: 2, touch: true, ua: "ipad" },
  "iPad Pro lanskap": {
    width: 1366,
    height: 1024,
    scale: 2,
    touch: true,
    ua: "ipad",
  },
  "iPad layar terbagi": {
    width: 507,
    height: 1024,
    scale: 2,
    touch: true,
    ua: "ipad",
  },
  "Android kecil": {
    width: 360,
    height: 640,
    scale: 2,
    touch: true,
    ua: "android",
  },
  "Android besar": {
    width: 412,
    height: 915,
    scale: 2,
    touch: true,
    ua: "android",
  },
  "HP lipat tertutup": {
    width: 344,
    height: 882,
    scale: 2,
    touch: true,
    ua: "android",
  },
  "HP lipat terbuka": {
    width: 690,
    height: 829,
    scale: 2,
    touch: true,
    ua: "android",
  },
  "HP lipat setengah": {
    width: 690,
    height: 414,
    scale: 2,
    touch: true,
    ua: "android",
  },
  "Tablet Android": {
    width: 800,
    height: 1280,
    scale: 2,
    touch: true,
    ua: "tablet",
  },
  "Tablet Android lanskap": {
    width: 1280,
    height: 800,
    scale: 2,
    touch: true,
    ua: "tablet",
  },
  Laptop: { width: 1366, height: 768, scale: 1, touch: false, ua: "" },
  "Laptop zoom 200%": {
    width: 683,
    height: 384,
    scale: 2,
    touch: false,
    ua: "",
  },
  Komputer: { width: 1920, height: 1080, scale: 1, touch: false, ua: "" },
} as const;
export type Device = keyof typeof devices;

export type Visit = {
  page: Page;
  context: BrowserContext;
  base: string;
  // Finished results every visit can open.
  seed: {
    list: string;
    csv: string;
    web: string;
    staff: string;
    blocked: string;
  };
  go: (hash: string) => Promise<void>;
  must: (ok: unknown, problem: string) => asserts ok;
  problems: string[];
  requests: string[];
};
export type Customer = {
  id: number;
  name: string;
  device: Device;
  wish: string;
  check: (v: Visit) => Promise<unknown>;
};

const every = [
  "home",
  "office",
  "tasks",
  "projects",
  "agents",
  "studio",
  "automations",
  "files",
  "usage",
  "settings",
  "help",
];
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function noOverflow(v: Visit, pages = every) {
  for (const p of pages) {
    await v.go(p);
    const by = await overflow(v.page);
    v.must(by <= 1, `Halaman ${p} harus digeser ke samping ${by}px`);
  }
}
async function size(v: Visit, selector: string, min = 44) {
  const box = await v.page.locator(selector).first().boundingBox();
  v.must(box, `${selector} tidak terlihat`);
  v.must(
    box.height >= min - 0.5 && box.width >= min - 0.5,
    `${selector} hanya ${Math.round(box.width)}×${Math.round(box.height)}px`,
  );
}
const seen = async (v: Visit, selector: string, problem: string) => {
  try {
    await v.page.locator(selector).first().waitFor({ timeout: 4000 });
  } catch {
    v.must(false, problem);
  }
};
const manifest = async (v: Visit) =>
  (await v.page.request.get(v.base + "/manifest.webmanifest")).json();
const columns = (v: Visit, selector: string) =>
  v.page
    .locator(selector)
    .evaluateAll(
      (els) =>
        new Set(els.map((e) => Math.round(e.getBoundingClientRect().x))).size,
    );
async function twoPanes(v: Visit) {
  await v.go("tasks/" + v.seed.list);
  await seen(
    v,
    ".panes .detail .markdown",
    "Hasil tidak tampil di samping daftar",
  );
  const list = await v.page.locator(".panes .list").boundingBox();
  const detail = await v.page.locator(".panes .detail").boundingBox();
  v.must(
    list && detail && detail.x >= list.x + list.width - 1,
    "Daftar dan hasil tidak berdampingan",
  );
}

type Row = [string, Device, string, Customer["check"]];
const rows: Row[] = [
  // iPhone
  [
    "Ayu",
    "iPhone SE",
    "Semua halaman pas di iPhone kecil, tanpa digeser ke samping",
    (v) => noOverflow(v),
  ],
  [
    "Bagas",
    "iPhone 15",
    "Layar terpakai penuh sampai area poni",
    async (v) => {
      await v.go("home");
      const c = await v.page
        .locator("meta[name=viewport]")
        .getAttribute("content");
      v.must(c?.includes("viewport-fit=cover"), "Area poni tidak dipakai");
    },
  ],
  [
    "Citra",
    "iPhone 15",
    "Layar tidak membesar sendiri saat saya mengetik",
    async (v) => {
      for (const p of ["home", "office", "settings", "agents"]) {
        await v.go(p);
        const small = await v.page
          .locator(
            "input:not([type=checkbox]):not([type=file]):not([hidden]), textarea, select",
          )
          .evaluateAll((els) =>
            els
              .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16)
              .map((e) => e.getAttribute("name") || e.tagName),
          );
        v.must(
          !small.length,
          `Huruf isian di ${p} di bawah 16px: ${small.join(", ")}`,
        );
      }
    },
  ],
  [
    "Dimas",
    "iPhone Pro Max",
    "Ikon aplikasi bagus di layar utama iPhone",
    async (v) => {
      await v.go("home");
      const href = await v.page
        .locator("link[rel=apple-touch-icon]")
        .first()
        .getAttribute("href");
      const r = await v.page.request.get(new URL(href!, v.base).href);
      v.must(r.ok(), "Ikon layar utama tidak ada");
    },
  ],
  [
    "Eka",
    "iPhone 15",
    "Dibuka dari layar utama terasa seperti aplikasi, tanpa bilah Safari",
    async (v) => {
      await v.go("home");
      v.must(
        await v.page
          .locator(
            "meta[name='mobile-web-app-capable'],meta[name='apple-mobile-web-app-capable']",
          )
          .count(),
        "Mode aplikasi iPhone belum diatur",
      );
    },
  ],
  [
    "Fajar",
    "iPhone SE",
    "Ada petunjuk cara memasang di iPhone",
    async (v) => {
      await v.go("settings");
      await seen(
        v,
        "text=Tambah ke Layar Utama",
        "Tidak ada petunjuk pemasangan di iPhone",
      );
    },
  ],
  [
    "Gita",
    "iPhone Pro Max",
    "Menu bawah tidak tertutup garis gestur iPhone",
    async (v) => {
      await v.go("home");
      const ok = await v.page.evaluate(() =>
        [...document.styleSheets].some((s) => {
          try {
            return [...s.cssRules].some((r) =>
              /\.bottom[\s\S]*safe-area-inset-bottom/.test(r.cssText),
            );
          } catch {
            return false;
          }
        }),
      );
      v.must(ok, "Menu bawah tidak memberi ruang untuk gestur");
    },
  ],
  [
    "Hendra",
    "iPhone SE",
    "Tombol kirim mudah ditekan jempol",
    async (v) => {
      await v.go("home");
      await size(v, ".composer .send");
    },
  ],
  [
    "Intan",
    "iPhone 15",
    "Hasil bisa langsung dikirim ke WhatsApp",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await seen(
        v,
        "a[href^='https://wa.me/?text=']",
        "Tidak ada tombol kirim ke WhatsApp",
      );
      const href = await v.page
        .locator("a[href^='https://wa.me/?text=']")
        .first()
        .getAttribute("href");
      v.must(
        decodeURIComponent(href!).includes("Halo kak"),
        "Isi pesan WhatsApp tidak sesuai hasil",
      );
    },
  ],
  [
    "Joko",
    "iPhone Pro Max",
    "Teks hasil bisa dibagikan lewat menu Bagikan iPhone",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await seen(
        v,
        ".textactions button:has-text('Bagikan')",
        "Teks hasil tidak bisa dibagikan langsung",
      );
    },
  ],
  [
    "Kartika",
    "iPhone 15",
    "Checklist bisa dicentang dan tetap tercentang besok",
    async (v) => {
      await v.go("tasks/" + v.seed.list);
      const box = v.page.locator(".markdown li.check input").first();
      await box.waitFor();
      v.must(
        await box.isEnabled(),
        "Checklist hanya gambar, tidak bisa dicentang",
      );
      await box.check();
      await v.page.reload();
      await v.page.locator(".markdown li.check input").first().waitFor();
      v.must(
        await v.page.locator(".markdown li.check input").first().isChecked(),
        "Centang hilang setelah dibuka ulang",
      );
    },
  ],
  [
    "Lukman",
    "iPhone SE",
    "Mode gelap mengikuti iPhone saya",
    async (v) => {
      await v.page.emulateMedia({ colorScheme: "dark" });
      await v.go("home");
      v.must(
        (await v.page.evaluate(
          () => document.documentElement.dataset.theme,
        )) === "dark",
        "Tetap terang",
      );
    },
  ],
  [
    "Maya",
    "iPhone 15",
    "Huruf bisa diperbesar karena mata saya sudah tua",
    async (v) => {
      await v.go("settings");
      await seen(v, "select[name=textsize]", "Ukuran huruf tidak bisa diatur");
      const before = await v.page.evaluate(() =>
        parseFloat(getComputedStyle(document.body).fontSize),
      );
      await v.page.locator("select[name=textsize]").selectOption({ index: 2 });
      await v.page.waitForTimeout(200);
      const after = await v.page.evaluate(() =>
        parseFloat(getComputedStyle(document.body).fontSize),
      );
      v.must(after > before, "Huruf tidak membesar");
      v.must(
        (await overflow(v.page)) <= 1,
        "Tampilan melebar saat huruf diperbesar",
      );
    },
  ],
  [
    "Nanda",
    "iPhone Pro Max",
    "Bisa bicara ke staf, tidak perlu mengetik",
    async (v) => {
      await v.go("office");
      await seen(
        v,
        ".staff button[aria-label='Dikte']",
        "Staf tidak punya tombol dikte",
      );
    },
  ],
  // iPad
  [
    "Oki",
    "iPad mini",
    "Menu mudah dijangkau di iPad tegak",
    async (v) => {
      await v.go("home");
      await v.page.locator("header button[aria-label='Menu']:visible").click();
      await seen(v, "dialog[open] nav button", "Menu tidak terbuka");
    },
  ],
  [
    "Putri",
    "iPad Pro lanskap",
    "Daftar tugas dan hasilnya tampil berdampingan",
    twoPanes,
  ],
  [
    "Qori",
    "iPad mini",
    "Kantor memakai dua kolom, bukan satu kolom panjang",
    async (v) => {
      await v.go("office");
      v.must((await columns(v, ".staff")) >= 2, "Kartu staf hanya satu kolom");
    },
  ],
  [
    "Rizky",
    "iPad Pro lanskap",
    "Ctrl/Cmd+Enter mengirim permintaan ke staf",
    async (v) => {
      await v.go("office");
      const area = v.page.locator(".staff textarea").first();
      await area.fill("Uji pintasan " + v.context.browser()?.version());
      await area.press("Control+Enter");
      await seen(v, ".rolebadge", "Pintasan tidak mengirim apa pun");
    },
  ],
  [
    "Sari",
    "iPad Pro lanskap",
    "Tekan / untuk langsung menulis",
    async (v) => {
      await v.go("home");
      await v.page.locator("h1").first().click();
      await v.page.keyboard.press("/");
      v.must(
        await v.page
          .locator(".composer textarea")
          .evaluate((e) => e === document.activeElement),
        "Kursor tidak pindah ke kotak tulis",
      );
    },
  ],
  [
    "Teguh",
    "iPad mini",
    "Hasil cetak bersih tanpa menu dan tombol",
    async (v) => {
      await v.go("tasks/" + v.seed.list);
      await v.page.locator(".markdown").first().waitFor();
      await v.page.emulateMedia({ media: "print" });
      v.must(
        await v.page.locator(".markdown").first().isVisible(),
        "Isi hasil hilang saat dicetak",
      );
      for (const s of ["header", ".actions", "aside", ".bottom"])
        v.must(
          !(await v.page.locator(s).first().isVisible()),
          `${s} ikut tercetak`,
        );
    },
  ],
  [
    "Umi",
    "iPad mini",
    "Tulisan tidak hilang saat iPad diputar",
    async (v) => {
      await v.go("home");
      await v.page.locator(".composer textarea").fill("Rapat jam 9");
      await v.page.setViewportSize({ width: 1133, height: 744 });
      v.must(
        (await v.page.locator(".composer textarea").inputValue()) ===
          "Rapat jam 9",
        "Tulisan hilang",
      );
    },
  ],
  [
    "Vino",
    "iPad layar terbagi",
    "Tetap rapi saat berbagi layar dengan aplikasi lain",
    (v) => noOverflow(v),
  ],
  [
    "Wulan",
    "iPad mini",
    "Pratinjau website cukup besar untuk dinilai",
    async (v) => {
      await v.go("tasks/" + v.seed.web);
      await v.page.locator("iframe.sitepreview").waitFor();
      const b = await v.page.locator("iframe.sitepreview").boundingBox();
      v.must(b && b.height >= 400, "Pratinjau terlalu kecil");
    },
  ],
  [
    "Yoga",
    "iPad mini",
    "Tombol salin terlihat tanpa mouse",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await seen(v, "button.copy", "Tombol salin tidak terlihat");
    },
  ],
  [
    "Zahra",
    "iPad Pro lanskap",
    "Boleh dipakai tegak atau mendatar",
    async (v) => {
      const m = await manifest(v);
      v.must(!m.orientation || m.orientation === "any", "Orientasi dikunci");
    },
  ],
  [
    "Adi",
    "iPad mini",
    "Tekan lama ikon untuk pintasan Kantor dan tugas baru",
    async (v) => {
      const m = await manifest(v);
      v.must((m.shortcuts ?? []).length >= 2, "Ikon belum punya pintasan");
    },
  ],
  // Android
  [
    "Bella",
    "Android kecil",
    "Semua halaman pas di HP murah saya",
    (v) => noOverflow(v),
  ],
  [
    "Candra",
    "Android besar",
    "Ikon tidak terpotong di Android",
    async (v) => {
      const m = await manifest(v);
      v.must(
        m.icons.some((i: { purpose?: string }) =>
          i.purpose?.includes("maskable"),
        ),
        "Ikon bisa terpotong bentuk ikon Android",
      );
    },
  ],
  [
    "Dewi",
    "Android besar",
    "Bilah atas HP mengikuti warna aplikasi",
    async (v) => {
      await v.go("home");
      v.must(
        (await v.page.locator("meta[name=theme-color]").count()) >= 2,
        "Warna bilah atas tidak mengikuti mode terang dan gelap",
      );
    },
  ],
  [
    "Edo",
    "Android kecil",
    "Tombol kembali HP membawa saya ke daftar tugas",
    async (v) => {
      await v.go("tasks");
      await v.page.locator(".content button.row").first().click();
      await v.page.locator(".markdown, .status").first().waitFor();
      await v.page.goBack();
      await v.page.waitForTimeout(400);
      v.must(
        new URL(v.page.url()).hash === "#tasks",
        "Tombol kembali membawa ke tempat lain",
      );
    },
  ],
  [
    "Fitri",
    "Android besar",
    "Ada tombol Pasang aplikasi",
    async (v) => {
      await v.go("settings");
      await v.page.evaluate(() => {
        const e = new Event("beforeinstallprompt", { cancelable: true });
        Object.assign(e, {
          prompt: async () => {},
          userChoice: Promise.resolve({ outcome: "dismissed" }),
        });
        window.dispatchEvent(e);
      });
      await seen(
        v,
        "button:has-text('Pasang aplikasi')",
        "Tidak ada tombol pasang aplikasi",
      );
    },
  ],
  [
    "Galih",
    "Android kecil",
    "Diberi tahu saat internet saya putus",
    async (v) => {
      await v.go("tasks");
      await v.context.setOffline(true);
      await seen(v, ".offline", "Tidak ada tanda sedang offline");
      await v.context.setOffline(false);
    },
  ],
  [
    "Hana",
    "Android kecil",
    "Tulisan saya tidak hilang kalau aplikasi tertutup",
    async (v) => {
      await v.go("home");
      await v.page.locator(".composer textarea").fill("Belanja bahan kue");
      await v.page.reload();
      await v.page.waitForTimeout(500);
      v.must(
        (await v.page.locator(".composer textarea").inputValue()) ===
          "Belanja bahan kue",
        "Tulisan hilang",
      );
    },
  ],
  [
    "Ilham",
    "Android kecil",
    "Internet lambat tetap menunjukkan sedang memuat",
    async (v) => {
      await v.page.route("**/api/v1/workspace", async (r) => {
        await new Promise((f) => setTimeout(f, 2500));
        await r.continue();
      });
      await v.page.goto(v.base + "/#tasks");
      await seen(v, "text=Memuat", "Layar kosong saat memuat");
    },
  ],
  [
    "Jihan",
    "Android besar",
    "Saring tugas yang perlu ditinjau",
    async (v) => {
      await v.go("tasks");
      await seen(
        v,
        ".filters button:has-text('Perlu ditinjau')",
        "Tugas tidak bisa disaring menurut status",
      );
      await v.page
        .locator(".filters button:has-text('Perlu ditinjau')")
        .click();
      v.must(
        (await v.page.locator(".tasklist .status:not(.blocked)").count()) === 0,
        "Saringan menampilkan tugas lain",
      );
    },
  ],
  [
    "Krisna",
    "Android besar",
    "Saring tugas per staf",
    async (v) => {
      await v.go("tasks");
      await seen(
        v,
        ".filters button:has-text('Customer Service')",
        "Tugas tidak bisa disaring menurut staf",
      );
    },
  ],
  [
    "Lia",
    "Android kecil",
    "Salin jawaban dengan sekali ketuk",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await v.page.locator("button.copy").first().click();
      v.must(
        (await v.page.evaluate(() => navigator.clipboard.readText())).includes(
          "Halo kak",
        ),
        "Isi salinan salah",
      );
    },
  ],
  [
    "Miko",
    "Android besar",
    "Tabel bisa ditempel ke Excel atau Google Sheets",
    async (v) => {
      await v.go("tasks/" + v.seed.csv);
      await seen(
        v,
        "button:has-text('Salin tabel')",
        "Tabel tidak bisa disalin",
      );
      await v.page.locator("button:has-text('Salin tabel')").first().click();
      v.must(
        (await v.page.evaluate(() => navigator.clipboard.readText())).includes(
          "Barang\tHarga",
        ),
        "Kolom tabel tidak terpisah saat ditempel",
      );
    },
  ],
  [
    "Nisa",
    "Android kecil",
    "Contoh permintaan tinggal ketuk untuk tiap staf",
    async (v) => {
      await v.go("office");
      await seen(v, ".staff .chips button", "Tidak ada contoh siap pakai");
      await v.page.locator(".staff .chips button").first().click();
      v.must(
        (await v.page.locator(".staff textarea").first().inputValue()).length >
          10,
        "Contoh tidak mengisi kotak",
      );
    },
  ],
  [
    "Oscar",
    "Android besar",
    "Tahu berapa karakter lagi yang boleh saya tulis",
    async (v) => {
      await v.go("home");
      await v.page.locator(".composer textarea").fill("a".repeat(7500));
      await seen(v, ".counter", "Tidak ada penghitung karakter");
    },
  ],
  [
    "Prita",
    "Android kecil",
    "Kartu rekap mingguan jadi dalam satu ketukan",
    async (v) => {
      await v.go("home");
      await v.page.locator(".today .recap").click();
      await v.page.locator("img.preview").first().waitFor({ timeout: 20000 });
    },
  ],
  [
    "Raka",
    "Android besar",
    "Jelas apakah notifikasi menyala atau tidak",
    async (v) => {
      await v.go("settings");
      await seen(v, "h2:has-text('Notifikasi')", "Bagian notifikasi tidak ada");
    },
  ],
  [
    "Santi",
    "Android kecil",
    "Menu bawah mudah ditekan",
    async (v) => {
      await v.go("home");
      await size(v, ".bottom button");
    },
  ],
  [
    "Tono",
    "Android besar",
    "Aplikasi langsung berbahasa Indonesia",
    async (v) => {
      await v.page.goto(v.base);
      await v.page.evaluate(() => localStorage.removeItem("language"));
      await v.page.reload();
      await seen(
        v,
        "text=Apa yang bisa saya bantu?",
        "Pertama kali dibuka berbahasa Inggris",
      );
    },
  ],
  // Foldables
  [
    "Uli",
    "HP lipat tertutup",
    "Rapi di layar depan yang sempit",
    (v) => noOverflow(v),
  ],
  [
    "Vera",
    "HP lipat terbuka",
    "Layar dalam menampilkan daftar dan hasil sekaligus",
    twoPanes,
  ],
  [
    "Wahyu",
    "HP lipat tertutup",
    "Tugas tetap terbuka saat HP saya buka lipatannya",
    async (v) => {
      await v.go("tasks/" + v.seed.list);
      await v.page.locator(".markdown").first().waitFor();
      await v.page.setViewportSize({ width: 690, height: 829 });
      await v.page.waitForTimeout(300);
      v.must(
        await v.page.locator(".markdown").first().isVisible(),
        "Tugas tertutup setelah lipatan dibuka",
      );
    },
  ],
  [
    "Xena",
    "HP lipat tertutup",
    "Tulisan ke staf tidak hilang saat dilipat",
    async (v) => {
      await v.go("office");
      await v.page.locator(".staff textarea").first().fill("Laptop lambat");
      await v.page.setViewportSize({ width: 690, height: 829 });
      v.must(
        (await v.page.locator(".staff textarea").first().inputValue()) ===
          "Laptop lambat",
        "Tulisan hilang",
      );
    },
  ],
  [
    "Yanto",
    "HP lipat setengah",
    "Kotak tulis langsung terlihat saat HP setengah dilipat",
    async (v) => {
      await v.go("home");
      const b = await v.page.locator(".composer textarea").boundingBox();
      v.must(
        b && b.y + 60 < 414,
        `Kotak tulis baru terlihat di ${Math.round(b?.y ?? 0)}px, di bawah layar`,
      );
    },
  ],
  [
    "Zaki",
    "HP lipat terbuka",
    "Menu tetap ada di layar dalam",
    async (v) => {
      await v.go("tasks");
      v.must(
        await v.page
          .locator("header button[aria-label='Menu']:visible")
          .count(),
        "Tidak ada menu",
      );
    },
  ],
  [
    "Anisa",
    "HP lipat tertutup",
    "Laci menu pas di layar depan",
    async (v) => {
      await v.go("home");
      await v.page.locator("header button[aria-label='Menu']:visible").click();
      const b = await v.page.locator("dialog[open]").boundingBox();
      v.must(b && b.width <= 344, "Laci menu lebih lebar dari layar");
    },
  ],
  [
    "Bima",
    "HP lipat tertutup",
    "Pengaturan panjang punya daftar isi",
    async (v) => {
      await v.go("settings");
      await seen(
        v,
        ".toc button",
        "Harus menggulir jauh untuk mencari pengaturan",
      );
      await v.page.locator(".toc button").last().click();
      await v.page.waitForTimeout(700);
      v.must(
        (await v.page.evaluate(() => scrollY)) > 300,
        "Daftar isi tidak melompat",
      );
    },
  ],
  [
    "Cinta",
    "HP lipat tertutup",
    "Tabel digeser sendiri, bukan seluruh halaman",
    async (v) => {
      await v.go("tasks/" + v.seed.csv);
      await v.page.locator(".tablewrap").waitFor();
      v.must((await overflow(v.page)) <= 1, "Seluruh halaman ikut tergeser");
    },
  ],
  [
    "Danu",
    "HP lipat tertutup",
    "Tombol paling bawah tidak tertutup menu",
    async (v) => {
      await v.go("office");
      await v.page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await v.page.waitForTimeout(200);
      const last = await v.page
        .locator(".staff button.primary")
        .last()
        .boundingBox();
      const bar = await v.page.locator(".bottom").boundingBox();
      v.must(
        last && bar && last.y + last.height <= bar.y + 1,
        "Tombol terakhir tertutup menu bawah",
      );
    },
  ],
  // Android tablets
  [
    "Elsa",
    "Tablet Android",
    "Kantor memanfaatkan lebar tablet",
    async (v) => {
      await v.go("office");
      v.must((await columns(v, ".staff")) >= 2, "Kartu staf hanya satu kolom");
    },
  ],
  [
    "Farhan",
    "Tablet Android lanskap",
    "Menu samping selalu terlihat saat mendatar",
    async (v) => {
      await v.go("home");
      v.must(
        await v.page.locator("aside nav").isVisible(),
        "Menu samping tersembunyi",
      );
    },
  ],
  [
    "Gina",
    "Tablet Android",
    "Baris teks tidak terlalu panjang untuk dibaca",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await v.page.locator(".markdown").first().waitFor();
      const b = await v.page.locator(".markdown").first().boundingBox();
      v.must(b && b.width <= 760, "Baris teks terlalu panjang");
    },
  ],
  [
    "Haris",
    "Tablet Android",
    "Hasil terakhir ada di beranda",
    async (v) => {
      await v.go("home");
      await seen(
        v,
        ".recent button",
        "Harus membuka Tugas untuk melihat hasil terakhir",
      );
    },
  ],
  [
    "Indah",
    "Tablet Android lanskap",
    "Tandai tugas penting sebagai favorit",
    async (v) => {
      await v.go("tasks/" + v.seed.web);
      await seen(v, ".detail button:has-text('Favorit')", "Tidak ada favorit");
      const star = v.page.locator(".detail button:has-text('Favorit')").first();
      if ((await star.getAttribute("aria-pressed")) !== "true")
        await star.click();
      await v.page.waitForTimeout(600);
      await v.page.reload();
      await seen(
        v,
        ".detail button[aria-pressed='true']:has-text('Favorit')",
        "Favorit hilang setelah dimuat ulang",
      );
    },
  ],
  [
    "Jaka",
    "Tablet Android",
    "Favorit bisa ditampilkan sendiri",
    async (v) => {
      await v.go("tasks");
      await seen(
        v,
        ".filters button:has-text('Favorit')",
        "Favorit tidak bisa disaring",
      );
    },
  ],
  [
    "Kiki",
    "Tablet Android",
    "Ulangi permintaan yang sama tanpa mengetik lagi",
    async (v) => {
      await v.go("tasks/" + v.seed.list);
      await seen(v, "button:has-text('Ulangi')", "Tidak ada tombol ulangi");
    },
  ],
  [
    "Laras",
    "Tablet Android",
    "Tetap rapi di semua halaman tablet",
    (v) => noOverflow(v),
  ],
  // Laptops
  [
    "Made",
    "Laptop",
    "Nama tab browser menunjukkan halamannya",
    async (v) => {
      await v.go("office");
      v.must(
        (await v.page.title()).includes("Kantor"),
        `Judul tab tetap "${await v.page.title()}"`,
      );
    },
  ],
  [
    "Nyoman",
    "Laptop",
    "Bisa melompati menu dengan keyboard",
    async (v) => {
      await v.go("tasks");
      await v.page.locator("body").press("Tab");
      v.must(
        await v.page.evaluate(() =>
          document.activeElement?.classList.contains("skip"),
        ),
        "Tidak ada tautan lompat ke isi",
      );
    },
  ],
  [
    "Omar",
    "Laptop",
    "Terlihat jelas tombol mana yang sedang dipilih",
    async (v) => {
      await v.go("home");
      for (let i = 0; i < 4; i++) await v.page.keyboard.press("Tab");
      const ok = await v.page.evaluate(() => {
        const s = getComputedStyle(document.activeElement!);
        return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2;
      });
      v.must(ok, "Fokus keyboard tidak terlihat");
    },
  ],
  [
    "Priska",
    "Laptop",
    "Enter mengirim tugas, Shift+Enter membuat baris baru",
    async (v) => {
      await v.go("home");
      const area = v.page.locator(".composer textarea");
      await area.fill("Checklist: satu, dua");
      await area.press("Shift+Enter");
      v.must(
        (await area.inputValue()).includes("\n"),
        "Shift+Enter tidak membuat baris baru",
      );
      await area.press("Enter");
      await v.page.waitForURL(/#tasks\//, { timeout: 8000 });
    },
  ],
  [
    "Rangga",
    "Laptop zoom 200%",
    "Esc menutup menu",
    async (v) => {
      await v.go("home");
      await v.page.locator("header button[aria-label='Menu']:visible").click();
      await v.page.locator("dialog[open]").waitFor();
      await v.page.keyboard.press("Escape");
      await v.page.waitForTimeout(200);
      v.must(
        !(await v.page.locator("dialog[open]").count()),
        "Menu tidak tertutup",
      );
    },
  ],
  [
    "Sinta",
    "Laptop",
    "Ctrl+K langsung ke pencarian",
    async (v) => {
      await v.go("home");
      await v.page.keyboard.press("Control+k");
      await v.page.waitForTimeout(500);
      v.must(
        await v.page.evaluate(
          () => (document.activeElement as HTMLInputElement)?.type === "search",
        ),
        "Ctrl+K tidak membuka pencarian",
      );
    },
  ],
  [
    "Tama",
    "Laptop",
    "Menu samping yang saya sembunyikan tetap tersembunyi",
    async (v) => {
      await v.go("home");
      await v.page.locator("header button[aria-label='Menu']:visible").click();
      await v.page.reload();
      await v.page.waitForTimeout(500);
      v.must(
        !(await v.page.locator("aside").isVisible()),
        "Pilihan menu samping lupa setelah dimuat ulang",
      );
    },
  ],
  [
    "Utari",
    "Laptop",
    "Hasil bisa diunduh sebagai file",
    async (v) => {
      await v.go("tasks/" + v.seed.list);
      const d = v.page.waitForEvent("download");
      await v.page.locator("a[download]").first().click();
      v.must(
        (await d).suggestedFilename() === "checklist.md",
        "Nama file salah",
      );
    },
  ],
  [
    "Vicky",
    "Laptop",
    "Tautan tugas bisa dibuka langsung di tab baru",
    async (v) => {
      await v.page.goto(v.base + "/#tasks/" + v.seed.list);
      await v.page.locator(".markdown").first().waitFor();
    },
  ],
  [
    "Widya",
    "Laptop",
    "Tautan yang sudah tidak ada dijelaskan",
    async (v) => {
      await v.go("tasks/" + crypto.randomUUID());
      await seen(
        v,
        "text=Tugas tidak ditemukan",
        "Hanya muncul pesan gagal yang umum",
      );
    },
  ],
  [
    "Yusuf",
    "Laptop",
    "Seret file langsung ke kotak tulis",
    async (v) => {
      await v.go("home");
      const data = await v.page.evaluateHandle(() => {
        const d = new DataTransfer();
        d.items.add(
          new File(["satu\ndua"], "daftar.txt", { type: "text/plain" }),
        );
        return d;
      });
      await v.page.dispatchEvent(".composer", "dragover", {
        dataTransfer: data,
      });
      await v.page.dispatchEvent(".composer", "drop", { dataTransfer: data });
      await seen(
        v,
        ".composer .chip:has-text('daftar.txt')",
        "File tidak bisa diseret",
      );
    },
  ],
  [
    "Zulfa",
    "Laptop",
    "Dijelaskan kalau jenis file tidak didukung",
    async (v) => {
      await v.go("home");
      await v.page.locator(".composer input[type=file]").setInputFiles({
        name: "foto.png",
        mimeType: "image/png",
        buffer: Buffer.from([1, 2]),
      });
      await seen(v, ".notice", "Tidak ada penjelasan");
    },
  ],
  [
    "Aldi",
    "Laptop",
    "Tahu staf mana yang paling banyak memakai biaya",
    async (v) => {
      await v.go("usage");
      await seen(v, ".bystaff", "Biaya per staf tidak terlihat");
    },
  ],
  [
    "Bunga",
    "Laptop",
    "Batas biaya terlihat sebelum meminta staf",
    async (v) => {
      await v.go("office");
      await seen(v, "text=/US\\$5/", "Batas biaya tidak disebut di Kantor");
    },
  ],
  [
    "Chandra",
    "Laptop",
    "Biaya tiap tugas terlihat",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await seen(v, "text=/Biaya · /", "Biaya tugas tidak terlihat");
    },
  ],
  [
    "Diah",
    "Laptop",
    "Tugas yang tertahan bisa dicoba lagi",
    async (v) => {
      await v.go("tasks/" + v.seed.blocked);
      await seen(v, "button:has-text('Coba lagi')", "Tidak bisa dicoba lagi");
    },
  ],
  [
    "Erik",
    "Laptop",
    "Ditanya dulu sebelum sesuatu dihapus",
    async (v) => {
      await v.go("projects");
      await v.page.locator("input[name=name]").fill("Proyek uji");
      await v.page.locator("form button.primary").click();
      const del = v.page.locator(".record button[aria-label='Hapus']").first();
      await del.waitFor();
      let asked = false;
      v.page.once("dialog", (d) => {
        asked = true;
        d.dismiss();
      });
      await del.click();
      v.must(asked, "Langsung terhapus tanpa bertanya");
    },
  ],
  [
    "Febi",
    "Laptop",
    "Semua data saya bisa diunduh",
    async (v) => {
      await v.go("settings");
      await seen(v, "a.export", "Tidak ada unduh semua data");
    },
  ],
  // Desktops
  [
    "Gusti",
    "Komputer",
    "Isi tidak melar di monitor besar",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await v.page.locator(".markdown").first().waitFor();
      const b = await v.page.locator(".markdown").first().boundingBox();
      v.must(b && b.width <= 900, "Teks melar selebar monitor");
    },
  ],
  [
    "Hesti",
    "Laptop zoom 200%",
    "Tetap bisa dipakai saat diperbesar 200%",
    (v) => noOverflow(v),
  ],
  [
    "Irfan",
    "Komputer",
    "Semua staf terlihat tanpa menggulir",
    async (v) => {
      await v.go("office");
      v.must((await columns(v, ".staff")) >= 2, "Kartu staf hanya satu kolom");
    },
  ],
  [
    "Juwita",
    "Komputer",
    "Status server terlihat di Pengaturan",
    async (v) => {
      await v.go("settings");
      await seen(v, "h2:has-text('Status sistem')", "Status server tidak ada");
    },
  ],
  [
    "Kevin",
    "Komputer",
    "Ada jawaban untuk pertanyaan umum",
    async (v) => {
      await v.go("help");
      v.must(
        (await v.page.locator(".content details").count()) >= 5,
        "Bantuan belum punya tanya jawab",
      );
    },
  ],
  [
    "Lestari",
    "Komputer",
    "Dipandu langkah pertama saat baru mulai",
    async (v) => {
      await v.go("home");
      await seen(v, ".start li", "Tidak ada panduan langkah pertama");
    },
  ],
  [
    "Mahesa",
    "Komputer",
    "Tahu versi yang sedang dipakai",
    async (v) => {
      await v.go("settings");
      await seen(
        v,
        "text=/Versi \\d+\\.\\d+\\.\\d+/",
        "Nomor versi tidak terlihat",
      );
    },
  ],
  [
    "Nadia",
    "Komputer",
    "Kesehatan server bisa dipantau alat lain",
    async (v) => {
      const h = await (
        await v.page.request.get(v.base + "/api/v1/health")
      ).json();
      v.must(h.ok && h.worker, "Pemeriksaan kesehatan gagal");
    },
  ],
  [
    "Oktavia",
    "Komputer",
    "Simpan hasil sebagai PDF",
    async (v) => {
      await v.go("tasks/" + v.seed.staff);
      await seen(
        v,
        "button:has-text('Cetak')",
        "Tidak ada tombol cetak atau PDF",
      );
    },
  ],
  [
    "Pandu",
    "Komputer",
    "Setiap halaman punya satu judul utama",
    async (v) => {
      for (const p of every) {
        await v.go(p);
        const n = await v.page.locator("h1:visible").count();
        v.must(n === 1, `Halaman ${p} punya ${n} judul utama`);
      }
    },
  ],
  // Accessibility, trust
  [
    "Ratih",
    "Android besar",
    "Tidak ada animasi karena saya mudah pusing",
    async (v) => {
      await v.page.emulateMedia({ reducedMotion: "reduce" });
      await v.go("home");
      const n = await v.page
        .locator("body *")
        .evaluateAll(
          (els) =>
            els.filter(
              (e) =>
                parseFloat(getComputedStyle(e).animationDuration) > 0.02 ||
                parseFloat(getComputedStyle(e).transitionDuration) > 0.02,
            ).length,
        );
      v.must(!n, `${n} bagian masih beranimasi`);
    },
  ],
  [
    "Surya",
    "iPhone 15",
    "Pembaca layar mengumumkan perubahan status tugas",
    async (v) => {
      await v.go("tasks/" + v.seed.list);
      v.must(
        await v.page.locator("[aria-live]").count(),
        "Perubahan status tidak diumumkan",
      );
    },
  ],
  [
    "Tiara",
    "Android besar",
    "Tampilan kanan ke kiri tetap rapi",
    async (v) => {
      await v.page.addInitScript(() => {
        if (window.top === window) localStorage.setItem("dir", "rtl");
      });
      await noOverflow(v, ["home", "office", "tasks", "settings"]);
    },
  ],
  [
    "Untung",
    "Laptop",
    "Semua isian punya nama untuk pembaca layar",
    async (v) => {
      for (const p of [
        "home",
        "office",
        "settings",
        "agents",
        "automations",
        "studio",
      ]) {
        await v.go(p);
        const bad = await v.page
          .locator("input:not([hidden]), textarea, select")
          .evaluateAll(
            (els) =>
              els.filter(
                (e) =>
                  !(e as HTMLInputElement).labels?.length &&
                  !e.getAttribute("aria-label"),
              ).length,
          );
        v.must(!bad, `${bad} isian di ${p} tanpa nama`);
      }
    },
  ],
  [
    "Vania",
    "Tablet Android",
    "Semua gambar punya keterangan",
    async (v) => {
      await v.go("home");
      v.must(
        !(await v.page.locator("img:not([alt])").count()),
        "Ada gambar tanpa keterangan",
      );
    },
  ],
  [
    "Wisnu",
    "Komputer",
    "Tidak ada kesalahan tersembunyi di halaman",
    async (v) => {
      for (const p of every) await v.go(p);
      v.must(!v.problems.length, v.problems[0] ?? "");
    },
  ],
  [
    "Yulia",
    "Laptop",
    "Data saya tidak dikirim ke situs lain",
    async (v) => {
      for (const p of every) await v.go(p);
      await v.go("tasks/" + v.seed.web);
      const outside = v.requests.filter(
        (u) => !u.startsWith(v.base) && !/^(data|blob|about):/.test(u),
      );
      v.must(!outside.length, "Halaman menghubungi " + outside[0]);
    },
  ],
  [
    "Zidan",
    "Komputer",
    "Aplikasi tidak bisa disisipkan di situs penipu",
    async (v) => {
      const h = (await v.page.request.get(v.base)).headers();
      v.must(
        h["x-frame-options"] === "DENY" &&
          h["x-content-type-options"] === "nosniff",
        "Perlindungan sisipan tidak aktif",
      );
    },
  ],
  [
    "Arif",
    "iPad mini",
    "Teks tetap jelas dibaca di mode gelap",
    async (v) => {
      await v.page.emulateMedia({ colorScheme: "dark" });
      for (const p of ["office", "settings", "tasks/" + v.seed.staff]) {
        await v.go(p);
        await v.page.waitForTimeout(300);
        const { violations } = await new AxeBuilder({ page: v.page })
          .withRules(["color-contrast"])
          .analyze();
        v.must(
          !violations.length,
          `Kontras kurang di ${p}: ${violations[0]?.nodes[0]?.target.join(" ")}`,
        );
      }
    },
  ],
  [
    "Melati",
    "Android besar",
    "Waktu tugas mudah dipahami, misalnya 5 menit yang lalu",
    async (v) => {
      await v.go("tasks");
      await seen(
        v,
        "text=/yang lalu|sekarang|detik|menit/",
        "Hanya tanggal lengkap, harus dihitung sendiri",
      );
    },
  ],
];
export const customers: Customer[] = rows.map(
  ([name, device, wish, check], i) => ({
    id: i + 1,
    name,
    device,
    wish,
    check,
  }),
);
