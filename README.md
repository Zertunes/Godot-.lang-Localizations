# LangForge

An offline editor for .lang files. Open `langforge.html` in Chrome, Edge or Firefox. No install.

## Use
- Start screen or **File**: one .lang file, a folder of .lang files, one language pack (folder or zip),
  or a folder of several packs (zips inside it are opened too). Tables: Excel, CSV, TSV, JSON, PO.
- **Tree**: arrows move, **Ctrl+Up/Down** reorders, right-click for cut, copy, paste, rename, color, delete.
  Bold entries are files and `# ---- Category ----` lines.
- **Tab**: focus on one string. **Enter**: next. **Shift+Enter**: insert `\n`.
- **Save** (Ctrl+S): Chrome and Edge write back to your files (and zips) after asking. Otherwise it downloads.
- Untouched lines are kept byte for byte. Comments are `#` lines above a key.
- Unsaved work is kept for recovery after a crash or closed tab. It is a safety net, not a backup.

## Develop
    src/core.js      file formats and checks (no UI)
    src/app.js       interface
    python build.py  rebuilds langforge.html
    node --test test/core.test.js

## Next ideas
- Recent projects list
- Translation memory: suggest text already translated elsewhere
- Find and replace
- Review status per string (draft, reviewed)
- Desktop app (Tauri) with .lang file association
- Preview with the pack's bitmap font
