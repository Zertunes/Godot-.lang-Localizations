# Godot .lang Localizations

![Screenshot of the phyton app](https://)

## New file type to keep track of locales

**Godot .lang Localizations is a way to have custom localization files for your game,
also good if you want community translations, or be organized with translations!**
This repository comes with a test Godot Engine project with a simple implementation,
and with a python app that will help you make .lang files!

## Why use this?

Godot games are already easy to translate using .csv, **but it comes with downsides**.

- It can become unorganized and cluttered with lots of languages for your game and
strings/text that will happear on UI, Menus, Items, etc... This goes on and on.
**Using .lang files comes with a easy way to organize translations into categories.**

- Using .lang files lets you have one file per language, and lets the game load
them. You can make the game load .lang files not only from `res://` but also
from `user://` (Within the game or even on appdata)! **This is great for modding
languages in, just make a .lang file and have it in-game!**

- It allows you to compare a language to another language easily.
**Just select language 1 and language 2 and get to translating!**