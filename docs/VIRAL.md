# Fox Trail weekly recap · product spec

## Problem

Dots and Muse run in the vendor's cloud. People cannot see what those agents sent, read or spent. Devanira's advantages are privacy, a hard spending ceiling and self-hosting, but these are invisible and hard to explain.

## Insight

People share artifacts that make them look good and say something about them, such as yearly listening summaries and fitness rings. Nobody shares a privacy policy. A visible receipt from their own assistant is shareable.

## Feature

A 1080 × 1920 story card that a person can post to Instagram, TikTok, WhatsApp or X with one tap.

- **Hero number**: tasks finished in the last seven days.
- **Fox rank**: Sleepy (0), Explorer (1–4), Hunter (5–14) and Legend (15+). The mascot grows with the rank and is dimmed on an empty week.
- **Streak**: consecutive days with a finished task in the owner's time zone. Today may still be empty without breaking it.
- **Focus bar**: the top three kinds of work and the busiest day.
- **Privacy receipt**: requests sent to AI, AI spend against the $5 ceiling, archive excerpts shared with AI (0 unless the owner turned the archive on) and "My own server". Neither Dots nor Muse can make these claims about themselves.
- **No private content**: no task text, file names or memory. The Markdown alternative text lists the same numbers.

Entry points include Home › Today › My week, the Flutter home card, prompts such as "weekly recap" or "rekap mingguan", and a weekly routine in Automations. A notification announces "Your week is ready to share". The Share button opens the system share sheet with the image file. Unsupported browsers download it.

## Viral loop

1. A routine produces the card on Sunday evening and sends a notification.
2. The person shares the image. The footer names Devanira and its promise, "Private AI that answers to you".
3. Viewers see a concrete, verifiable privacy claim and a rank to beat.
4. New users reach the Legend rank by finishing tasks, which is the retention behavior.

## Metrics, collected only with consent

There is no analytics in this build. Before measuring, add opt-in counting for these events: recap generated, Share tapped, share sheet completed and weekly routine enabled. Measure the share rate per generated card, the weekly routine adoption rate and four-week retention of people who shared compared with those who did not. Do not count external views or track people who see a shared card.

## Guardrails

- Never put task text on the card, even as an option. A shared screenshot is permanent.
- Memory notes are never sent to AI. The receipt counts every archive excerpt attached to an AI request (audit action `archive_shared`), so the line always shows real sends.
- AI spend uses settled charges plus unresolved holds, so it never understates spending.
- Ranks reward finished work, not AI usage, so they do not encourage spending.
