# Draft

A calm, fast writing app on top of an Obsidian-compatible Markdown vault. Every note is a plain `.md` file in a folder you choose, so the same folder opens in Obsidian. (Formerly “Quire”.)

![Draft's home screen](docs/images/home.png)

Built with Electron, React and Vite, for Apple silicon Macs.

## Run

```bash
npm install
npm start          # build and launch
npm run dev        # live-reload development
npm run app        # package, sign and (re)install /Applications/Draft.app
npm run icon       # re-render build/icon.png and icon.icns from scripts/icon.html
```

The app is ad-hoc signed (no Apple developer certificate), which is all macOS needs to run an app built on this Mac.

Try it against a throwaway vault and settings folder (an empty vault gets example notes):

```bash
npm run build && DRAFT_USER_DATA=/tmp/draft-ud DRAFT_VAULT=~/Desktop/draft-test npx electron .
```

## How it's laid out

- **Sidebar** (⌘\\): vault switcher, *Jump to…*, Home, recently opened notes, and the file tree (drag notes onto folders to move them, double-click to rename, right-click for more).
- **Editor**: one centred column, serif text, title is the file name. Select text for a small format bar; Markdown shortcuts work as you type.
- **Side panel** (⌘⌥\\): Outline, Links, History and Text. Comments, Alternate versions, Writing stats, Find, Properties and Export are under “More”.
- **Focus mode** (⌘⇧F, Esc to leave): full screen with nothing but the text. Choose the backdrop in Settings: *Page* (a sheet over a quieter background, like Word), *Plain*, or *Dark room* (soft text on black in any theme). Move the pointer to the top edge for a small bar with an optional word or time goal (shown as a hairline along the bottom), paragraph dimming and typewriter scrolling.

## Moving fast

| | |
| --- | --- |
| Jump to a note (recent first, type a new title to create) | ⌘O or ⌘K |
| Switch vault (opens where you left off; ↵ flips to the last one) | ⌘⇧O |
| Commands | ⌘P |
| New note | ⌘N |
| Pick result 1–9 in any switcher | ⌘1–9 |
| Back / forward | ⌘[ ⌘] |
| Light / dark | ⌘⇧L |

Draft reopens the last vault at the last note you had open, and each vault remembers its own last note and recents.

## Where things live

| What | Where |
| --- | --- |
| Notes | `<vault>/**/*.md`, unchanged Markdown |
| Alternate versions | `<vault>/.draft/drafts/<note>/<name>.md` (real Markdown files) |
| Version history | `<vault>/.draft/history/<note>.json` |
| Comments, per-note font/size | `<vault>/.draft/meta/<note>.json` |
| Images you paste | `<vault>/attachments/`, embedded as `![[…]]` |
| App settings | `~/Library/Application Support/Draft/config.json` |

Obsidian ignores dot-folders, so `.draft` never shows up there. A vault's old `.quire` folder is renamed to `.draft` the first time Draft opens it, and Quire's settings are carried over on first launch.

## Markdown fidelity

- **Opening a note never writes it.** Saves only happen after you change something.
- **Saves are surgical.** Every block you didn't touch keeps its exact original text; only edited blocks are re-serialised.
- **Obsidian syntax is kept as text** and styled live: wikilinks, embeds, callouts, tags, `==highlights==`, `%%comments%%`, footnotes and math.
