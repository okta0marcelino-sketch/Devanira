package id.lestari.prospectra

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable data class Page<T>(val items: List<T>, @SerialName("next_cursor") val next: String? = null)

@Serializable data class Config(@SerialName("signup_open") val signupOpen: Boolean)

@Serializable
data class Space(
    val id: String, val name: String, val mode: String, val timezone: String, val role: String, val plan: String,
    val permissions: List<String>, @SerialName("emergency_stop") val stopped: Boolean,
) {
    fun may(permission: String) = permission in permissions
}

@Serializable data class Me(val id: String, val name: String, val email: String, val locale: String, val workspaces: List<Space>)

@Serializable
data class TopLead(val id: String, val name: String, val stage: String, val demo: Boolean, val total: Int, val band: String)

@Serializable data class NextMeeting(val title: String, @SerialName("starts_at") val startsAt: String, @SerialName("company_id") val companyId: String)

@Serializable
data class Overview(
    val companies: Int, @SerialName("strong_leads") val strong: Int, @SerialName("new_today") val newToday: Int,
    @SerialName("to_review") val toReview: Int, val replies: Int, @SerialName("unclear_deliveries") val unclear: Int,
    val top: List<TopLead>, @SerialName("next_meeting") val meeting: NextMeeting? = null, @SerialName("last_run_at") val lastRun: String? = null,
)

@Serializable
data class Lead(
    val id: String, val name: String, val domain: String? = null, val country: String? = null, val industry: String? = null,
    val stage: String, val demo: Boolean, val saved: Boolean, val score: Int? = null, val band: String? = null,
)

@Serializable data class ScorePart(val part: String, val weight: Int, val points: Int, val why: String)
@Serializable data class Score(val total: Int, val band: String, val parts: List<ScorePart>)
@Serializable data class Source(val id: String, val url: String, val excerpt: String, @SerialName("fetched_at") val fetchedAt: String)
@Serializable data class Signal(val id: String, val code: String, val level: String, val detail: String, @SerialName("source_id") val sourceId: String? = null)
@Serializable data class Contact(val id: String, val channel: String, val value: String)
@Serializable data class ProductName(val name: String)

@Serializable
data class LeadDetail(
    val id: String, val name: String, val domain: String? = null, val country: String? = null, val industry: String? = null,
    val stage: String, val demo: Boolean, val saved: Boolean, val summary: String, val score: Score? = null, val product: ProductName? = null,
    val sources: List<Source>, val signals: List<Signal>, val contacts: List<Contact>, val drafts: List<DraftRef>, val researching: Boolean,
)

@Serializable data class DraftRef(val id: String, val subject: String, val status: String)

@Serializable
data class Draft(
    val id: String, val subject: String, val body: String, val status: String, val version: Int,
    @SerialName("created_at") val createdAt: String, val company: String, val demo: Boolean,
)

@Serializable data class Check(val name: String, val ok: Boolean, val detail: String)
@Serializable data class Policy(val outcome: String, val reason: String, val detail: String, val checks: List<Check>)
@Serializable data class CompanyRef(val id: String, val name: String, val demo: Boolean)
@Serializable data class Fact(val code: String, val level: String, val text: String)
@Serializable data class Delivery(val id: String, val state: String, @SerialName("not_before") val notBefore: String? = null)

@Serializable
data class DraftDetail(
    val id: String, val subject: String, val body: String, val status: String, val version: Int, val company: CompanyRef,
    val recipient: String, val sender: String, val delivery: String, val policy: Policy, val footer: String,
    val warnings: List<String>, val facts: List<Fact>, val message: Delivery? = null,
)

@Serializable
data class Mail(
    val id: String, val direction: String, @SerialName("company_id") val companyId: String, val state: String, val delivery: String,
    val address: String, val subject: String, val body: String, val category: String? = null, val suggestion: String? = null,
    @SerialName("handled_at") val handledAt: String? = null, @SerialName("created_at") val createdAt: String,
    val company: String? = null, val demo: Boolean = false,
)

@Serializable data class Conversation(val message: Mail, val company: CompanyRef, val thread: List<Mail>)

@Serializable data class RunCounts(val tasks: Map<String, Int> = emptyMap())

@Serializable
data class Run(
    val id: String, val state: String, val test: Boolean, val counts: RunCounts = RunCounts(),
    @SerialName("created_at") val createdAt: String, @SerialName("finished_at") val finishedAt: String? = null,
)

@Serializable
data class Agent(
    val id: String, val name: String, val goal: String, val status: String, val countries: List<String>, val source: String,
    @SerialName("daily_companies") val dailyCompanies: Int, val at: String? = null, @SerialName("last_run") val lastRun: Run? = null, val runs: List<Run> = emptyList(),
)

@Serializable data class Notice(val id: String, val kind: String, @SerialName("read_at") val readAt: String? = null, @SerialName("created_at") val createdAt: String)
@Serializable data class NoticeList(val items: List<Notice>, val unread: Int)

@Serializable data class Meter(val used: Long, val limit: Long)
@Serializable data class Usage(val research: Meter, @SerialName("ai_usd_micro") val ai: Meter)

@Serializable
data class WatchSummary(
    val workspace: String, val paused: Boolean, @SerialName("can_pause") val canPause: Boolean, @SerialName("to_review") val toReview: Int,
    val replies: Int, @SerialName("new_today") val newToday: Int, @SerialName("next_meeting") val meeting: NextMeeting? = null,
    @SerialName("last_run_at") val lastRun: String? = null, @SerialName("as_of") val asOf: String,
)

@Serializable data class Industry(val code: String, val names: Map<String, String>)
