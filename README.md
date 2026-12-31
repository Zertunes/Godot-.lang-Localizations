<p align="center"><img src="icon.svg" width="96" alt=""></p>

# LangForge

A friendly, offline editor for `.lang` files, made for people who love localizing. (The name is a placeholder.)

**Start:** open `langforge.html` in Chrome or Edge. Nothing to install, and your files stay on your computer.
Firefox works too, but it downloads files instead of saving them and can't remember recent projects.

## What it does
- Opens one file, a folder of languages, a language pack (folder or zip) or a folder of packs, images included.
- Compares any two languages, with all the others at hand.
- Tree of files, `# ---- categories ----` and key parts. Reorder, cut, copy, rename, color and add notes.
- Focus mode (Tab), review marks, suggestions from text you already translated, find and replace.
- `{placeholders}` with chips, warnings and a preview.
- Project colors, glossary, placeholders and font, saved in `lang-project.json` beside your files.
- Imports and exports Excel, CSV, TSV, JSON, PO; exports Godot translation CSV.
- Full undo history, and recovery of unsaved work after a crash.

Every shortcut is listed in **Settings > Shortcuts**.

## Folder layouts
    localization/English.lang                one file per language
    localization/English/text.lang           one folder per language (File > Convert to language folders)
    localization/English/images/title.png

## Godot
Add `godot/LanguageManager.gd` as an autoload named `LanguageManager`. It reads both layouts, plus community
packs in `user://localization`.

    label.text = LanguageManager.text("greeting", {"player": "Ana"})   # greeting=Hello {player}!
    logo.texture = LanguageManager.image("title.png")                  # current language's images folder

It emits `language_changed`. In exported builds, add `*.lang` to the export preset's non-resource filter.

## Develop
    src/core.js      file formats and checks (no UI)
    src/app/*.js     interface, joined in filename order
    python build.py  rebuilds langforge.html
    node --test test/core.test.js

## Next ideas
- Desktop app (Tauri) that opens `.lang` files on double-click
- Review status visible in the tree
- Machine translation suggestions (opt-in)
- Screenshots attached to strings, for context
