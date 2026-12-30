extends OptionButton

var last_hovered_index: int = -1  # Store the last hovered index
var popup: PopupMenu

# This function will update the UI elements when the language changes
func _ready():
	# Ensure we found the LanguageManager node
	if LanguageManager:
		# Clear previous items
		clear()

		# Add all available languages to the OptionButton
		for language_info in LanguageManager.languages.values():
			add_item(language_info["name"])  # Add language names as options
			set_item_tooltip(get_item_count() - 1, "By " + language_info["translator"])  # Set tooltip

		# Set the current selected language
		var current_locale = TranslationServer.get_locale()  # Get current locale
		var selected_index = -1
		
		# Search for the matching language name in the OptionButton list
		# This first one is to find specific locale (ex. en_US)
		#for i in range(get_item_count()):
			#for language_info in LanguageManager.languages.values():
				#if language_info["name"] == get_item_text(i):
					#if language_info["locale"] == current_locale:
						#selected_index = i
						#break
		# If there is no perfect match, then it looks for only the language (ex. en) [BUT ONLY IF THERE WAS NO PERFECT MATCH AFTER LOOKING AT EVERY LANGUAGE] (The code is commented because I prefer on having one language per many regions other than many regions (ex. pt other than pt_PT and pt_BR))
		if selected_index == -1:
			for i in range(get_item_count()):
				for language_info in LanguageManager.languages.values():
					if language_info["name"] == get_item_text(i):
						if language_info["locale"] == current_locale.split("_")[0].strip_edges():
							selected_index = i
							break
		select(selected_index)  # Set the selected language
		
		# Get the PopupMenu and track input manually
		popup = get_popup()
		if popup:
			popup.mouse_entered.connect(_on_popup_opened)  # Detect when menu opens
	
# This function will be called when an option is selected from the OptionButton
func _on_item_selected(index: int) -> void:
	if LanguageManager:
		var selected_language_name = get_item_text(index)  # Get selected language name
		for language_info in LanguageManager.languages.values():
			if language_info["name"] == selected_language_name:
				LanguageManager.change_language(language_info["locale"])  # Change the language
				break

func _on_popup_opened():
	popup.set_process_unhandled_input(false)  # Enable manual tracking of input

func _unhandled_input(event):
	if popup.visible:
		print("a")
	if popup and popup.visible and event is InputEventMouseMotion:
		var local_mouse_pos = popup.get_local_mouse_position()
		
		for i in range(popup.get_item_count()):
			var rect = popup.get_item_rect(i)  # Get the item's rectangle area
			
			if rect.has_point(local_mouse_pos):  # Check if mouse is inside
				if i != last_hovered_index:  # Only update if different item
					last_hovered_index = i
					var tooltip_text = get_item_tooltip(i)
					popup.set_item_tooltip(i, tooltip_text)  # Update tooltip
				break
