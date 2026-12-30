# LangForge

An offline editor for .lang files. Open `langforge.html` in Chrome, Edge or Firefox. No install.

## Use
- **Open files**: one or more .lang, .zip or .csv. Several zips open as several languages.
- **Open folder**: a whole language pack, or the folder holding all packs (to compare languages).
- **Save** (Ctrl+S): Chrome and Edge write back to your files after asking. Otherwise, and for zips, it downloads.
- **Enter**: next string. **Shift+Enter**: insert `\n`. **Ctrl+Z / Ctrl+Y**: undo / redo.
- Untouched lines are kept byte for byte. Comments are `#` lines above a key.
- Colors and glossary are stored in the browser. "Export settings file" makes a `langforge.json` to share;
  keep it in the project folder and it loads with the folder.
- Unsaved work is kept for recovery after a crash or closed tab. It is a safety net, not a backup.

## Develop
    src/core.js      file formats and checks (no UI)
    src/app.js       interface
    python build.py  rebuilds langforge.html
    node --test test/core.test.js

## Next ideas
- XLSX import and export
- Translation memory: suggest text already translated elsewhere
- Find and replace
- Review status per string (draft, reviewed)
- Desktop app (Tauri) with .lang file association
- Preview with the pack's bitmap font
