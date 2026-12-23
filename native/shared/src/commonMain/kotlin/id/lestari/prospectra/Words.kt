package id.lestari.prospectra

/** English is the key, so a missing translation still reads as a sentence. */
class Words(val locale: String) {
    operator fun invoke(text: String, vararg values: Pair<String, Any>): String {
        var found = text
        if (locale == "id") {
            found = appWords[text] ?: indonesian[text] ?: patterns.firstOrNull { it.first.containsMatchIn(text) }?.let { (re, to) -> re.replaceFirst(text, to) } ?: text
        }
        for ((k, v) in values) found = found.replace("{$k}", v.toString())
        return found
    }

    /** For Swift, which has no call syntax for objects. */
    fun say(text: String) = invoke(text)

    fun count(n: Int, one: String, many: String) = invoke(if (n == 1) one else many, "n" to n)
}

/** What a finding is called. */
fun Signal.title(t: Words) = if (code.startsWith("MAY_NEED_")) t("May need: {need}", "need" to t(needs[code.drop(9).lowercase()] ?: code)) else t(signals[code] ?: code)

/** What was seen. A guess or a gap has nothing to quote. */
fun Signal.explain(t: Words) = if (level in listOf("INFERRED", "UNKNOWN")) "" else t(detail)

/** Sentences only the phone and watch applications use. The rest comes from the web dictionary. */
internal val appWords = mapOf(
    "Account" to "Akun",
    "Activated." to "Diaktifkan.",
    "Agent" to "Agen",
    "Answers to your emails appear here." to "Jawaban atas email Anda muncul di sini.",
    "Approve and send" to "Setujui dan kirim",
    "Approved. It leaves when the rules allow it." to "Disetujui. Email berangkat saat aturan mengizinkan.",
    "Asking the server" to "Meminta server",
    "Choose a company to see what we know." to "Pilih perusahaan untuk melihat yang kami ketahui.",
    "Choose a draft to read it." to "Pilih draf untuk membacanya.",
    "Choose a reply to read it." to "Pilih balasan untuk membacanya.",
    "Choose an agent to see its work." to "Pilih agen untuk melihat pekerjaannya.",
    "Connect the watch" to "Hubungkan jam",
    "Create an agent in the web application, or add a company there. The results appear here." to "Buat agen di aplikasi web, atau tambahkan perusahaan di sana. Hasilnya muncul di sini.",
    "Drafts" to "Draf",
    "Everything is stopped. Agents and messages wait." to "Semua dihentikan. Agen dan pesan menunggu.",
    "New drafts appear here when an agent has written them." to "Draf baru muncul di sini setelah agen menulisnya.",
    "No meeting planned." to "Belum ada pertemuan.",
    "Not stopped: the watch is offline. Use your phone." to "Belum berhenti: jam sedang luring. Pakai ponsel Anda.",
    "Nothing found" to "Tidak ada hasil",
    "Nothing is saved for this screen yet. Connect and try again." to "Belum ada yang tersimpan untuk layar ini. Sambungkan internet lalu coba lagi.",
    "Only the phone or the web can start work again." to "Hanya ponsel atau web yang bisa menjalankan lagi.",
    "Open" to "Buka",
    "Open Prospectra" to "Buka Prospectra",
    "Open Prospectra in a browser once to describe your business. After that everything is here." to "Buka Prospectra di browser sekali untuk menjelaskan bisnis Anda. Setelah itu semuanya ada di sini.",
    "Open Prospectra on your phone, then choose Watch under You." to "Buka Prospectra di ponsel, lalu pilih Jam di bagian Anda.",
    "Opened on your phone." to "Dibuka di ponsel Anda.",
    "Reply" to "Balasan",
    "Server address" to "Alamat server",
    "Set up your business first" to "Siapkan bisnis Anda dulu",
    "Settle it in the web application." to "Selesaikan di aplikasi web.",
    "Stopped" to "Dihentikan",
    "The server confirmed the stop." to "Server memastikan semua sudah berhenti.",
    "The watch did not answer. Open Prospectra on it and try again." to "Jam tidak menjawab. Buka Prospectra di jam, lalu coba lagi.",
    "The watch is connected." to "Jam sudah terhubung.",
    "This did not load" to "Ini gagal dimuat",
    "This is not here" to "Ini tidak ada di sini",
    "To {address}. The rules are checked once more right before it leaves." to "Kepada {address}. Aturan diperiksa sekali lagi tepat sebelum email berangkat.",
    "Try a shorter word." to "Coba kata yang lebih pendek.",
    "Turn on notifications" to "Nyalakan notifikasi",
    "Use an address like prospectra.example.com." to "Pakai alamat seperti prospectra.example.com.",
    "Watch" to "Jam",
    "You are offline" to "Anda sedang luring",
    "You are offline. This is what you saw on {when}." to "Anda sedang luring. Ini yang Anda lihat pada {when}.",
    "You have no access to this" to "Anda tidak punya akses ke sini",
    "Your account and its sessions are removed for good. Workspaces you own alone must be deleted in the web application first." to "Akun dan sesinya dihapus selamanya. Ruang kerja yang hanya Anda miliki harus dihapus dulu di aplikasi web.",
    "Your phone did not answer." to "Ponsel Anda tidak menjawab.",
    "Your phone tells you about new drafts and replies within about 15 minutes." to "Ponsel memberi tahu draf dan balasan baru dalam sekitar 15 menit.",
    "Your role cannot approve emails." to "Peran Anda tidak bisa menyetujui email.",
    "{name} can show today's summary and stop the agents. It can never approve or send." to "{name} bisa menampilkan ringkasan hari ini dan menghentikan agen. Jam tidak pernah bisa menyetujui atau mengirim.",
    "{n} of 100" to "{n} dari 100",
    "{n} of {m} checks pass." to "{n} dari {m} pemeriksaan lolos.",
)
