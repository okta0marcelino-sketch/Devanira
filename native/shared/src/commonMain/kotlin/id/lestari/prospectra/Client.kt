package id.lestari.prospectra

import io.ktor.client.HttpClient
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.contentType
import io.ktor.http.encodeURLParameter
import io.ktor.http.isSuccess
import kotlin.coroutines.cancellation.CancellationException
import kotlin.time.Clock
import kotlin.time.Instant
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.serializer

/** [message] is an English sentence that [Words] can translate. */
class ApiError(val status: Int, val code: String, message: String, val reason: String? = null) : Exception(message) {
    val offline get() = status == 0
    val signedOut get() = status == 401
}

/** Kept on the device. The vault must be encrypted; the cache may be cleared at any time. */
interface Store {
    fun get(key: String): String?
    fun set(key: String, value: String?)
    fun clear()
}

/** [savedAt] is set when the device is offline and shows an earlier answer. */
data class Loaded<T>(val data: T, val savedAt: Instant? = null)

private const val OFFLINE = "You are offline. Nothing was sent."
private const val UNREACHABLE = "The service is not reachable right now. Please try again."

/** The whole API the phone, tablet and watch applications use. */
class Client(engine: HttpClientEngine, private val vault: Store, private val cache: Store, defaultOrigin: String) {
    private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true }
    private val http = HttpClient(engine) {
        followRedirects = false // a token never follows to another address
        install(HttpTimeout) { requestTimeoutMillis = 30_000; connectTimeoutMillis = 10_000 }
    }
    private val fallback = defaultOrigin

    val origin: String get() = vault.get("origin") ?: fallback
    val signedIn get() = vault.get("token") != null
    var workspace: String?
        get() = vault.get("workspace")
        set(value) { vault.set("workspace", value) }

    /** Only https, except for a developer's own machine. Changing it signs out. */
    fun connect(address: String): Boolean {
        val clean = address.trim().trimEnd('/').let { if ("://" in it) it else "https://$it" }.lowercase()
        if (!Regex("https://[a-z0-9.-]+\\.[a-z]{2,}(:\\d+)?|http://(localhost|10\\.0\\.2\\.2|127\\.0\\.0\\.1)(:\\d+)?").matches(clean)) return false
        if (clean != origin) {
            forget()
            vault.set("origin", clean)
        }
        return true
    }

    fun forget() {
        vault.set("token", null)
        vault.set("workspace", null)
        cache.clear()
    }

    /** Gives a watch its own narrow session. */
    fun adopt(address: String, token: String, workspaceId: String) = connect(address).also { if (it) { vault.set("token", token); workspace = workspaceId } }

    private suspend fun call(method: HttpMethod, path: String, body: JsonElement? = null, key: String? = null): String {
        val r: HttpResponse
        val text: String
        try {
            r = http.request("$origin/v1$path") {
                this.method = method
                vault.get("token")?.let { bearerAuth(it) }
                workspace?.let { header("X-Workspace", it) }
                key?.let { header("Idempotency-Key", it) }
                if (body != null) { contentType(ContentType.Application.Json); setBody(body.toString()) }
            }
            text = r.bodyAsText()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            throw ApiError(0, "offline", OFFLINE)
        }
        if (r.status.isSuccess()) return text
        val error = runCatching { json.parseToJsonElement(text).jsonObject["error"]!!.jsonObject }.getOrNull()
        fun field(o: JsonObject?, k: String) = (o?.get(k) as? JsonPrimitive)?.contentOrNull
        if (r.status.value == 401 && signedIn) forget()
        throw ApiError(r.status.value, field(error, "code") ?: "server_error", field(error, "message") ?: UNREACHABLE, field(error?.get("details") as? JsonObject, "reason"))
    }

    private suspend fun <T> load(path: String, type: KSerializer<T>): Loaded<T> {
        val key = "$origin|$workspace|$path"
        try {
            val text = call(HttpMethod.Get, path)
            val data = decode(type, text)
            cache.set(key, "${Clock.System.now().toEpochMilliseconds()}|$text")
            return Loaded(data)
        } catch (e: ApiError) {
            val saved = if (e.offline) cache.get(key) else null
            // An application update can change the shape of what was saved.
            return saved?.let { s -> runCatching { Loaded(decode(type, s.substringAfter('|')), Instant.fromEpochMilliseconds(s.substringBefore('|').toLong())) }.getOrNull() } ?: throw e
        }
    }

    private fun <T> decode(type: KSerializer<T>, text: String): T = try {
        json.decodeFromString(type, text)
    } catch (_: IllegalArgumentException) {
        throw ApiError(200, "bad_answer", UNREACHABLE)
    }

    private suspend inline fun <reified T> get(path: String) = load(path, serializer<T>())
    private suspend fun post(path: String, body: JsonElement? = null, key: String? = null) = call(HttpMethod.Post, path, body, key)

    // ---- Account ----

    @Throws(ApiError::class, CancellationException::class)
    suspend fun config() = get<Config>("/config").data

    @Throws(ApiError::class, CancellationException::class)
    suspend fun signIn(email: String, password: String, device: String) {
        val text = post("/auth/login", fields("email" to email.trim(), "password" to password, "client" to "mobile", "label" to device.take(80)))
        vault.set("token", json.parseToJsonElement(text).jsonObject["token"]!!.jsonPrimitive.content)
    }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun register(name: String, email: String, password: String, locale: String) {
        post("/auth/register", fields("name" to name.trim(), "email" to email.trim(), "password" to password, "locale" to locale))
    }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun forgotPassword(email: String) { post("/auth/forgot", fields("email" to email.trim())) }

    /** Also picks a workspace when none, or one that is gone, was chosen. */
    @Throws(ApiError::class, CancellationException::class)
    suspend fun me(): Loaded<Me> {
        val key = "$origin|me"
        val text = try {
            call(HttpMethod.Get, "/me").also { cache.set(key, it) }
        } catch (e: ApiError) {
            if (!e.offline) throw e
            cache.get(key) ?: throw e
        }
        val me = decode(Me.serializer(), text)
        if (me.workspaces.none { it.id == workspace }) workspace = me.workspaces.firstOrNull()?.id
        return Loaded(me)
    }

    /** The device forgets the session even when the server cannot be told. */
    @Throws(ApiError::class, CancellationException::class)
    suspend fun signOut() {
        try { post("/auth/logout") } catch (_: ApiError) { } finally { forget() }
    }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun deleteAccount() { call(HttpMethod.Delete, "/me", fields("confirm" to "DELETE")); forget() }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun saveLocale(locale: String) { call(HttpMethod.Patch, "/me", fields("locale" to locale)) }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun registerPush(platform: String, token: String) { post("/devices", fields("platform" to platform, "token" to token)) }

    // ---- Work ----

    @Throws(ApiError::class, CancellationException::class)
    suspend fun overview() = get<Overview>("/overview")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun leads(search: String = "", cursor: String? = null) =
        get<Page<Lead>>("/companies?limit=30&sort=score" + part("q", search) + part("cursor", cursor))

    @Throws(ApiError::class, CancellationException::class)
    suspend fun lead(id: String) = get<LeadDetail>("/leads/$id")

    /** Industry names by code, in the chosen language. */
    @Throws(ApiError::class, CancellationException::class)
    suspend fun industries(locale: String) = get<Page<Industry>>("/taxonomy").data.items.associate { it.code to (it.names[locale] ?: it.names["en"] ?: it.code) }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun save(id: String, saved: Boolean) { call(HttpMethod.Patch, "/companies/$id", buildJsonObject { put("saved", JsonPrimitive(saved)) }) }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun research(id: String) { post("/leads/$id/audit") }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun drafts() = get<Page<Draft>>("/drafts?status=pending")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun draft(id: String) = get<DraftDetail>("/drafts/$id")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun editDraft(id: String, version: Int, subject: String, body: String) {
        call(HttpMethod.Put, "/drafts/$id", buildJsonObject { put("subject", JsonPrimitive(subject)); put("body", JsonPrimitive(body)); put("version", JsonPrimitive(version)) })
    }

    /** Approves exactly the version that was on the screen, then asks the server to deliver it once. */
    @Throws(ApiError::class, CancellationException::class)
    suspend fun approveAndSend(id: String, version: Int) {
        post("/drafts/$id/approve", buildJsonObject { put("version", JsonPrimitive(version)) })
        post("/drafts/$id/send", key = "$id-$version")
    }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun reject(id: String) { post("/drafts/$id/reject") }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun inbox(waiting: Boolean) = get<Page<Mail>>("/inbox?waiting=$waiting")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun conversation(id: String) = get<Conversation>("/inbox/$id")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun handled(id: String) { post("/inbox/$id/handled") }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun agents() = get<Page<Agent>>("/agents")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun agent(id: String) = get<Agent>("/agents/$id")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun runAgent(id: String) { post("/agents/$id/run", buildJsonObject { put("test", JsonPrimitive(false)) }) }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun setAgent(id: String, active: Boolean) { post("/agents/$id/" + if (active) "activate" else "pause") }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun emergencyStop(on: Boolean) { post("/workspace/emergency-stop", buildJsonObject { put("on", JsonPrimitive(on)) }) }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun notices() = get<NoticeList>("/notifications")

    @Throws(ApiError::class, CancellationException::class)
    suspend fun readNotices() { post("/notifications/read") }

    @Throws(ApiError::class, CancellationException::class)
    suspend fun usage() = get<Usage>("/usage")

    // ---- Watch ----

    /** Called on the phone. The token can read a summary and pause, nothing else. */
    @Throws(ApiError::class, CancellationException::class)
    suspend fun watchToken(label: String) =
        json.parseToJsonElement(post("/watch/session", fields("label" to label))).jsonObject["token"]!!.jsonPrimitive.content

    @Throws(ApiError::class, CancellationException::class)
    suspend fun watchSummary() = get<WatchSummary>("/watch/summary")

    /** Returns only after the server confirmed the pause. */
    @Throws(ApiError::class, CancellationException::class)
    suspend fun watchPause() { post("/watch/pause") }
}

private fun fields(vararg pairs: Pair<String, String>) = buildJsonObject { for ((k, v) in pairs) put(k, JsonPrimitive(v)) }
private fun part(name: String, value: String?) = if (value.isNullOrBlank()) "" else "&$name=" + value.trim().encodeURLParameter()
