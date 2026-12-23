import Shared
import SwiftUI

extension Session {
    func demo(_ on: Bool) -> [Tag] { on ? [Tag(text: t("Demo"), paper: .goldSoft)] : [] }
    func stage(_ code: String) -> Tag {
        let bad = ["OPTED_OUT", "BOUNCED", "POLICY_BLOCKED", "LOST"].contains(code), good = ["WON", "APPROVED", "CONTACTED", "MEETING"].contains(code)
        return Tag(text: t(DictionaryKt.stages[code] ?? code), paper: bad ? .wineSoft : good ? .greenSoft : .sunken, ink: bad ? .wine : .ink)
    }
}

struct Home: View {
    @EnvironmentObject private var session: Session
    let me: Me
    let space: Space
    @Binding var review: Bool
    @Binding var tab: Tab
    @StateObject private var load = Load<Overview>()
    @State private var stopped: Bool?
    @State private var asking = false

    private var name: String { String(me.name.split(separator: " ").first ?? "") }
    private var waiting: Int32 { load.data.map { $0.toReview + $0.replies + $0.unclear } ?? 0 }

    var body: some View {
        let isStopped = stopped ?? space.stopped
        NavigationStack {
            Page(title: waiting > 0 ? session.t("{name}, {n} things wait for you.", ["name": name, "n": waiting]) : session.t("{name}, nothing waits for you.", ["name": name]), load: load, reload: read) { o in
                if isStopped { Note(text: session.t("Everything is stopped. Agents and messages wait."), bad: true) }
                if o.toReview > 0 { Button { review = true } label: { Entry(title: session.count(o.toReview, "{n} draft to review", "{n} drafts to review")) }; Divider() }
                if o.replies > 0 { Button { tab = .inbox } label: { Entry(title: session.count(o.replies, "{n} reply to answer", "{n} replies to answer")) }; Divider() }
                Text(session.t("Strongest open leads")).font(.chapter).padding(.top, 24).accessibilityAddTraits(.isHeader)
                ForEach(o.top, id: \.id) { l in
                    Entry(title: l.name, subtitle: session.t(DictionaryKt.bands[l.band] ?? l.band), score: "\(l.total)", tags: session.demo(l.demo) + [session.stage(l.stage)])
                    Divider()
                }
                Text(session.t("Next meeting")).font(.chapter).padding(.top, 24).accessibilityAddTraits(.isHeader)
                if let m = o.meeting { Entry(title: m.title, subtitle: session.moment(m.startsAt)) } else { Text(session.t("None planned.")).foregroundStyle(Color.slate) }
                if space.may(permission: "agents") {
                    Text(session.t("Emergency stop")).font(.chapter).padding(.top, 24).accessibilityAddTraits(.isHeader)
                    Button(session.t(isStopped ? "Allow work again" : "Stop everything")) { asking = true }.buttonStyle(Quiet()).foregroundStyle(isStopped ? Color.ink : .wine)
                }
            }
            .navigationDestination(isPresented: $review) { Review(space: space) }
            .confirmationDialog(session.t(isStopped ? "Work can start again. Messages that were taken back stay unsent." : "Stops every agent and takes back every message that has not left."), isPresented: $asking, titleVisibility: .visible) {
                Button(session.t(isStopped ? "Allow work again" : "Stop everything"), role: isStopped ? nil : .destructive) {
                    Task { if await session.act({ try await session.client.emergencyStop(on: !isStopped) }) { stopped = !isStopped } }
                }
            }
        }
        .task { await read() }
    }

    private func read() async { await load.run(session) { try await session.client.overview() } }
}

struct Review: View {
    @EnvironmentObject private var session: Session
    let space: Space
    @StateObject private var load = Load<Shared.Page<Draft>>()

    var body: some View {
        Page(title: session.t("Drafts to review"), intro: session.t("Nothing is sent before a person has read and approved it, unless you choose otherwise."), load: load, reload: read) { page in
            let items = page.items as! [Draft]
            if items.isEmpty { Text(session.t("No draft waits for you.")).font(.chapter) }
            ForEach(items, id: \.id) { d in
                NavigationLink { DraftScreen(id: d.id, space: space) } label: { Entry(title: d.company, subtitle: d.subject, tags: session.demo(d.demo)) }
                Divider()
            }
        }
        .task { await read() }
    }

    private func read() async { await load.run(session) { try await session.client.drafts() } }
}

struct DraftScreen: View {
    @EnvironmentObject private var session: Session
    let id: String
    let space: Space
    @StateObject private var load = Load<DraftDetail>()
    @State private var asking = false
    @State private var busy = false

