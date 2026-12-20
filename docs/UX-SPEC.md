# Devanira interaction and brand

Use the original vector redraws in public/fox.svg for the empty composer, mark.svg for navigation and mono.svg for one-color surfaces. Do not put the full board into an app icon. Recreate transparent PNGs with node scripts/icons.mjs. The fox spirit keeps the curled emerald tail, ivory coat, green eyes, maroon collar and champagne star. No decorative motion.

The palette lives in design/tokens.json. Run node scripts/tokens.mjs to update CSS, Dart and Swift. Light and dark each define canvas, surface, text, muted, border, primary, onPrimary, maroon, gold, focus and semantic status colors. Gold is decorative. The web interface uses local Manrope and Source Serif 4 fonts. Interactions use native forms and controls, keyboard focus outlines, directional CSS and viewport-adaptive text.

- Below 600 CSS pixels, the main work area uses a single column and bottom destinations. More opens a native modal drawer. Tablets have a collapsible navigation drawer. At 1024 and wider the sidebar is persistent and collapsible.
- Web drafts, theme, text direction, language and routing mode persist on the current browser. Attachments and microphone input require selection. Speech recognition may involve the browser vendor and requires consent. No server-side voice data is retained by Devanira apart from the submitted transcript.
- Examples populate the prompt without submitting. Auto and Economy use bounded local transformations. Expert stays visibly gated. Milestones present state, time and recoverable feedback. Task details group artifacts, revision and activity. No hidden reasoning is included.
- Studio uses a line-based storyboard. Posters use headline and footer. Film uses English narration and a separate SRT. Users must own their text. Agent profiles show the dry-run result before explicit activation.
- Full device parity, cross-device draft conflict resolution, account-level theme persistence, handset screen readers, watch testing and Arabic copy remain outstanding. Inspect actual screenshots and open issues in TEST-REPORT.md before release.
