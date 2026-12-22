# Functional specification · 1.1.0

| Area | Behaviour | Limits |
|---|---|---|
| Tasks | Create, pause, resume, cancel, retry, repeat, favourite, delete. Live status over SSE | 8,000 characters, 32,000 for attached text, 100 waiting tasks |
| Attachments | TXT, MD, CSV, PDF, DOCX, XLSX and PPTX are read in the browser; only text is sent | 15 MB, 300 PDF pages, no OCR |
| Office | IT Support, Customer Service, Marketing, QA Tester, Document Writer, Developer. Follow-up, rating | Needs Kilatin AI. Staff cannot run code, browse or contact anyone |
| Local tools | Checklist, notes, CSV, poster, website template, narrated video, daily brief, weekly recap | No AI and no cost |
| Export | Markdown to Word, PDF and PowerPoint; tables to Excel with totals | PDF excludes Arabic, Hebrew, Thai and Indic scripts |
| AI routing | Everyday or hard model by request, one backup attempt, model rest after three failures | Each attempt is reserved separately and may cost money |
| Budget | Worst case reserved before sending. Task, day and month limits | US$5 per month at most. Days and months follow UTC |
| Answer check | Lists links, prices, percentages and contacts not found in the request | Cannot judge truth |
| Memory | Add, edit, delete, undo. Used by local tools only | Never sent to AI |
| Archive | Import chats from ChatGPT, Claude and Gemini; search; optional excerpts for AI | At most three excerpts per request |
| Schedules | Once, daily, weekdays, weekly in the owner's time zone | No monthly schedule |
| Security | Workspace key, authenticator code, recovery codes, device list, history | One owner, no roles |
| Data | Download, delete a task, automatic deletion, erase all, log check | Month's costs and a content-free log remain |

Requests with the same ID never create a second task. Error responses: 401 sign in or code needed, 404 not found, 409 changed or not allowed, 422 not valid, 429 too many, 503 unavailable.
