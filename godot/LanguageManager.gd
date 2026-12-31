extends Node
## Autoload. Loads both layouts:
##   localization/English.lang                    (one file per language)
##   localization/English/text.lang + images/...  (one folder per language)
## Folders in user://localization are community packs and override the game's.

signal language_changed(locale: String)

@export var languages_folder_path: String = "res://localization"
@export var public_languages_folder_path: String = "user://localization"

## locale -> { name, locale, translator, folder }
var languages: Dictionary = {}
var _translations: Dictionary = {}

func _ready() -> void:
	load_languages(languages_folder_path)
	load_languages(public_languages_folder_path)

func load_languages(root: String) -> void:
	var dir := DirAccess.open(root)
	if dir == null:
		return
	for file in dir.get_files():
		if file.ends_with(".lang"):
			_add_language(file.get_basename(), PackedStringArray([root.path_join(file)]), "")
	for folder in dir.get_directories():
		var files := _lang_files(root.path_join(folder))
		if not files.is_empty():
			_add_language(folder, files, root.path_join(folder))

func _lang_files(path: String) -> PackedStringArray:
	var out := PackedStringArray()
	var dir := DirAccess.open(path)
	if dir == null:
		return out
	for file in dir.get_files():
		if file.ends_with(".lang"):
			out.append(path.path_join(file))
	for folder in dir.get_directories():
		out.append_array(_lang_files(path.path_join(folder)))
	return out

## Reads "key=value" lines. Only the first "=" splits, "#" starts a comment, \n is a line break.
func parse_lang(text: String) -> Dictionary:
	var out := {}
	for line in text.trim_prefix("\ufeff").split("\n"):
		line = line.trim_suffix("\r")
		var at := line.find("=")
		if at < 1 or line.strip_edges().begins_with("#"):
			continue
		out[line.substr(0, at).strip_edges()] = line.substr(at + 1).replace("\\n", "\n")
	return out

func _add_language(fallback_name: String, files: PackedStringArray, folder: String) -> void:
	var strings := {}
	for path in files:
		strings.merge(parse_lang(FileAccess.get_file_as_string(path)), true)
	if strings.is_empty():
		return
	var locale: String = strings.get("locale", fallback_name).strip_edges()
	var translation: Translation = _translations.get(locale)
	if translation == null:
		translation = Translation.new()
		translation.locale = locale
	for key in strings:
		if strings[key] != "":
			translation.add_message(key, strings[key])
	if not _translations.has(locale):
		_translations[locale] = translation
		TranslationServer.add_translation(translation)
	languages[locale] = {
		"name": strings.get("language", fallback_name).strip_edges(),
		"locale": locale,
		"translator": strings.get("translator", "").strip_edges(),
		"folder": folder,
	}

func change_language(locale: String) -> void:
	TranslationServer.set_locale(locale)
	language_changed.emit(locale)

## Text with placeholders: text("greeting", {"player": "Ana", "coins": 5})
## for "greeting=Hi {player}, you have {coins} coins!"
func text(key: String, values: Dictionary = {}) -> String:
	return str(TranslationServer.translate(key)).format(values)

## Localised image: images/<name> in the current language's folder, or null.
func image(image_name: String) -> Texture2D:
	var info: Dictionary = languages.get(TranslationServer.get_locale(), {})
	if info.is_empty() or info["folder"] == "":
		return null
	var path: String = info["folder"].path_join("images").path_join(image_name)
	if path.begins_with("res://"):
		return load(path) if ResourceLoader.exists(path) else null
	if not FileAccess.file_exists(path):
		return null
	var picture := Image.load_from_file(path)
	return ImageTexture.create_from_image(picture) if picture else null
