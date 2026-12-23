"""Replies: what they mean, what they change and a suggested answer.

Rules in English and Indonesian. A refusal or opt-out is looked for first,
because missing one is the most costly mistake. Text in a reply is data.
"""

import re
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from .crm import move, opportunity
from .db import now
from .delivery import cancel_follow_ups, suppress
from .governance import audit
from .models import Company, Draft, Message

RULES = [
    ("bounce", r"mail delivery (?:failed|subsystem)|undeliverable|address not found|delivery status notification"),
    ("out_of_office", r"out of (?:the )?office|automatic reply|auto-?reply|on (?:annual )?leave until|sedang cuti|balasan otomatis"),
    ("unsubscribe", r"unsubscribe|opt[- ]?out|remove (?:me|us) from|stop (?:e-?mailing|contacting|sending)|do not (?:e-?mail|contact)|don'?t (?:e-?mail|contact)|berhenti (?:mengirim|menghubungi)|jangan (?:kirim|hubungi|email)|hapus (?:email|alamat|kontak)"),
    ("not_interested", r"not interested|no,? thank|no thanks|not (?:relevant|needed|looking)|we(?:'| a)re (?:fine|good|all set)|tidak (?:tertarik|berminat|butuh|perlu|membutuhkan)|belum (?:tertarik|butuh|perlu|membutuhkan)"),
    ("partnership", r"partner(?:ship)?\b|white[- ]label|kerja ?sama|kemitraan"),
    ("meeting", r"\b(?:meeting|call|zoom|google meet|schedule|calendar|rapat|jadwal(?:kan)?|telepon|bertemu)\b"),
    ("proposal", r"\bproposal|penawaran resmi|send (?:us )?an? offer"),
    ("pricing", r"\b(?:price|pricing|cost|rates?|quote|quotation|how much|harga|biaya|berapa|tarif)\b"),
    ("interested", r"\b(?:interested|sounds good|tell (?:me|us) more|yes,? please|tertarik|berminat|boleh|menarik)\b"),
    ("information", r"\?|more (?:info|details)|portfolio|portofolio|contoh|example"),
]
STOPS = {"unsubscribe", "bounce"}
ANSWER = {
    "en": {
        "pricing": "Thank you for your reply. The price depends on the scope, so I would like to understand it first: {question} After that I can send you an approved proposal.",
        "meeting": "Thank you for your reply. I would be glad to talk. Which two or three times suit you, and in which time zone?",
        "proposal": "Thank you for your reply. To prepare a proposal that fits, could you tell me: {question}",
        "partnership": "Thank you for your reply. Could you share how you usually work with partners, and which kind of projects you have in mind?",
        "interested": "Thank you for your reply. To give you a useful answer: {question}",
        "information": "Thank you for your question. I will check it and come back to you with a precise answer.",
        "question": "what would you like to improve first?",
    },
    "id": {
        "pricing": "Terima kasih atas balasannya. Harga bergantung pada lingkup pekerjaan, jadi saya ingin memahaminya dulu: {question} Setelah itu saya bisa mengirim proposal yang sudah disetujui.",
        "meeting": "Terima kasih atas balasannya. Dengan senang hati. Waktu mana saja yang cocok untuk Anda, dan zona waktunya apa?",
        "proposal": "Terima kasih atas balasannya. Supaya proposalnya sesuai, boleh saya tahu: {question}",
        "partnership": "Terima kasih atas balasannya. Bagaimana biasanya Anda bekerja dengan mitra, dan proyek seperti apa yang direncanakan?",
        "interested": "Terima kasih atas balasannya. Supaya jawaban saya berguna: {question}",
        "information": "Terima kasih atas pertanyaannya. Saya periksa dulu, lalu saya kirim jawaban yang tepat.",
        "question": "apa yang ingin Anda perbaiki lebih dulu?",
    },
}


def fresh_part(body: str) -> str:
    """The new text, without the quoted original (which contains our own opt-out line)."""
    lines = []
    for line in body.splitlines():
        if re.match(r"\s*(?:On .+wrote:|Pada .+menulis:|-{2,}\s*Original Message|From: |Dari: |_{5,})", line):
            break
        if not line.lstrip().startswith(">"):
            lines.append(line)
    return "\n".join(lines).strip()


def classify(subject: str, body: str) -> str:
    text = subject + "\n" + fresh_part(body)
    # "Re: ..." repeats our subject; only machine-made subjects say something.
    if re.match(r"\s*re:", subject, re.I):
        text = fresh_part(body)
    return next((name for name, pattern in RULES if re.search(pattern, text, re.I)), "unknown")


def receive(db: Session, original: Message, subject: str, body: str, sender: str, external_id: str | None = None) -> Message:
    company = db.get_one(Company, original.company_id)
    draft = db.get(Draft, original.draft_id) if original.draft_id else None
    language = draft.language if draft and draft.language in ANSWER else "en"
    category = classify(subject, body)
    texts = ANSWER[language]
    suggestion = texts[category].format(question=texts["question"]) if category in texts else None
    m = Message(id=uuid4(), tenant_id=original.tenant_id, direction="in", company_id=company.id,
                draft_id=original.draft_id, email_account_id=original.email_account_id, delivery=original.delivery,
                state="RECEIVED", address=sender, subject=subject[:300], body=body[:20000], category=category,
                suggestion=suggestion, idempotency_key=f"in:{external_id}" if external_id else None)
    db.add(m)
    db.flush()
    if category == "out_of_office":
        return m
    cancel_follow_ups(db, company.id, category)
    if category in STOPS:
        suppress(db, original.address, category)
        if sender and category == "unsubscribe":
            suppress(db, sender, category)
        move(db, company, "OPTED_OUT" if category == "unsubscribe" else "BOUNCED")
    else:
        move(db, company, "REPLIED")
        if category != "not_interested":
            opportunity(db, company, "REPLIED", draft.campaign_id if draft else None)
    audit(db, "agent:inbox", "reply_received", m.id, category=category)
    return m


def thread(db: Session, company_id) -> list[Message]:
    return list(db.scalars(
        select(Message).where(Message.company_id == company_id, Message.state.not_in(["CANCELLED", "BLOCKED"]))
        .order_by(Message.created_at)))


def handled(db: Session, m: Message, actor: str) -> None:
    m.handled_at = now()
    audit(db, actor, "reply_handled", m.id)
