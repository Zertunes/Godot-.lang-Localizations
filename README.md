# 🌐 Godot .lang Localizations
# THIS REPOSITORY IS A WIP RIGHT NOW

[![Godot 4.3](https://img.shields.io/badge/Godot-4.3-blue?logo=godot-engine&logoColor=white)](https://godotengine.org/)
[![Python 3.x](https://img.shields.io/badge/Python-3.x-yellow?logo=python&logoColor=white)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> A new way to manage localizations for your Godot games — organized, moddable, and translator-friendly.

![Screenshot of the Python App](https://)

---

## 📦 Overview

**Godot .lang Localizations** introduces a clean and modular format for localizing your Godot projects using `.lang` files. It’s perfect for developers and translators who want better structure, and for games that support **community-driven translations** or **modded language packs**.

This repo includes:
- ✅ A test Godot 4.3 project demonstrating `.lang` usage.
- 🐍 A full-featured **Python/Tkinter GUI app** to create and manage `.lang` files visually.

---

## ✨ Features

- 🗂️ **Organized translations** by category (UI, Items, Dialogue, etc).
- 🗃️ One `.lang` file per language (e.g., `English.lang`, `Portuguese.lang`, `German.lang`).
- 🔄 Easily compare and translate between two languages.
- 💾 Save/load `.lang`, `.csv`, and `.xlsx` files.
- 🧩 Supports loading translations from `res://` or `user://` — ideal for mods.
- 🧠 Undo/redo, clipboard, find/replace, and drag-and-drop tree management.
- 🕹️ Keybinds and recent project loading for fast editing.

---

## 🚀 Getting Started

1. Clone this repository:
   ```bash
   git clone https://github.com/Zertunes/Godot-.lang-Localizations.git
   cd Godot-.lang-Localizations
   ```

2. Launch the Python GUI tool:

   ```bash
   python language.py
   ```
3. Open the Godot project to see `.lang` integration in action.
4. Start translating and organizing your game!

---

## 📂 File Structure

```
/
├── language.py              # Main Python GUI tool
├── open.bat                 # Opens the Phyton GUI tool for you
└┬─ language-handler/        # Sample Godot project using .lang files
 ├── localization/           # Sample language files (English.lang, Portuguese.lang, etc...)
 ├── LanguageManager.gd      # Global script that takes care of the translations
 ├── option_button.gd        # Script for a button that lets you select the loaded languages
 ├── node_2d.gd              # This is the project's main test screen
 └── project.godot           # This is the Godot's project file

You can delete README.md, .gitattributes and .gitignore if you wish.
```

---

## 🧾 Sample `.lang` File Format

```language
# --------   UI   ---------
menu.play=Play
menu.quit=Quit

# --------   Items   ---------
item.sword=Sword
item.potion=Healing Potion
```

---

## 🖼 Screenshot

![App Screenshot](https://)

---

## 🤝 Contributing

If you’d like to help:

* 🐛 Report bugs or suggest improvements
* 👨‍💻 Fork and contribute to the Python tool or Godot integration

---

## 🤝 Contributing

Future wanted features for the python app:

* Google Translate, DeepL and OpenAI integration
* More ways to open other file types
* Color types
* Show unstrigged string translations


---

Made with love 💙

There is no need to credit but it would be much appreciated if so, thanks from the bottom of my heart <3

Thank you if you use this for your games or projects, doesn't need to be only Godot, this tool is free to use!