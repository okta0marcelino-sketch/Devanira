import { InfoPage } from "../info";
import { health } from "../../lib/office";
export const metadata = { title: "Status · Devanira" };
export const dynamic = "force-dynamic";
export default async function Status() {
  const h = await health();
  const rows = [
    ["Aplikasi web", true],
    ["Database", h.db],
    ["Pekerja tugas", h.worker],
  ] as const;
  return (
    <InfoPage title="Status">
      <p>
        {h.db && h.worker
          ? "Semua bagian berjalan."
          : "Ada bagian yang tidak berjalan. Tugas bisa tertunda."}
      </p>
      {rows.map(([name, ok]) => (
        <div className="row" key={name}>
          {name}
          <strong className={ok ? "completed" : "failed"}>
            {ok ? "Berjalan" : "Tidak berjalan"}
          </strong>
        </div>
      ))}
      <p>
        Diperiksa{" "}
        {new Intl.DateTimeFormat("id-ID", {
          dateStyle: "medium",
          timeStyle: "long",
          timeZone: "Asia/Jakarta",
        }).format(new Date())}
        . Muat ulang untuk memeriksa lagi.
      </p>
    </InfoPage>
  );
}
