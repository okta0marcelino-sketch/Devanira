# Functional specification

## Agents

Twenty logical agents (`backend/app/agents.py`) run as steps of one durable queue.
Each step writes its result in the transaction that also queues the next one.

1 orchestrator · 2 market · 3 discovery · 4 website audit · 5 technology · 6 opportunity ·
7 contact · 8 qualification · 9 compliance · 10 product · 11 pricing · 12 copywriting ·
13 translation · 14 delivery · 15 follow-up · 16 inbox · 17 meeting · 18 proposal ·
19 CRM · 20 growth

## Evidence

A finding is *confirmed* (the company states it), *observed* (we saw it on a page),
*inferred* (a possible need) or *unknown*. The database refuses a confirmed or observed
finding without a source. Sources have a date and expire.

## Score

Need 30, product fit 20, evidence 20, business contact 15, commercial potential 10,
activity 5. The score orders work and never allows an email.

## Life of a draft

`pending → approved → sent`, or `rejected`. An approval is tied to a hash of subject,
body, recipient, sender, product and facts. Any change ends it and takes back a message
that still waits.

## Life of a message

`RESERVED → DISPATCHING → SENT`, or `FAILED`, `BLOCKED`, `CANCELLED`, `UNCERTAIN`. The
policy is evaluated again right before dispatch. A connection that breaks during handover
gives `UNCERTAIN`: it is never sent again by itself, a person settles it.

## Replies

Sorted into interested, pricing, proposal, meeting, partnership, information, not
interested, opt-out, bounce and out of office. An opt-out or bounce blocks the address
for good. A reply stops the follow-up. Prospectra suggests an answer and does not send it.

## Emergency stop

Per workspace or for the platform. It pauses agents and takes back every message that has
not left. A watch can stop but not resume.