    var body: some View {
        Page(title: load.data?.company.name ?? session.t("Draft"), load: load, reload: read) { d in
            HStack {
                ForEach(session.demo(d.company.demo).indices, id: \.self) { session.demo(d.company.demo)[$0] }
                Tag(text: session.t(d.delivery == "sandbox" ? "Sandbox: reaches nobody" : "Real email"), paper: d.delivery == "sandbox" ? .goldSoft : .greenSoft)
            }
            VStack(alignment: .leading, spacing: 10) {
                Text("\(session.t("From"))  \(d.sender)\n\(session.t("To"))  \(d.recipient)").font(.subheadline).foregroundStyle(Color.slate)
                Text(d.subject).font(.body.weight(.medium))
                Text(d.body)
                Text(d.footer).font(.footnote).foregroundStyle(Color.slate)
            }
            .textSelection(.enabled).padding(18).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.surface, in: RoundedRectangle(cornerRadius: 12)).overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.line))
            if d.status == "pending" {
                let blocked = d.policy.outcome == "BLOCK"
                if blocked { Note(text: session.t(d.policy.detail), bad: true) }
                if space.may(permission: "approve") {
                    // What was read here is what gets approved; the server refuses any other version.
                    Button(session.t("Approve and send")) { asking = true }.buttonStyle(Primary()).disabled(busy || blocked || load.savedAt != nil)
                    Button(session.t("Reject")) { change("Rejected.") { try await session.client.reject(id: d.id) } }.buttonStyle(Quiet()).disabled(busy)
                } else { Text(session.t("Your role cannot approve emails.")).foregroundStyle(Color.slate) }
            } else if let m = d.message { Tag(text: session.t(DictionaryKt.deliveries[m.state] ?? m.state)) }
            Text(session.t("Every statement about the company, and where it comes from.")).font(.chapter).padding(.top, 20)
            ForEach(d.facts.indices, id: \.self) { i in
                Text(session.t(d.facts[i].text))
                Tag(text: session.t(DictionaryKt.levels[d.facts[i].level] ?? d.facts[i].level))
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task { await read() }
        .confirmationDialog(session.t("To {address}. The rules are checked once more right before it leaves.", ["address": load.data?.recipient ?? ""]), isPresented: $asking, titleVisibility: .visible) {
            Button(session.t("Approve and send")) {
                guard let d = load.data else { return }
                change("Approved. It leaves when the rules allow it.") { try await session.client.approveAndSend(id: d.id, version: d.version) }
            }
        }
    }

    private func change(_ done: String, _ work: @escaping () async throws -> Void) {
        busy = true
        Task { await session.act(done, work); await read(); busy = false }
    }
    private func read() async { await load.run(session) { try await session.client.draft(id: id) } }
}

/// The list beside the opened item on iPad, one after the other on iPhone.
struct Split<List: View, Detail: View>: View {
    @Binding var chosen: String?
    let empty: String
    @ViewBuilder let list: () -> List
    @ViewBuilder let detail: (String) -> Detail
    var body: some View {
        NavigationSplitView(columnVisibility: .constant(.doubleColumn)) { list().navigationDestination(item: $chosen) { detail($0).id($0) } } detail: {
            Text(empty).foregroundStyle(Color.slate)
        }
    }
}

struct Discover: View {
    @EnvironmentObject private var session: Session
    let space: Space
    @StateObject private var load = Load<Shared.Page<Lead>>()
    @State private var search = ""
    @State private var chosen: String?

    var body: some View {
        Split(chosen: $chosen, empty: session.t("Choose a company to see what we know.")) {
            Page(title: session.t("Discover"), intro: session.t("Companies your agents found, strongest first. Each one shows where its facts come from."), load: load, reload: read) { page in
                let items = page.items as! [Lead]
                if items.isEmpty { Text(session.t("Nothing found")).font(.chapter) }
                ForEach(items, id: \.id) { l in
                    Button { chosen = l.id } label: { Entry(title: l.name, subtitle: l.domain, score: l.score.map { "\($0)" } ?? "–", tags: session.demo(l.demo) + [session.stage(l.stage)]) }
                    Divider()
                }
            }
            .searchable(text: $search, prompt: session.t("Name or website"))
        } detail: { Company(id: $0, space: space) }
        .task(id: search) { try? await Task.sleep(for: .milliseconds(350)); if !Task.isCancelled { await read() } }
    }

    private func read() async { let q = search; await load.run(session) { try await session.client.leads(search: q, cursor: nil) } }
}

struct Company: View {
    @EnvironmentObject private var session: Session
    let id: String
    let space: Space
    @StateObject private var load = Load<LeadDetail>()

    var body: some View {
        let words = Words(locale: session.locale)
        Page(title: load.data?.name ?? session.t("Company"), load: load, reload: read) { l in
            HStack { session.stage(l.stage) }
            if !l.summary.isEmpty { Text(l.summary) }
            if space.may(permission: "crm") {
                Button(session.t(l.saved ? "Saved" : "Save")) { Task { await session.act { try await session.client.save(id: id, saved: !l.saved) }; await read() } }.buttonStyle(Quiet())
            }
            if let s = l.score {
                Text(session.t("Score")).font(.chapter).padding(.top, 20)
                Text(session.t("{n} of 100", ["n": s.total]) + ", " + session.t(DictionaryKt.bands[s.band] ?? s.band))
                ForEach(s.parts, id: \.part) { p in
                    ProgressView(value: Double(p.points), total: Double(max(1, p.weight))) { Text(session.t(DictionaryKt.parts[p.part] ?? p.part)) } currentValueLabel: { Text(session.t("{used} of {limit}", ["used": p.points, "limit": p.weight])) }
                }
            }
            Text(session.t("What we know")).font(.chapter).padding(.top, 20)
            ForEach(l.signals, id: \.id) { s in
                VStack(alignment: .leading, spacing: 4) {
                    Text(WordsKt.title(s, t: words)).font(.body.weight(.medium))
                    if !WordsKt.explain(s, t: words).isEmpty { Text(WordsKt.explain(s, t: words)).font(.subheadline) }
                    Tag(text: session.t(DictionaryKt.levels[s.level] ?? s.level))
                    if let source = l.sources.first(where: { $0.id == s.sourceId }) { Text(source.url).font(.footnote).foregroundStyle(Color.slate) }
                }
                Divider()
            }
        }
        .task { await read() }
    }

    private func read() async { await load.run(session) { try await session.client.lead(id: id) } }
}

struct Agents: View {
    @EnvironmentObject private var session: Session
    let space: Space
    @StateObject private var load = Load<Shared.Page<Agent>>()

    var body: some View {
        NavigationStack {
            Page(title: session.t("Agents"), load: load, reload: read) { page in
                let items = page.items as! [Agent]
                if items.isEmpty { Text(session.t("No agents yet")).font(.chapter) }
                ForEach(items, id: \.id) { a in
                    let active = a.status == "active"
                    Entry(title: a.name, subtitle: a.lastRun.map { session.t("Last run {when}", ["when": session.moment($0.createdAt)]) } ?? session.t("Has not run yet"), tags: [Tag(text: session.t(active ? "Active" : a.status == "paused" ? "Paused" : "Preparation"), paper: active ? .greenSoft : .sunken)])
                    if space.may(permission: "agents") {
                        HStack {
                            Button(session.t("Run now")) { Task { await session.act("The agent has started.") { try await session.client.runAgent(id: a.id) }; await read() } }
                            Button(session.t(active ? "Pause" : "Activate")) { Task { await session.act { try await session.client.setAgent(id: a.id, active: !active) }; await read() } }
                        }
                        .buttonStyle(Quiet())
                    }
                    Divider()
                }
            }
        }
        .task { await read() }
    }

    private func read() async { await load.run(session) { try await session.client.agents() } }
}

struct Inbox: View {
    @EnvironmentObject private var session: Session
    let space: Space
    @StateObject private var load = Load<Shared.Page<Mail>>()
    @State private var waiting = true
    @State private var chosen: String?

    var body: some View {
        Split(chosen: $chosen, empty: session.t("Choose a reply to read it.")) {
            Page(title: session.t("Inbox"), intro: session.t("Replies, sorted by what the person wants."), load: load, reload: read) { page in
                Picker(session.t("Show"), selection: $waiting) { Text(session.t("Waiting")).tag(true); Text(session.t("Handled")).tag(false) }.pickerStyle(.segmented)
                let items = page.items as! [Mail]
                if items.isEmpty { Text(session.t(waiting ? "No reply waits for you" : "Nothing here.")).font(.chapter) }
                ForEach(items, id: \.id) { m in
                    Button { chosen = m.id } label: { Entry(title: m.company ?? m.address, subtitle: m.subject, tags: session.demo(m.demo) + (m.category.map { [Tag(text: session.t(DictionaryKt.categories[$0] ?? $0), paper: .greenSoft)] } ?? [])) }
                    Divider()
                }
            }
        } detail: { Reply(id: $0, space: space) }
        .task(id: waiting) { await read() }
    }

    private func read() async { let w = waiting; await load.run(session) { try await session.client.inbox(waiting: w) } }
}

struct Reply: View {
    @EnvironmentObject private var session: Session
    let id: String
    let space: Space
    @StateObject private var load = Load<Conversation>()

    var body: some View {
        Page(title: load.data?.company.name ?? session.t("Reply"), load: load, reload: read) { c in
            if let s = c.message.suggestion, !s.isEmpty {
                Text(session.t("Suggested answer")).font(.chapter)
                Text(s).textSelection(.enabled)
                Button(session.t("Copy")) { UIPasteboard.general.string = s; session.said = session.t("Copied.") }.buttonStyle(Quiet())
                Text(session.t("Prospectra does not send answers. Copy it into your own mail program.")).font(.footnote).foregroundStyle(Color.slate)
            }
            Text(session.t("Conversation")).font(.chapter).padding(.top, 20)
            ForEach(c.thread, id: \.id) { m in
                Text(m.direction == "in" ? m.address : session.t("You")).font(.subheadline.weight(.medium))
                Text(session.moment(m.createdAt)).font(.footnote).foregroundStyle(Color.slate)
                Text(m.body).textSelection(.enabled)
                Divider()
            }
            if c.message.handledAt == nil, space.may(permission: "crm") {
                Button(session.t("Mark as handled")) { Task { await session.act("Marked as handled.") { try await session.client.handled(id: id) }; await read() } }.buttonStyle(Primary())
            }
        }
        .task { await read() }
    }

    private func read() async { await load.run(session) { try await session.client.conversation(id: id) } }
}
