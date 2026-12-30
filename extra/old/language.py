import os
import tkinter as tk
from tkinter import filedialog, scrolledtext, ttk
from collections import defaultdict
from tkinter import messagebox


# ==== [ CLASS INITIALIZATION 🧱 ] ====
# Sets up the main UI layout, variables, and binds hotkeys. Called once at start.

class LangFileViewer:
    def __init__(self, root):
        self.root = root
        self.root.title("Lang File Manager")
        self.lang_data = {}  # Store parsed language data
        
        # Load recent projects
        self.recent_projects = self.load_recent_projects()
        
        # Create menu bar
        self.create_menu_bar()
        
        # Create status bar
        self.status_var = tk.StringVar()
        self.status_bar = ttk.Label(root, textvariable=self.status_var, relief=tk.SUNKEN, anchor=tk.W)
        self.status_bar.pack(side=tk.BOTTOM, fill=tk.X)
        
        # Create main frames
        self.left_frame = ttk.Frame(root)
        self.left_frame.pack(side=tk.LEFT, fill=tk.BOTH, expand=True, padx=5, pady=5)
        
        self.right_frame = ttk.Frame(root)
        self.right_frame.pack(side=tk.LEFT, fill=tk.BOTH, expand=True, padx=5, pady=5)
        
        # Add message frame
        self.message_frame = ttk.Frame(self.root)
        self.message_label = ttk.Label(self.message_frame, text="Please select a folder to proceed.", font=("Arial", 20, "bold"))
        self.message_label.pack(pady=(180, 0))
        self.message_label2 = ttk.Label(self.message_frame, text='If you desire to select another import type, go to the "File" header at the top left and select "Import".', font=("Arial", 10))
        self.message_label2.pack(pady=15)

        self.select_folder_button = ttk.Button(self.message_frame, text="Select Folder (Files)", command=self.load_folder)
        self.select_folder_button.pack(pady=5)

        # Initially hide the message frame
        self.message_frame.pack_forget()

        # Setup UI components
        self.setup_language_selection()
        self.setup_category_view()
        self.setup_editor()

        # Add clipboard storage
        self.clipboard = None
        self.clipboard_is_cut = False

        # Add undo/redo stacks
        self.undo_stack = []
        self.redo_stack = []
        self.load_undo_history()  # Load history on startup

        # Load key binds
        self.keybinds()
        
        # Load last state instead of just folder
        self.load_last_state()

        self.update_hud_visibility()
        
        # Bind window close event
        self.root.protocol("WM_DELETE_WINDOW", self.on_closing)

        selected = self.category_tree.selection()
        if not selected:
            self.hide_key = True
            self.hide_editor()
            return


# ==== [ UI SETUP 🎨 ] ====
# Contains methods to build UI frames like the category tree, language selector, and editor.

    def create_menu_bar(self):
        menubar = tk.Menu(self.root)
        self.root.config(menu=menubar)
        
        # File menu
        file_menu = tk.Menu(menubar, tearoff=0)
        menubar.add_cascade(label="File", menu=file_menu)
        
        # Import submenu
        import_menu = tk.Menu(file_menu, tearoff=0)
        import_menu.add_command(label="Load Files (Folder)", accelerator="Ctrl+T", command=self.load_folder)
        import_menu.add_command(label="Load Folders", command=self.load_folders)
        import_menu.add_command(label="Load CSV", command=self.load_csv)
        import_menu.add_command(label="Load XLSX", command=self.load_xlsx)
        file_menu.add_cascade(label="Import", menu=import_menu)
        
        # Export submenu
        export_menu = tk.Menu(file_menu, tearoff=0)
        export_menu.add_command(label="Export Files (Folder)", command=self.export_folder)
        export_menu.add_command(label="Export Folders", command=self.export_folders)
        export_menu.add_command(label="Export CSV", command=self.export_csv)
        export_menu.add_command(label="Export XLSX", command=self.export_xlsx)
        file_menu.add_cascade(label="Export", menu=export_menu)
        
        file_menu.add_separator()
        file_menu.add_command(label="Save", accelerator="Ctrl+S", command=self.save_changes)
        file_menu.add_command(label="Refresh", accelerator="Ctrl+R", command=self.refresh_folder)

        # Initialize recent_menu
        file_menu.add_separator()
        self.recent_menu = tk.Menu(file_menu, tearoff=0)
        file_menu.add_cascade(label="Recent", menu=self.recent_menu)
        self.update_recent_projects_menu()

        file_menu.add_separator()
        file_menu.add_command(label="Reset Application...", command=self.reset_application)
        
        

        # Edit menu
        edit_menu = tk.Menu(menubar, tearoff=0)
        menubar.add_cascade(label="Edit", menu=edit_menu)
        edit_menu.add_command(label="Undo", accelerator="Ctrl+Z", command=self.undo)
        edit_menu.add_command(label="Redo", accelerator="Ctrl+Y", command=self.redo)
        edit_menu.add_separator()
        edit_menu.add_command(label="Cut", accelerator="Ctrl+X", command=self.cut_selected)
        edit_menu.add_command(label="Copy", accelerator="Ctrl+C", command=self.copy_selected)
        edit_menu.add_command(label="Paste", accelerator="Ctrl+V", command=self.paste_clipboard)
        edit_menu.add_command(label="Delete", accelerator="Del", command=self.delete_selected)
        edit_menu.add_separator()
        edit_menu.add_command(label="Rename", accelerator="Ctrl+N", command=self.show_rename_dialog)
        edit_menu.add_command(label="Find...", accelerator="Ctrl+F", command=self.show_find_dialog)
        edit_menu.add_command(label="Edit History", accelerator="Ctrl+H", command=self.open_history_window)
        edit_menu.add_separator()
        edit_menu.add_command(label="Add Category", command=self.add_category)
        edit_menu.add_command(label="Add Value", command=self.add_value)
        
        # Help menu
        # help_menu = tk.Menu(menubar, tearoff=0)
        # menubar.add_cascade(label="Help", menu=help_menu)
        # help_menu.add_command(label="Keyboard Shortcuts", command=self.show_shortcuts)

#     def show_shortcuts(self):
#         shortcuts = """
# Keyboard Shortcuts:
# ------------------
# Ctrl+S: Save changes
# Ctrl+F: Find
# Del: Delete selected item
#         """
#         messagebox.showinfo("Keyboard Shortcuts", shortcuts)

    def setup_language_selection(self): # Language dropdowns
        # Language selection frame
        lang_frame = ttk.LabelFrame(self.left_frame, text="Languages")
        lang_frame.pack(fill=tk.X, pady=5)
        
        # Comboboxes for language selection
        self.lang1_var = tk.StringVar()
        self.lang2_var = tk.StringVar()
        
        self.lang_label1 = ttk.Label(lang_frame, text="Language 1:")
        self.lang_label1.pack(side=tk.LEFT, padx=5)
        self.lang1_combo = ttk.Combobox(lang_frame, textvariable=self.lang1_var)
        self.lang1_combo.pack(side=tk.LEFT, padx=5)
        
        self.lang_label2 = ttk.Label(lang_frame, text="Language 2:")
        self.lang_label2.pack(side=tk.LEFT, padx=5)
        self.lang2_combo = ttk.Combobox(lang_frame, textvariable=self.lang2_var)
        self.lang2_combo.pack(side=tk.LEFT, padx=5)
        
        # Bind selection events
        self.lang1_combo.bind('<<ComboboxSelected>>', self.on_language_select)
        self.lang2_combo.bind('<<ComboboxSelected>>', self.on_language_select)

    def setup_category_view(self): # Category + value treeview and buttons
        # Category selection frame with buttons
        cat_frame = ttk.LabelFrame(self.left_frame, text="Categories")
        cat_frame.pack(fill=tk.BOTH, expand=True, pady=5)
        
        # Add buttons frame
        btn_frame = ttk.Frame(cat_frame)
        btn_frame.pack(fill=tk.X, pady=5)
        
        # Add category and value buttons
        add_cat_btn = ttk.Button(btn_frame, text="Add Category", command=self.add_category)
        add_cat_btn.pack(side=tk.LEFT, padx=5)
        
        add_val_btn = ttk.Button(btn_frame, text="Add Value", command=self.add_value)
        add_val_btn.pack(side=tk.LEFT, padx=5)

        # Add delete button
        del_btn = ttk.Button(btn_frame, text="Delete", command=self.delete_selected)
        del_btn.pack(side=tk.LEFT, padx=5)

        # find_btn = ttk.Button(btn_frame, text="Find", command=self.show_find_dialog)
        # find_btn.pack(side=tk.LEFT, padx=5)

        # Add refresh button
        # refresh_btn = ttk.Button(btn_frame, text="Refresh", command=self.refresh_folder)
        # refresh_btn.pack(side=tk.LEFT, padx=5)

        # Save button
        # save_btn = ttk.Button(btn_frame, text="Save Changes", command=self.save_changes)
        # save_btn.pack(side=tk.LEFT, padx=5)

        # select_folder_btn = ttk.Button(btn_frame, text="Select Folder", command=self.load_folder)
        # select_folder_btn.pack(side=tk.LEFT, padx=5)
        
        # Treeview with scrollbar
        tree_frame = ttk.Frame(cat_frame)
        tree_frame.pack(fill=tk.BOTH, expand=True)
        
        # Create the tree first
        self.category_tree = ttk.Treeview(tree_frame, selectmode='browse')
        scrollbar = ttk.Scrollbar(tree_frame, orient="vertical", command=self.category_tree.yview)
        self.category_tree.configure(yscrollcommand=scrollbar.set)
        
        self.category_tree.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)
        
        # Initialize drag data
        self.drag_data = {"item": None, "initial_index": None}
        
        # Bind events
        self.category_tree.bind('<<TreeviewSelect>>', self.on_category_select)
        self.category_tree.bind('<Button-1>', self.on_tree_click)
        self.category_tree.bind('<B1-Motion>', self.on_tree_drag)
        self.category_tree.bind('<ButtonRelease-1>', self.on_tree_release)

    def setup_editor(self): # The right-side editor pane
        # Editor frame
        editor_frame = ttk.LabelFrame(self.right_frame, text="Editor")
        editor_frame.pack(fill=tk.BOTH, expand=True, pady=5)
        
        # Key entry
        key_frame = ttk.Frame(editor_frame)
        key_frame.pack(fill=tk.X, pady=5)

        self.key_text =  ttk.Label(key_frame, text="Key:")
        self.key_text.pack(side=tk.LEFT, padx=5)
        self.key_entry = ttk.Entry(key_frame)
        self.key_entry.pack(side=tk.LEFT, fill=tk.X, expand=True, padx=5)
        
        # Value entries with labels
        self.value1_label1 = ttk.Label(editor_frame, text="Language 1:")
        self.value1_label1.pack(anchor='w', padx=5)
        self.value1_text = scrolledtext.ScrolledText(editor_frame, height=5, undo=True)  # Enable undo
        self.value1_text.pack(fill=tk.BOTH, expand=True, pady=5)

        self.value1_label2 = ttk.Label(editor_frame, text="Language 2:")
        self.value1_label2.pack(anchor='w', padx=5)
        self.value2_text = scrolledtext.ScrolledText(editor_frame, height=5, undo=True)  # Enable undo
        self.value2_text.pack(fill=tk.BOTH, expand=True, pady=5)
        
        # Bind text change events
        self.value1_text.bind('<<Modified>>', self.on_text_modified)
        self.value2_text.bind('<<Modified>>', self.on_text_modified)
    
        # Bind undo/redo for text areas
        self.value1_text.bind('<Control-z>', lambda e: self.value1_text.edit_undo())
        self.value1_text.bind('<Control-y>', lambda e: self.value1_text.edit_redo())

        self.value2_text.bind('<Control-z>', lambda e: self.value2_text.edit_undo())
        self.value2_text.bind('<Control-y>', lambda e: self.value2_text.edit_redo())
    
    def update_hud_visibility(self): # Hides/shows UI based on folder state
        if hasattr(self, 'folder_path') and self.folder_path and not self.blank_folder_path:
            # Show the main HUD
            self.left_frame.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
            self.right_frame.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
            self.message_frame.pack_forget()  # Hide the message frame
        else:
            # Hide the main HUD
            self.left_frame.pack_forget()
            self.right_frame.pack_forget()
            self.message_frame.pack(fill=tk.BOTH, expand=True)  # Show the message frame


# ==== [ FILE MANAGEMENT 📁 ] ====
# Loading, saving, refreshing language files.

    def load_folder(self, folder_path=None): # Opens and reads .lang files
        if folder_path is None:
            folder_path = filedialog.askdirectory()
        
        if folder_path:
            self.folder_path = folder_path
            
            # Clear existing language selections
            self.lang1_var.set('')
            self.lang2_var.set('')
            self.lang1_combo['values'] = []
            self.lang2_combo['values'] = []
            
            # Get all .lang files
            lang_files = [f for f in os.listdir(folder_path) if f.endswith(".lang")]
            
            # Update language selection dropdowns
            self.lang1_combo['values'] = lang_files
            self.lang2_combo['values'] = lang_files

            # Check if no .lang files are found
            if not lang_files or lang_files == []:
                # No .lang files found, show appropriate message
                if folder_path:
                    self.message_label.config(text="The selected folder has no files to read.")
                
                self.blank_folder_path = True
                self.folder_path = None
                self.update_hud_visibility()  # Show the message frame
                return
            
            self.blank_folder_path = False
            # Set default languages (first two files) if not loading last state
            if not hasattr(self, '_loading_last_state') or not self._loading_last_state:
                if len(lang_files) > 0:
                    self.lang1_var.set(lang_files[0])
                if len(lang_files) > 1:
                    self.lang2_var.set(lang_files[1])

            self.on_language_select()
            
            # Parse all language files
            self.lang_data = {}
            all_categories = set()
            all_values = defaultdict(set)
            
            # First pass: collect all categories and values in order of appearance
            ordered_categories = []
            ordered_values = defaultdict(list)
            
            for lang_file in lang_files:
                file_path = os.path.join(folder_path, lang_file)
                self.lang_data[lang_file] = self.parse_lang_file(file_path)
                
                # Collect categories and values while preserving order
                for category in self.lang_data[lang_file]:
                    if category not in all_categories:
                        all_categories.add(category)
                        ordered_categories.append(category)
                    for value in self.lang_data[lang_file][category]:
                        if value not in all_values[category]:
                            all_values[category].add(value)
                            ordered_values[category].append(value)
            
            # Second pass: ensure all files have all categories and values
            for lang_file in self.lang_data:
                # Add missing categories
                for category in all_categories:
                    if category not in self.lang_data[lang_file]:
                        self.lang_data[lang_file][category] = {}
                    
                    # Add missing values with empty translations
                    for value in all_values[category]:
                        if value not in self.lang_data[lang_file][category]:
                            self.lang_data[lang_file][category][value] = ""
            
            # Initialize order tracking using the preserved order
            self._category_order = ordered_categories
            self._value_order = {cat: ordered_values[cat] for cat in ordered_categories}
            
            # Save the unified structure back to files
            self.save_all_files()
            
            self.clear_editor()
            self.update_category_tree(preserve_order=True)
            
            # After loading the folder, update HUD visibility
            self.update_hud_visibility()

            # Update recent projects
            self.update_recent_projects(folder_path)
        else:
            self.message_label.config(text="You need to select a folder to proceed.")
            self.folder_path = None  # Reset folder path if no folder is selected
            self.update_hud_visibility()  # Update visibility to show the message frame
        
    def load_folders(self):
        # Placeholder for loading from ZIP files
        zip_path = filedialog.askopenfilename(filetypes=[("ZIP files", "*.zip")])
        if zip_path:
            # Implement logic to load from ZIP
            pass

    def load_csv(self):
        # Placeholder for loading from CSV files
        csv_path = filedialog.askopenfilename(filetypes=[("CSV files", "*.csv")])
        if csv_path:
            # Implement logic to load from CSV
            pass

    def load_xlsx(self):
        # Placeholder for loading from XLSX files
        xlsx_path = filedialog.askopenfilename(filetypes=[("Excel files", "*.xlsx")])
        if xlsx_path:
            # Implement logic to load from XLSX
            pass
    
    def export_folder(self):
        # Implement logic to export to folders
        pass

    def export_folders(self):
        # Implement logic to export to ZIP
        pass

    def export_csv(self):
        # Placeholder for exporting to CSV
        export_path = filedialog.asksaveasfilename(defaultextension=".csv", filetypes=[("CSV files", "*.csv")])
        if export_path:
            # Implement logic to export to CSV
            pass

    def export_xlsx(self):
        # Placeholder for exporting to XLSX
        export_path = filedialog.asksaveasfilename(defaultextension=".xlsx", filetypes=[("Excel files", "*.xlsx")])
        if export_path:
            # Implement logic to export to XLSX
            pass
    
    def save_all_files(self): # Saves data to disk
        folder_path = os.path.dirname(os.path.join(self.folder_path, next(iter(self.lang_data))))
        
        for lang_file, data in self.lang_data.items():
            file_path = os.path.join(folder_path, lang_file)
            with open(file_path, 'w', encoding='utf-8') as f:
                for category in self._category_order:  # Use ordered categories
                    if category in data:
                        f.write(f"# --------   {category}   ---------\n")
                        for value in self._value_order[category]:  # Use ordered values
                            if value in data[category]:
                                f.write(f"{value}={data[category][value]}\n")
                        f.write("\n\n")
    
    def parse_lang_file(self, file_path): # [If present, handles file parsing]
        data = defaultdict(dict)
        current_category = ""
        
        with open(file_path, 'r', encoding='utf-8') as file:
            for line in file:
                line = line.strip()
                if line.startswith('# --------'):
                    current_category = line.strip('# -').strip()
                elif '=' in line and not line.startswith('#'):
                    key, value = line.split('=', 1)
                    data[current_category][key] = value
        
        return dict(data)
    
    def refresh_folder(self): # Reloads current folder and UI
        """Refresh the current folder"""
        if hasattr(self, 'folder_path') and self.folder_path:
            # Store expanded categories before refresh
            expanded_categories = []
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id, 'open'):
                    expanded_categories.append(self.category_tree.item(cat_id)['text'])
            
            # Store current selection
            selected = self.category_tree.selection()
            selected_path = None
            if selected:
                item_id = selected[0]
                item_text = self.category_tree.item(item_id)['text']
                parent_id = self.category_tree.parent(item_id)
                if parent_id:
                    parent_text = self.category_tree.item(parent_id)['text']
                    selected_path = f"{parent_text}/{item_text}"
                else:
                    selected_path = item_text

            # Store current language selections
            current_lang1 = self.lang1_var.get()
            current_lang2 = self.lang2_var.get()

            # Store current editor content
            current_key = self.key_entry.get()
            current_value1 = self.value1_text.get('1.0', tk.END).strip()
            current_value2 = self.value2_text.get('1.0', tk.END).strip()

            # Get all .lang files
            lang_files = [f for f in os.listdir(self.folder_path) if f.endswith(".lang")]
            
            # Update language selection dropdowns while preserving current selections
            self.lang1_combo['values'] = lang_files
            self.lang2_combo['values'] = lang_files
            
            if not lang_files or lang_files == []:
                # No .lang files found, show appropriate message
                if self.folder_path:
                    self.message_label.config(text="The selected folder has no files to read.")
                
                self.blank_folder_path = True
                self.folder_path = None
                self.update_hud_visibility()  # Show the message frame
                return

            # Restore language selections if they still exist
            if current_lang1 in lang_files:
                self.lang1_var.set(current_lang1)
            if current_lang2 in lang_files:
                self.lang2_var.set(current_lang2)

            # Parse all language files
            self.lang_data = {}
            for lang_file in lang_files:
                file_path = os.path.join(self.folder_path, lang_file)
                self.lang_data[lang_file] = self.parse_lang_file(file_path)

            # Update the tree
            self.update_category_tree(preserve_order=True)

            # Restore expanded categories
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id)['text'] in expanded_categories:
                    self.category_tree.item(cat_id, open=True)

            # Restore selection
            if selected_path:
                self.restore_selection(selected_path)

                # Restore editor content if selection was restored
                if self.category_tree.selection():
                    self.key_entry.delete(0, tk.END)
                    self.key_entry.insert(0, current_key)
                    
                    self.value1_text.delete('1.0', tk.END)
                    self.value1_text.insert('1.0', current_value1)
                    
                    self.value2_text.delete('1.0', tk.END)
                    self.value2_text.insert('1.0', current_value2)

            self.status_var.set("Folder refreshed successfully")


# ==== [ APP STATE MANAGEMENT 🧠 ] ====
# Saves and restores app state, including UI positions and selected items.

    def save_last_state(self):
        """Save the current state to config file"""
        # Get window state and geometry
        window_state = 'zoomed' if self.root.state() == 'zoomed' else 'normal'
        geometry = self.root.geometry() if window_state == 'normal' else ''
        
        config = {
            'folder_path': getattr(self, 'folder_path', ''),
            'lang1': self.lang1_var.get(),
            'lang2': self.lang2_var.get(),
            'selected_item': '',
            'window_geometry': geometry,  # Only save geometry if not maximized
            'window_state': window_state  # Add window state
        }
        
        # Save currently selected item
        selected = self.category_tree.selection()
        if selected:
            item_id = selected[0]
            item_text = self.category_tree.item(item_id)['text']
            parent_id = self.category_tree.parent(item_id)
            if parent_id:
                parent_text = self.category_tree.item(parent_id)['text']
                config['selected_item'] = f"{parent_text}/{item_text}"
            else:
                config['selected_item'] = item_text

        config_path = os.path.join(os.path.dirname(__file__), 'config.txt')
        with open(config_path, 'w') as f:
            for key, value in config.items():
                f.write(f"{key}={value}\n")
    
    def load_last_state(self):
        """Load the last state from config file"""
        config_path = os.path.join(os.path.dirname(__file__), 'config.txt')
        if os.path.exists(config_path):
            config = {}
            with open(config_path, 'r') as f:
                for line in f:
                    if '=' in line:
                        key, value = line.strip().split('=', 1)
                        config[key] = value

            # First set the geometry if it's not going to be maximized
            if 'window_state' in config and config['window_state'] == 'normal':
                if 'window_geometry' in config:
                    self.root.geometry(config['window_geometry'])
            
            # Then set the window state
            if 'window_state' in config:
                if config['window_state'] == 'zoomed':
                    self.root.state('zoomed')
                else:
                    self.root.state('normal')

            # Set flag to prevent default language selection
            self._loading_last_state = True
            
            # Load folder if it exists
            if 'folder_path' in config and os.path.exists(config['folder_path']):
                self.folder_path = config['folder_path']
                self.load_folder(config['folder_path'])

                # Set languages
                if 'lang1' in config and config['lang1'] in self.lang1_combo['values']:
                    self.lang1_var.set(config['lang1'])
                    lang1 = self.lang1_var.get()
                    if lang1:
                        self.value1_label1.config(text=f"{lang1[:-5]}:")  # Remove the last 5 characters (".lang")
                    
                if 'lang2' in config and config['lang2'] in self.lang2_combo['values']:
                    self.lang2_var.set(config['lang2'])
                    lang2 = self.lang2_var.get()
                    if lang2:
                        self.value1_label2.config(text=f"{lang2[:-5]}:")  # Remove the last 5 characters (".lang")

                # Restore selection
                if 'selected_item' in config and config['selected_item']:
                    self.restore_selection(config['selected_item'])
            
            # Clear the flag
            self._loading_last_state = False
    
    def restore_selection(self, selection_path):
        """Restore the previously selected item"""
        if '/' in selection_path:  # It's a value
            category, value = selection_path.split('/')
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id)['text'] == category:
                    for val_id in self.category_tree.get_children(cat_id):
                        if self.category_tree.item(val_id)['text'] == value:
                            self.category_tree.selection_set(val_id)
                            self.category_tree.see(val_id)
                            return
        else:  # It's a category
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id)['text'] == selection_path:
                    self.category_tree.selection_set(cat_id)
                    self.category_tree.see(cat_id)
                    return
    
    def on_closing(self):
        """Handle window closing"""
        self.save_last_state()
        self.root.destroy()

# ==== [ RECENT PROJECTS 📂 ] ====
# Load and update recent project paths.

    def load_recent_projects(self):
        recent_path = os.path.join(os.path.dirname(__file__), 'recent.txt')
        if os.path.exists(recent_path):
            with open(recent_path, 'r') as f:
                return [line.strip() for line in f.readlines()]
        return []

    def save_recent_projects(self):
        recent_path = os.path.join(os.path.dirname(__file__), 'recent.txt')
        with open(recent_path, 'w') as f:
            for project in self.recent_projects:
                f.write(f"{project}\n")

    def update_recent_projects(self, project_path):
        # Update the list of recent projects
        if project_path not in self.recent_projects:
            self.recent_projects.insert(0, project_path)
            if len(self.recent_projects) > 10:  # Limit to 10 recent projects
                self.recent_projects.pop()
        
        # Save the updated list
        self.save_recent_projects()
        
        # Update the recent menu
        self.update_recent_projects_menu()

    def load_recent_project(self, project_path):
        # Logic to load a recent project
        if os.path.exists(project_path):
            self.load_folder(project_path)
            self.update_recent_projects(project_path)  # Only update if load is successful
        else:
            messagebox.showwarning("Warning", f"The project path '{project_path}' no longer exists.")   
    
    def update_recent_projects_menu(self):
        # Clear existing recent projects
        self.recent_menu.delete(0, tk.END)
        
        # Check if there are recent projects
        if self.recent_projects:
            for project in self.recent_projects:
                project_name = os.path.basename(project)
                self.recent_menu.add_command(label=project_name, command=lambda p=project: self.load_recent_project(p))
        else:
            # Add a disabled "Empty" option
            self.recent_menu.add_command(label="Empty", state=tk.DISABLED)

# ==== [ SHORTCUT BINDINGS ⌨️ ] ====
# Handles hotkey bindings for common commands.

    def keybinds(self):
        # Bind keyboard shortcuts
        for key in ('z', 'Z'):
            self.root.bind(f'<Control-{key}>', self.handle_undo)
        for key in ('y', 'Y'):
            self.root.bind(f'<Control-{key}>', self.handle_redo)
        
        for key in ('c', 'C'):
            self.root.bind(f'<Control-{key}>', self.handle_copy)
        for key in ('v', 'V'):
            self.root.bind(f'<Control-{key}>', self.handle_paste)
        for key in ('x', 'X'):
            self.root.bind(f'<Control-{key}>', self.handle_cut)
        
        self.root.bind('<Delete>', self.handle_delete)
        for key in ('s', 'S'):
            self.root.bind(f'<Control-{key}>', lambda e: self.save_changes())
        for key in ('f', 'F'):
            self.root.bind(f'<Control-{key}>', lambda e: self.show_find_dialog())
        for key in ('r', 'R'):
            self.root.bind(f'<Control-{key}>', lambda e: self.refresh_folder())
        for key in ('t', 'T'):
            self.root.bind(f'<Control-{key}>', lambda e: self.load_folder())
        for key in ('n', 'N'):
            self.root.bind(f'<Control-{key}>', lambda e: self.show_rename_dialog())
        for key in ('h', 'H'):
            self.root.bind(f'<Control-{key}>', lambda e: self.open_history_window())
        
        # Bind key combinations for adding category and value
        for key in ('c', 'C'):
            self.root.bind(f'<Control-Shift-{key}>', lambda e: self.add_category())
        for key in ('v', 'V'):
            self.root.bind(f'<Control-Shift-{key}>', lambda e: self.add_value())

    def handle_copy(self, event=None):
        if self.root.focus_get() not in [self.key_entry, self.value1_text, self.value2_text]:
            self.copy_selected()

    def handle_paste(self, event=None):
        if self.root.focus_get() not in [self.key_entry, self.value1_text, self.value2_text]:
            self.paste_clipboard()

    def handle_cut(self, event=None):
        if self.root.focus_get() not in [self.key_entry, self.value1_text, self.value2_text]:
            self.cut_selected()

    def handle_delete(self, event=None):
        if self.root.focus_get() not in [self.key_entry, self.value1_text, self.value2_text]:
            self.delete_selected()
    
    def handle_undo(self, event=None):
        if self.root.focus_get() not in [self.key_entry, self.value1_text, self.value2_text]:
            self.undo()

    def handle_redo(self, event=None):
        if self.root.focus_get() not in [self.key_entry, self.value1_text, self.value2_text]:
            self.redo()


# ==== [ UNDO/REDO SYSTEM 🕹️ ] ====
# Tracks user actions and lets them revert or redo.

    def add_to_undo_stack(self, operation):
        """Add an operation to the undo stack"""
        self.undo_stack.append(operation)
        self.redo_stack.clear()  # Clear redo stack when a new operation is performed
        self.save_undo_history()
        self.update_history_window()

    def undo(self, event=None):
        """Undo the last operation"""
        if not self.undo_stack:
            return
        
        operation = self.undo_stack.pop()
        
        # Store current state for redo
        inverse_operation = self.create_inverse_operation(operation)
        self.redo_stack.append(inverse_operation)
        
        # Apply the undo operation
        self.apply_operation(operation, is_undo=True)
        
        self.status_var.set("Undo successful")
        self.update_history_window()

    def redo(self, event=None):
        """Redo the last undone operation"""
        if not self.redo_stack:
            return
        
        operation = self.redo_stack.pop()
        
        # Store current state for undo
        inverse_operation = self.create_inverse_operation(operation)
        self.undo_stack.append(inverse_operation)
        
        # Apply the redo operation
        self.apply_operation(operation, is_undo=False)
        
        self.status_var.set("Redo successful")
        self.update_history_window()

    def create_inverse_operation(self, operation):
        """Create the inverse of an operation"""
        op_type = operation['type']
        inverse = {'type': op_type}
        
        if op_type == 'rename':
            inverse.update({
                'old_name': operation['new_name'],
                'new_name': operation['old_name'],
                'category': operation['category'],
                'is_category': operation['is_category']
            })
        elif op_type == 'delete':
            inverse.update({
                'type': 'add',
                'item_data': operation['item_data'],
                'is_category': operation['is_category'],
                'location': operation.get('location')
            })
        elif op_type == 'add':
            inverse.update({
                'type': 'delete',
                'item_data': operation['item_data'],
                'is_category': operation['is_category'],
                'location': operation.get('location')
            })
        elif op_type == 'move':
            inverse.update({
                'item': operation['item'],
                'from_category': operation['to_category'],
                'to_category': operation['from_category'],
                'from_index': operation['to_index'],
                'to_index': operation['from_index']
            })
        elif op_type == 'paste':
            inverse.update({
                'type': 'delete',
                'item_data': operation['item_data'],
                'target': operation['target']
            })
        
        return inverse

    def apply_operation(self, operation, is_undo=False):
        """Apply an operation"""
        op_type = operation['type']
        
        # Store expanded categories
        expanded_categories = []
        for cat_id in self.category_tree.get_children():
            if self.category_tree.item(cat_id, 'open'):
                expanded_categories.append(self.category_tree.item(cat_id)['text'])
        
        if op_type == 'rename':
            if operation['is_category']:
                old_name = operation['old_name']
                new_name = operation['new_name']
                
                # Update order tracking
                if old_name in self._category_order:
                    old_index = self._category_order.index(old_name)
                    self._category_order[old_index] = new_name
                if old_name in self._value_order:
                    self._value_order[new_name] = self._value_order.pop(old_name)
                
                # Rename in all language files
                for lang_file in self.lang_data:
                    if old_name in self.lang_data[lang_file]:
                        self.lang_data[lang_file][new_name] = self.lang_data[lang_file].pop(old_name)
            else:
                category = operation['category']
                old_name = operation['old_name']
                new_name = operation['new_name']
                
                # Update order tracking
                if category in self._value_order and old_name in self._value_order[category]:
                    old_index = self._value_order[category].index(old_name)
                    self._value_order[category][old_index] = new_name
                
                # Rename in all language files
                for lang_file in self.lang_data:
                    if category in self.lang_data[lang_file] and old_name in self.lang_data[lang_file][category]:
                        self.lang_data[lang_file][category][new_name] = self.lang_data[lang_file][category].pop(old_name)
        
        elif op_type == 'delete':
            if operation['is_category']:
                category = operation['item_data']['name']
                if category in self._category_order:
                    self._category_order.remove(category)
                if category in self._value_order:
                    del self._value_order[category]
                for lang_file in self.lang_data:
                    if category in self.lang_data[lang_file]:
                        del self.lang_data[lang_file][category]
            else:
                category = operation['item_data']['category']
                value = operation['item_data']['name']
                if category in self._value_order and value in self._value_order[category]:
                    self._value_order[category].remove(value)
                for lang_file in self.lang_data:
                    if category in self.lang_data[lang_file] and value in self.lang_data[lang_file][category]:
                        del self.lang_data[lang_file][category][value]
        
        elif op_type == 'add':
            if operation['is_category']:
                category = operation['item_data']['name']
                self._category_order.append(category)
                self._value_order[category] = []
                for lang_file, data in operation['item_data']['data'].items():
                    self.lang_data[lang_file][category] = dict(data)
            else:
                category = operation['item_data']['category']
                value = operation['item_data']['name']
                if category not in self._value_order:
                    self._value_order[category] = []
                self._value_order[category].append(value)
                for lang_file, data in operation['item_data']['data'].items():
                    if category not in self.lang_data[lang_file]:
                        self.lang_data[lang_file][category] = {}
                    self.lang_data[lang_file][category][value] = data
        
        elif op_type == 'move':
            # Retrieve the item and categories
            item = operation['item']
            from_category = operation['from_category']
            to_category = operation['to_category']
            
            # Check if the item exists in the from_category
            if item in self.lang_data[from_category]:
                # Remove the item from the from_category
                self.lang_data[from_category].remove(item)
                
                # Add the item to the to_category
                if to_category not in self.lang_data:
                    self.lang_data[to_category] = []
                self.lang_data[to_category].append(item)
                
                # Update the UI or any other necessary components
                self.update_category_view()
                
                # Record the move operation in the undo stack
                operation = {
                    'type': 'move',
                    'item': item,
                    'from_category': from_category,
                    'to_category': to_category
                }
                self.add_to_undo_stack(operation)
                
                # Provide feedback to the user
                self.status_var.set(f"Moved '{item}' from '{from_category}' to '{to_category}'.")

            else:
                # Handle the case where the item is not found
                self.status_var.set(f"Item '{item}' not found in category '{from_category}'.")
        
        # Update the tree and restore expanded state
        self.save_all_files()
        self.update_category_tree(preserve_order=True)
        
        # Restore expanded categories
        for cat_id in self.category_tree.get_children():
            if self.category_tree.item(cat_id)['text'] in expanded_categories:
                self.category_tree.item(cat_id, open=True)
    
    def save_undo_history(self):
        with open('undo.txt', 'w') as f:
            for action in self.undo_stack:
                f.write(f"{action}\n")

    def load_undo_history(self):
        if os.path.exists('undo.txt'):
            with open('undo.txt', 'r') as f:
                self.undo_stack = [eval(line.strip()) for line in f.readlines()]  # Use eval to convert strings to dicts

    def open_history_window(self):
        self.history_window = HistoryWindow(self.root, self.undo_stack, self.redo_stack, self)
        self.update_history_window()  # Update history when the window is opened

    def update_history_window(self):
        if hasattr(self, 'history_window'):
            self.history_window.update_history()

# ==== [ CLIPBOARD HANDLING 📋 ] ====
# Manages cut/copy/paste functionality across values and categories.

    def copy_selected(self, event=None):
        selected = self.category_tree.selection()
        if not selected:
            return
            
        item = selected[0]
        is_category = not self.category_tree.parent(item)
        
        # Store the item data and its type
        self.clipboard = {
            'text': self.category_tree.item(item)['text'],
            'is_category': is_category,
            'data': {}
        }
        
        if is_category:
            category = self.clipboard['text']
            # Copy all language data for this category
            for lang_file in self.lang_data:
                if category in self.lang_data[lang_file]:
                    self.clipboard['data'][lang_file] = {
                        category: dict(self.lang_data[lang_file][category])
                    }
        else:
            value = self.clipboard['text']
            category = self.category_tree.item(self.category_tree.parent(item))['text']
            self.clipboard['category'] = category
            # Copy value data from all language files
            for lang_file in self.lang_data:
                if category in self.lang_data[lang_file] and value in self.lang_data[lang_file][category]:
                    if lang_file not in self.clipboard['data']:
                        self.clipboard['data'][lang_file] = {}
                    if category not in self.clipboard['data'][lang_file]:
                        self.clipboard['data'][lang_file][category] = {}
                    self.clipboard['data'][lang_file][category][value] = self.lang_data[lang_file][category][value]
        
        self.clipboard_is_cut = False
        self.status_var.set("Item copied to clipboard")

    def cut_selected(self, event=None):
        self.copy_selected()
        if self.clipboard:
            self.clipboard_is_cut = True
            self.status_var.set("Item cut to clipboard")

    def paste_clipboard(self, event=None):
        if not self.clipboard:
            self.status_var.set("Clipboard is empty. Please cut or copy an item first.")
            return
                
        selected = self.category_tree.selection()
        target = selected[0] if selected else None
        
        # Store expanded categories before any changes
        expanded_categories = []
        for cat_id in self.category_tree.get_children():
            if self.category_tree.item(cat_id, 'open'):
                expanded_categories.append(self.category_tree.item(cat_id)['text'])
        
        if self.clipboard['is_category']:
            # Pasting a category
            new_category = self.clipboard['text']
            counter = 1
            original_name = new_category
            
            # Only find unique name if not a cut operation or if there's a naming conflict
            if not self.clipboard_is_cut or (
                any(new_category in self.lang_data[lang_file] for lang_file in self.lang_data) and
                new_category != self.clipboard['text']):
                while any(new_category in self.lang_data[lang_file] for lang_file in self.lang_data):
                    new_category = f"{original_name}_{counter}"
                    counter += 1
            
            # Determine insert position for category
            insert_index = 0
            if target:
                if self.category_tree.parent(target):  # If target is a value
                    parent = self.category_tree.parent(target)
                    insert_index = self._category_order.index(self.category_tree.item(parent)['text']) + 1
                else:  # If target is a category
                    insert_index = self._category_order.index(self.category_tree.item(target)['text']) + 1
            
            # Add category to all language files
            for lang_file in self.lang_data:
                if lang_file in self.clipboard['data']:
                    old_category = next(iter(self.clipboard['data'][lang_file].keys()))
                    self.lang_data[lang_file][new_category] = dict(self.clipboard['data'][lang_file][old_category])
                    
                    # Rename values in the new category
                    for value in list(self.lang_data[lang_file][new_category].keys()):
                        counter_value = 1
                        new_value = value
                        # Check if the new value already exists and rename accordingly
                        while new_value in self.lang_data[lang_file][new_category]:
                            new_value = f"{value}_{counter_value}"
                            counter_value += 1
                        self.lang_data[lang_file][new_category][new_value] = self.lang_data[lang_file][new_category].pop(value)
                else:
                    self.lang_data[lang_file][new_category] = {}
            
            # Update order tracking
            self._category_order.insert(insert_index, new_category)
            if self.clipboard['data']:
                first_lang = next(iter(self.clipboard['data']))
                first_cat = next(iter(self.clipboard['data'][first_lang]))
                self._value_order[new_category] = list(self.clipboard['data'][first_lang][first_cat].keys())
            else:
                self._value_order[new_category] = []
            
        else:
            # Pasting a value
            if not target:
                self.status_var.set("Please select a category to paste into")
                return
                
            target_is_category = not self.category_tree.parent(target)
            if target_is_category:
                target_category = self.category_tree.item(target)['text']
                insert_index = 0  # Insert at top of category
            else:
                target_category = self.category_tree.item(self.category_tree.parent(target))['text']
                insert_index = self.category_tree.index(target) + 1  # Insert after selected value
            
            value = self.clipboard['text']
            counter = 1
            original_name = value
            
            # Only find unique name if not a cut operation or if there's a naming conflict
            if not self.clipboard_is_cut or (
                target_category != self.clipboard['category'] or
                (any(target_category in self.lang_data[lang_file] and 
                    value in self.lang_data[lang_file][target_category] 
                    for lang_file in self.lang_data) and
                value != self.clipboard['text'])):
                while any(target_category in self.lang_data[lang_file] and 
                        value in self.lang_data[lang_file][target_category] 
                        for lang_file in self.lang_data):
                    value = f"{original_name}_{counter}"
                    counter += 1
            
            # Add value to target category
            for lang_file in self.lang_data:
                if lang_file in self.clipboard['data']:
                    source_category = self.clipboard['category']
                    if target_category not in self.lang_data[lang_file]:
                        self.lang_data[lang_file][target_category] = {}
                    if self.clipboard['text'] in self.clipboard['data'][lang_file][source_category]:
                        self.lang_data[lang_file][target_category][value] = self.clipboard['data'][lang_file][source_category][self.clipboard['text']]
            
            # Update order tracking
            if target_category not in self._value_order:
                self._value_order[target_category] = []
            if insert_index >= len(self._value_order[target_category]):
                self._value_order[target_category].append(value)
            else:
                self._value_order[target_category].insert(insert_index, value)
        
        # Save and update tree before potential deletion
        self.save_all_files()
        
        # If this was a cut operation, delete the original AFTER successful paste
        if self.clipboard_is_cut:
            old_item = self.clipboard['text']
            if self.clipboard['is_category']:
                # Only delete if we're not pasting to the same location
                if old_item in self._category_order:
                    self._category_order.remove(old_item)
                if old_item in self._value_order:
                    del self._value_order[old_item]
                for lang_file in self.lang_data:
                    if old_item in self.lang_data[lang_file]:
                        del self.lang_data[lang_file][old_item]
            else: # FIXME
                old_category = self.clipboard['category']
                # For values, always delete the old one after successful paste
                if old_category in self._value_order and old_item in self._value_order[old_category]:
                    # If we're cutting/pasting in the same category, handle the order carefully
                    if self.clipboard_is_cut and old_category == target_category:
                        current_index = self._value_order[old_category].index(old_item)
                        target_index = insert_index
                        if target_index > current_index:
                            target_index -= 1  # Adjust for the item being removed
                        
                        # Move the item in the data structure
                        self._value_order[old_category].remove(old_item)
                        self._value_order[old_category].insert(target_index, old_item)
                        
                        # Store selection path
                        selection_path = f"{target_category}/{old_item}"
                        
                        # Save changes
                        self.save_all_files()
                        
                        # Refresh to update the view
                        self.refresh_folder()
                        
                        # Restore the selection
                        self.restore_selection(selection_path)
                        
                        # Clear clipboard
                        self.clipboard_is_cut = False
                        self.clipboard = None
                        
                        # Skip the rest of the paste operation
                        self.status_var.set("Item moved successfully")
                        return
                    
                    # For moves between different categories
                    self._value_order[old_category].remove(old_item)
                    for lang_file in self.lang_data:
                        if old_category in self.lang_data[lang_file] and old_item in self.lang_data[lang_file][old_category]:
                            del self.lang_data[lang_file][old_category][old_item]
                    
                    # Save and refresh after deletion
                    self.save_all_files()
            
            self.clipboard_is_cut = False
            self.clipboard = None
        
        self.update_category_tree(preserve_order=True)
        
        # Restore expanded state
        for cat_id in self.category_tree.get_children():
            cat_text = self.category_tree.item(cat_id)['text']
            if cat_text in expanded_categories:
                self.category_tree.item(cat_id, open=True)
        
        # Find and select the newly pasted item
        if self.clipboard['is_category']:
            # For categories, find the new category
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id)['text'] == new_category:
                    self.category_tree.selection_set(cat_id)
                    self.category_tree.see(cat_id)
                    break
        else:
            # For values, find the specific value in the correct category
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id)['text'] == target_category:
                    for val_id in self.category_tree.get_children(cat_id):
                        if self.category_tree.item(val_id)['text'] == value:
                            self.category_tree.selection_set(val_id)
                            self.category_tree.see(val_id)
                            break
                    break
        
        self.status_var.set("Item pasted successfully")
        
        # Add to undo stack
        operation = {
            'type': 'paste',
            'item_data': self.clipboard,
            'target': target
        }
        self.add_to_undo_stack(operation)


# ==== [ TREEVIEW LOGIC 🌲 ] ====
# Interactions with the left-side category/value tree.

# ==== [ DRAG & DROP 🔄 ] ====

    def on_tree_click(self, event):
        item = self.category_tree.identify('item', event.x, event.y)
        if item:
            self.drag_data["item"] = item
            self.drag_data["initial_index"] = self.category_tree.index(item)

    def on_tree_drag(self, event):
        if self.drag_data["item"]:
            self.category_tree.selection_set(self.drag_data["item"])

    def on_tree_release(self, event):
        if not self.drag_data["item"]:
            return
            
        target = self.category_tree.identify('item', event.x, event.y)
        if not target:
            return
            
        dragged_item = self.drag_data["item"]
        is_value = bool(self.category_tree.parent(dragged_item))
        target_is_value = bool(self.category_tree.parent(target))
        
        # Store the initial expanded state of the target category
        target_category = target if not target_is_value else self.category_tree.parent(target)
        was_expanded = self.category_tree.item(target_category)['open']
        
        # Rules for dragging
        if is_value:  # Dragging a value
            dragged_value = self.category_tree.item(dragged_item)['text']
            old_category = self.category_tree.item(self.category_tree.parent(dragged_item))['text']
            
            if target_is_value:  # Dropping on another value
                new_category = self.category_tree.item(self.category_tree.parent(target))['text']
                target_index = self.category_tree.index(target)
                
                # Move value to new position
                self.category_tree.move(dragged_item, self.category_tree.parent(target), target_index)
                
                # Update order tracking
                if old_category != new_category:
                    # Remove from old category
                    self._value_order[old_category].remove(dragged_value)
                    # Insert into new category at correct position
                    self._value_order[new_category].insert(target_index, dragged_value)
                    
                    # Move the value in the data structure
                    for lang_file in self.lang_data:
                        if old_category in self.lang_data[lang_file] and dragged_value in self.lang_data[lang_file][old_category]:
                            value_data = self.lang_data[lang_file][old_category].pop(dragged_value)
                            if new_category not in self.lang_data[lang_file]:
                                self.lang_data[lang_file][new_category] = {}
                            self.lang_data[lang_file][new_category][dragged_value] = value_data
                else:
                    # Just reorder within same category
                    self._value_order[old_category].remove(dragged_value)
                    self._value_order[old_category].insert(target_index, dragged_value)
                    
            else:  # Dropping on a category
                new_category = self.category_tree.item(target)['text']
                
                # Move value to top of new category
                self.category_tree.move(dragged_item, target, 0)
                
                # Update order tracking
                if old_category != new_category:
                    # Remove from old category
                    self._value_order[old_category].remove(dragged_value)
                    # Add to start of new category
                    if new_category not in self._value_order:
                        self._value_order[new_category] = []
                    self._value_order[new_category].insert(0, dragged_value)
                    
                    # Move the value in the data structure
                    for lang_file in self.lang_data:
                        if old_category in self.lang_data[lang_file] and dragged_value in self.lang_data[lang_file][old_category]:
                            value_data = self.lang_data[lang_file][old_category].pop(dragged_value)
                            if new_category not in self.lang_data[lang_file]:
                                self.lang_data[lang_file][new_category] = {}
                            self.lang_data[lang_file][new_category][dragged_value] = value_data
                    
                    # Only expand the category if we're dropping a value into a new category
                    self.category_tree.item(target, open=True)
                
        else:  # Dragging a category
            if not target_is_value:  # Only allow category reordering at root level
                self.category_tree.move(dragged_item, '', self.category_tree.index(target))
                
                # Update the category order tracking
                new_order = []
                for cat_id in self.category_tree.get_children():
                    new_order.append(self.category_tree.item(cat_id)['text'])
                self._category_order = new_order
        
        # Update the data structure to match the new order
        self.update_data_order()
        
        # Maintain selection
        self.category_tree.selection_set(dragged_item)
        
        # Restore the original expanded state if we didn't drop a value into a new category
        if not (is_value and not target_is_value and old_category != new_category):
            self.category_tree.item(target_category, open=was_expanded)
        
        self.drag_data = {"item": None, "initial_index": None}
    
    def update_category_tree(self, preserve_order=False):
        selected = self.category_tree.selection()
        selected_item = self.category_tree.item(selected[0])['text'] if selected else None
        
        self.category_tree.delete(*self.category_tree.get_children())
        
        if self.lang_data:
            first_lang = next(iter(self.lang_data.values()))
            
            # If preserving order, use existing tree order
            if preserve_order and hasattr(self, '_category_order'):
                categories = self._category_order
            else:
                categories = list(first_lang.keys())
                self._category_order = categories
            
            for category in categories:
                if category in first_lang:  # Check if category still exists
                    cat_id = self.category_tree.insert('', 'end', text=category)
                    
                    # Get values in order if preserved
                    if preserve_order and hasattr(self, '_value_order'):
                        values = [v for v in self._value_order.get(category, []) 
                                if v in first_lang[category]]
                        values.extend([v for v in first_lang[category] 
                                    if v not in values])
                    else:
                        values = list(first_lang[category].keys())
                        if not hasattr(self, '_value_order'):
                            self._value_order = {}
                        self._value_order[category] = values
                    
                    for key in values:
                        self.category_tree.insert(cat_id, 'end', text=key)
            
            # Reselect the previously selected item if it still exists
            if selected_item:
                for item_id in self.category_tree.get_children():
                    if self.category_tree.item(item_id)['text'] == selected_item:
                        self.category_tree.selection_set(item_id)
                        self.category_tree.see(item_id)
                        break

    def update_order_tracking(self):
        """Update the category and value order tracking"""
        self._category_order = []
        self._value_order = {}
        
        for cat_id in self.category_tree.get_children():
            category = self.category_tree.item(cat_id)['text']
            self._category_order.append(category)
            self._value_order[category] = []
            
            for val_id in self.category_tree.get_children(cat_id):
                value = self.category_tree.item(val_id)['text']
                self._value_order[category].append(value)   
    
    def update_data_order(self):
        """Update the data structure to match the new tree order"""
        for lang_file in self.lang_data:
            new_data = {}
            # Rebuild the data structure in the correct order
            for category in self._category_order:
                if category in self.lang_data[lang_file]:
                    new_data[category] = {}
                    for value in self._value_order[category]:
                        if value in self.lang_data[lang_file][category]:
                            new_data[category][value] = self.lang_data[lang_file][category][value]
            self.lang_data[lang_file] = new_data
        
        self.save_all_files()
    
    def find_and_select_item(self, text):
        """Helper method to find and select an item in the tree"""
        for item_id in self.category_tree.get_children():
            if self.category_tree.item(item_id)['text'] == text:
                self.category_tree.selection_set(item_id)
                self.category_tree.see(item_id)
                return
            # Check children if not found at root
            for child_id in self.category_tree.get_children(item_id):
                if self.category_tree.item(child_id)['text'] == text:
                    self.category_tree.selection_set(child_id)
                    self.category_tree.see(child_id)
                    return
    
    def get_item_location(self, item_id):
        """Get the location of an item in the tree"""
        parent_id = self.category_tree.parent(item_id)
        if parent_id:
            parent_text = self.category_tree.item(parent_id)['text']
            return f"{parent_text}/{self.category_tree.item(item_id)['text']}"
        return self.category_tree.item(item_id)['text']


# ==== [ ITEM OPERATIONS ➕✏️❌ ] ====
# Add/edit/remove categories and values from the UI and data.

    def add_category(self):
        dialog = tk.Toplevel(self.root)
        dialog.title("Add Category")
        dialog.geometry("300x100")
        dialog.transient(self.root)
        dialog.grab_set()

        # Center the dialog on the screen
        dialog.update_idletasks()
        width = dialog.winfo_width()
        height = dialog.winfo_height()
        x = (dialog.winfo_screenwidth() // 2) - (width // 2)
        y = (dialog.winfo_screenheight() // 2) - (height // 2)
        dialog.geometry(f'{width}x{height}+{x}+{y}')
        
        ttk.Label(dialog, text="Category Name:").pack(pady=5)
        entry = ttk.Entry(dialog)
        entry.pack(pady=5, padx=10, fill=tk.X)

        def submit():
            category = entry.get().strip()
            if category:
                # Add category to all language files
                for lang_file in self.lang_data:
                    self.lang_data[lang_file][category] = {}
                
                # Update order tracking
                self._category_order.append(category)
                self._value_order[category] = []
                
                # Add to undo stack
                operation = {
                    'type': 'add',
                    'is_category': True,
                    'item_data': {
                        'name': category,
                        'data': {}
                    }
                }
                self.add_to_undo_stack(operation)

                self.update_category_tree(preserve_order=True)
                self.save_all_files()
                
                # Select the new category
                for cat_id in self.category_tree.get_children():
                    if self.category_tree.item(cat_id)['text'] == category:
                        self.category_tree.selection_set(cat_id)
                        self.category_tree.see(cat_id)
                        break
            dialog.destroy()
        
        ttk.Button(dialog, text="Add", command=submit).pack(pady=5)

    def add_value(self):
        selected = self.category_tree.selection()
        if not selected:
            tk.messagebox.showwarning("Warning", "Please select a category first!")
            return
        
        item = self.category_tree.item(selected[0])
        parent = self.category_tree.parent(selected[0])
        
        # Check if selected item is a category
        if not parent:  # It's a category
            category = item['text']
        else:  # It's a value, get its category
            category = self.category_tree.item(parent)['text']
        
        dialog = tk.Toplevel(self.root)
        dialog.title("Add Value")
        dialog.geometry("300x100")
        dialog.transient(self.root)
        dialog.grab_set()

        # Center the dialog on the screen
        dialog.update_idletasks()
        width = dialog.winfo_width()
        height = dialog.winfo_height()
        x = (dialog.winfo_screenwidth() // 2) - (width // 2)
        y = (dialog.winfo_screenheight() // 2) - (height // 2)
        dialog.geometry(f'{width}x{height}+{x}+{y}')
        
        ttk.Label(dialog, text="Key:").pack(pady=5)
        key_entry = ttk.Entry(dialog)
        key_entry.pack(pady=5, padx=10, fill=tk.X)
        
        def submit():
            key = key_entry.get().strip()
            if key:
                # Add empty value to all language files
                for lang_file in self.lang_data:
                    self.lang_data[lang_file][category][key] = ""
                
                # Update order tracking
                self._value_order[category].append(key)
                
                self.update_category_tree(preserve_order=True)
                self.save_all_files()
                
                # Select the new value
                for cat_id in self.category_tree.get_children():
                    if self.category_tree.item(cat_id)['text'] == category:
                        for val_id in self.category_tree.get_children(cat_id):
                            if self.category_tree.item(val_id)['text'] == key:
                                self.category_tree.selection_set(val_id)
                                self.category_tree.see(val_id)
                                break
            dialog.destroy()
        
        ttk.Button(dialog, text="Add", command=submit).pack(pady=5)

    def save_changes(self, event=None):
        selected = self.category_tree.selection()
        if not selected:
            return
                
        item = self.category_tree.item(selected[0])
        new_key = self.key_entry.get().strip()
        parent = self.category_tree.parent(selected[0])
        
        # Store expanded categories before changes
        expanded_categories = []
        for cat_id in self.category_tree.get_children():
            if self.category_tree.item(cat_id, 'open'):
                expanded_categories.append(self.category_tree.item(cat_id)['text'])
        
        if not parent:  # It's a category
            old_category = item['text']
            if new_key and new_key != old_category:  # Only proceed if there's actually a change
                # Check if category name exists
                if any(new_key in self.lang_data[lang_file] for lang_file in self.lang_data):
                    messagebox.showwarning("Warning", f"Category '{new_key}' already exists!")
                    return
                
                # Update order tracking before rename
                old_index = self._category_order.index(old_category)
                self._category_order[old_index] = new_key
                if old_category in self._value_order:
                    self._value_order[new_key] = self._value_order.pop(old_category)
                
                # Rename category in all language files
                for lang_file in self.lang_data:
                    if old_category in self.lang_data[lang_file]:
                        self.lang_data[lang_file][new_key] = self.lang_data[lang_file].pop(old_category)
                
                # Add the new category name to expanded categories if the old one was expanded
                if old_category in expanded_categories:
                    expanded_categories.remove(old_category)
                    expanded_categories.append(new_key)
        
        else:  # It's a value
            old_key = item['text']
            category = self.category_tree.item(parent)['text']
            if new_key and new_key != old_key:  # Only proceed if there's actually a change
                operation = {
                    'type': 'rename',
                    'old_name': old_key,
                    'new_name': new_key,
                    'category': category if parent else None,
                    'is_category': not parent
                }
                self.add_to_undo_stack(operation)

                # Check if value exists in ANY category
                value_exists = False
                for lang_file in self.lang_data:
                    for cat in self.lang_data[lang_file]:
                        if new_key in self.lang_data[lang_file][cat]:
                            value_exists = True
                            break
                    if value_exists:
                        break
                
                if value_exists:
                    # Generate unique name
                    counter = 1
                    base_key = new_key
                    while True:
                        new_key = f"{base_key}_{counter}"
                        exists = False
                        for lang_file in self.lang_data:
                            for cat in self.lang_data[lang_file]:
                                if new_key in self.lang_data[lang_file][cat]:
                                    exists = True
                                    break
                            if exists:
                                break
                        if not exists:
                            break
                        counter += 1
                    
                    # Inform user about the rename
                    messagebox.showinfo("Info", f"Value renamed to '{new_key}' because '{base_key}' already exists.")
                
                # Update order tracking
                if category in self._value_order:
                    old_index = self._value_order[category].index(old_key)
                    self._value_order[category][old_index] = new_key
                
                # Update the value in all language files
                for lang_file in self.lang_data:
                    if category in self.lang_data[lang_file] and old_key in self.lang_data[lang_file][category]:
                        self.lang_data[lang_file][category][new_key] = self.lang_data[lang_file][category].pop(old_key)
        
        self.save_all_files()
        self.update_category_tree(preserve_order=True)
        
        # Restore expanded state
        for cat_id in self.category_tree.get_children():
            cat_text = self.category_tree.item(cat_id)['text']
            if cat_text in expanded_categories:
                self.category_tree.item(cat_id, open=True)
        
        # Select the renamed item
        if not parent:  # Category
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id)['text'] == new_key:
                    self.category_tree.selection_set(cat_id)
                    self.category_tree.see(cat_id)
                    break
        else:  # Value
            for cat_id in self.category_tree.get_children():
                if self.category_tree.item(cat_id)['text'] == category:
                    for val_id in self.category_tree.get_children(cat_id):
                        if self.category_tree.item(val_id)['text'] == new_key:
                            self.category_tree.selection_set(val_id)
                            self.category_tree.see(val_id)
                            break
                    break
        
        self.status_var.set("Changes saved successfully")

    def delete_selected(self):
        selected = self.category_tree.selection()
        if not selected:
            return
            
        item = self.category_tree.item(selected[0])
        is_category = not self.category_tree.parent(selected[0])
        
        if is_category:
            msg = f"Are you sure you want to delete the category '{item['text']}' and all its values?"
        else:
            msg = f"Are you sure you want to delete the value '{item['text']}'?"
            
        if not messagebox.askyesno("Confirm Delete", msg):
            return

        # Store expanded categories before deletion
        expanded_categories = []
        for cat_id in self.category_tree.get_children():
            if self.category_tree.item(cat_id, 'open'):
                expanded_categories.append(self.category_tree.item(cat_id)['text'])
                
        if is_category:
            category = item['text']
            operation = {
                'type': 'delete',
                'is_category': True,
                'item_data': {
                    'name': category
                },
                'location': self.get_item_location(selected[0])
            }
            self.add_to_undo_stack(operation)

            # Delete category from all language files
            for lang_file in self.lang_data:
                if category in self.lang_data[lang_file]:
                    del self.lang_data[lang_file][category]
            # Remove from order tracking
            if category in self._category_order:
                self._category_order.remove(category)
            if category in self._value_order:
                del self._value_order[category]
        else:
            key = item['text']
            category = self.category_tree.item(self.category_tree.parent(selected[0]))['text']
            operation = {
                'type': 'delete',
                'is_category': False,
                'item_data': {
                    'name': key,
                    'category': category,
                    'data': {lang_file: self.lang_data[lang_file][category][key]
                            for lang_file in self.lang_data
                            if category in self.lang_data[lang_file] 
                            and key in self.lang_data[lang_file][category]}
                },
                'location': self.get_item_location(selected[0])
            }
            self.add_to_undo_stack(operation)

            # Delete value from all language files
            for lang_file in self.lang_data:
                if category in self.lang_data[lang_file] and key in self.lang_data[lang_file][category]:
                    del self.lang_data[lang_file][category][key]
            # Remove from order tracking
            if category in self._value_order and key in self._value_order[category]:
                self._value_order[category].remove(key)
        
        self.save_all_files()
        self.update_category_tree(preserve_order=True)
        
        # Clear the editor
        self.key_entry.delete(0, tk.END)
        self.value1_text.delete('1.0', tk.END)
        self.value2_text.delete('1.0', tk.END)

        # Hide the editor after deleting a value
        self.hide_key = True
        self.hide_editor()
        
        # Restore expanded categories
        for cat_id in self.category_tree.get_children():
            if self.category_tree.item(cat_id)['text'] in expanded_categories:
                self.category_tree.item(cat_id, open=True)
        
        self.status_var.set("Item deleted successfully")
        self.save_undo_history()  # Save history after each operation
    
    def show_rename_dialog(self, event=None):
        """Show dialog to rename the selected item"""
        selected = self.category_tree.selection()
        if not selected:
            messagebox.showwarning("Warning", "Please select an item to rename")
            return
        
        item = self.category_tree.item(selected[0])
        is_category = not self.category_tree.parent(selected[0])
        current_name = item['text']
        
        dialog = tk.Toplevel(self.root)
        dialog.title("Rename" if not is_category else "Rename Category")
        dialog.geometry("300x100")
        dialog.transient(self.root)
        dialog.grab_set()
        
        # Center the dialog on the screen
        dialog.update_idletasks()
        width = dialog.winfo_width()
        height = dialog.winfo_height()
        x = (dialog.winfo_screenwidth() // 2) - (width // 2)
        y = (dialog.winfo_screenheight() // 2) - (height // 2)
        dialog.geometry(f'{width}x{height}+{x}+{y}')
        
        ttk.Label(dialog, text="New name:").pack(pady=5)
        entry = ttk.Entry(dialog)
        entry.insert(0, current_name)
        entry.pack(pady=5, padx=10, fill=tk.X)
        entry.select_range(0, tk.END)  # Select all text
        entry.focus()  # Give focus to the entry
        
        def submit():
            new_name = entry.get().strip()
            if new_name and new_name != current_name:
                # Store the current key entry value
                old_key = self.key_entry.get()
                
                # Update the key entry with the new name
                self.key_entry.delete(0, tk.END)
                self.key_entry.insert(0, new_name)
                
                # Save the changes
                self.save_changes()
                
                # If save_changes didn't work (e.g., due to duplicate name), restore old key
                if self.key_entry.get() == new_name:
                    dialog.destroy()
                else:
                    self.key_entry.delete(0, tk.END)
                    self.key_entry.insert(0, old_key)
            else:
                dialog.destroy()
        
        def on_enter(event):
            submit()
        
        entry.bind('<Return>', on_enter)  # Submit on Enter key
        ttk.Button(dialog, text="Rename", command=submit).pack(pady=5)


# ==== [ SEARCH FUNCTIONALITY 🔍 ] ====
# Search for text in categories, values, or translations.

    def show_find_dialog(self):
        dialog = tk.Toplevel(self.root)
        dialog.title("Find")
        dialog.geometry("300x170")  # Made taller for new option
        dialog.transient(self.root)
        dialog.grab_set()
        
        # Center the dialog on the screen
        dialog.update_idletasks()
        width = dialog.winfo_width()
        height = dialog.winfo_height()
        x = (dialog.winfo_screenwidth() // 2) - (width // 2)
        y = (dialog.winfo_screenheight() // 2) - (height // 2)
        dialog.geometry(f'{width}x{height}+{x}+{y}')
        
        ttk.Label(dialog, text="Search for:").pack(pady=5)
        search_entry = ttk.Entry(dialog)
        search_entry.pack(pady=5, padx=10, fill=tk.X)
        
        search_type = tk.StringVar(value="all")
        ttk.Radiobutton(dialog, text="All", variable=search_type, value="all").pack()
        ttk.Radiobutton(dialog, text="Categories", variable=search_type, value="categories").pack()
        ttk.Radiobutton(dialog, text="Values", variable=search_type, value="values").pack()
        ttk.Radiobutton(dialog, text="Translations", variable=search_type, value="translations").pack()
        
        def search():
            term = search_entry.get().strip().lower()
            search_mode = search_type.get()
            self.find_in_tree(term, search_mode)
            dialog.destroy()
        
        ttk.Button(dialog, text="Find", command=search).pack(pady=5)


    def find_in_tree(self, term, mode):
        found = False
        self.category_tree.selection_remove(self.category_tree.selection())
        
        # Clear editor when starting new search
        self.clear_editor()
        
        for category_id in self.category_tree.get_children():
            category = self.category_tree.item(category_id)['text']
            
            if mode in ['all', 'categories'] and term in category.lower():
                self.category_tree.selection_add(category_id)
                self.category_tree.see(category_id)
                found = True
            
            if mode in ['all', 'values', 'translations']:
                for value_id in self.category_tree.get_children(category_id):
                    value = self.category_tree.item(value_id)['text']
                    if mode != 'translations' and term in value.lower():
                        self.category_tree.selection_add(value_id)
                        self.category_tree.see(value_id)
                        found = True
                    
                    # Search in translations
                    if mode in ['all', 'translations']:
                        for lang_file in self.lang_data:
                            if (category in self.lang_data[lang_file] and 
                                value in self.lang_data[lang_file][category] and 
                                term in self.lang_data[lang_file][category][value].lower()):
                                self.category_tree.selection_add(value_id)
                                self.category_tree.see(value_id)
                                found = True
                                break
        
        if not found:
            self.status_var.set("No matches found")
        else:
            self.status_var.set("Found matching items")


# ==== [ MISC UTILITIES 🔧 ] ====
# Helpers that don't fit elsewhere.

    def reset_application(self):
        """Reset the application to its initial state"""
        if not messagebox.askyesno("Reset Application", 
                                "Are you sure you want to reset the application?\n\n"
                                "This will:\n"
                                "• Clear all loaded data\n"
                                "• Reset language selections\n"
                                "• Reset the window sizing to default\n"
                                "• Delete saved configuration\n"
                                "• Delete recently opened projects\n\n"
                                "This action cannot be undone."):
            return
        
        # Clear data structures
        self.lang_data = {}
        self._category_order = []
        self._value_order = {}
        
        # Clear language selections
        self.lang1_var.set('')
        self.lang2_var.set('')
        self.lang1_combo['values'] = []
        self.lang2_combo['values'] = []
        
        # Clear editor
        self.key_entry.delete(0, tk.END)
        self.value1_text.delete('1.0', tk.END)
        self.value2_text.delete('1.0', tk.END)
        
        # Clear tree
        self.category_tree.delete(*self.category_tree.get_children())
        
        # Clear clipboard
        self.clipboard = None
        self.clipboard_is_cut = False
        
        # Clear undo/redo stacks
        self.undo_stack.clear()
        self.redo_stack.clear()
        self.save_undo_history()  # Reset undo history
        
        # Clear recent projects
        self.recent_projects = []
        self.save_recent_projects()
        self.update_recent_projects_menu()
        
        # Delete config file
        config_path = os.path.join(os.path.dirname(__file__), 'config.txt')
        if os.path.exists(config_path):
            os.remove(config_path)
        
        # Reset folder path
        if hasattr(self, 'folder_path'):
            delattr(self, 'folder_path')
        
        # Reset window to default size and position
        self.root.geometry('800x600')
        self.root.state('normal')
        
        self.update_hud_visibility()
        
        self.status_var.set("Application reset successfully")

    def clear_editor(self):
        """Clear all editor fields"""
        self.key_entry.delete(0, tk.END)
        self.value1_text.delete('1.0', tk.END)
        self.value2_text.delete('1.0', tk.END)

    def on_text_modified(self, event=None):
        # Reset the modified flag
        widget = event.widget
        widget.edit_modified(False)
        
        # Get the currently selected item
        selected = self.category_tree.selection()
        if not selected:
            return
            
        item = self.category_tree.item(selected[0])
        parent = self.category_tree.parent(selected[0])
        
        if parent:  # Only update if it's a value
            category = self.category_tree.item(parent)['text']
            key = item['text']
            
            # Update the values in lang_data while preserving order
            lang1 = self.lang1_var.get()
            lang2 = self.lang2_var.get()
            
            if widget == self.value1_text and lang1:
                self.lang_data[lang1][category][key] = self.value1_text.get('1.0', 'end-1c')
            elif widget == self.value2_text and lang2:
                self.lang_data[lang2][category][key] = self.value2_text.get('1.0', 'end-1c')

    def on_language_select(self, event=None):
        lang1 = self.lang1_var.get()
        lang2 = self.lang2_var.get()

        # Update the labels to show the selected languages without the .lang extension
        if lang1:
            self.value1_label1.config(text=f"{lang1[:-5]}:")  # Remove the last 5 characters (".lang")
        if lang2:
            self.value1_label2.config(text=f"{lang2[:-5]}:")  # Remove the last 5 characters (".lang")
        
        self.update_editor_values()

    def on_category_select(self, event=None):
        self.update_editor_values()

        selected = self.category_tree.selection()
        if not selected:
            self.hide_key = True
            self.hide_editor()
            return
                
        item = self.category_tree.item(selected[0])
        parent = self.category_tree.parent(selected[0])
        
        # If it's a category (no parent), hide the editor
        if not parent:
            self.show_editor()
            self.hide_key = False
            self.hide_editor()
            return
        
        # If it's a value, show the editor and update values
        self.show_editor()
        self.update_editor_values()
    
    def hide_editor(self):
        """Hide the editor widgets"""
        if self.hide_key == True:
            self.key_text.pack_forget()
            self.key_entry.pack_forget()
            
        self.value1_label1.pack_forget()
        self.value1_text.pack_forget()  # Hide language 1 text area
        self.value1_label2.pack_forget()
        self.value2_text.pack_forget()  # Hide language 2 text area

        self.value1_text.delete('1.0', tk.END)
        self.value2_text.delete('1.0', tk.END)
        
        # Disable editor widgets
        self.value1_text.configure(state='disabled')
        self.value2_text.configure(state='disabled')

    def show_editor(self):
        """Show and enable the editor widgets"""
        self.key_text.pack(side=tk.LEFT, padx=5)
        self.key_entry.pack(side=tk.LEFT, fill=tk.X, expand=True, padx=5)

        self.value1_label1.pack(anchor='w', padx=5)
        self.value1_text.pack(fill=tk.BOTH, expand=True)  # Show language 1 text area
        self.value1_label2.pack(anchor='w', padx=5)
        self.value2_text.pack(fill=tk.BOTH, expand=True)  # Show language 2 text area

        self.value1_text.configure(state='normal')
        self.value2_text.configure(state='normal')

    def update_editor_values(self):
        selected = self.category_tree.selection()
        if not selected:
            return
                
        item = self.category_tree.item(selected[0])
        key = item['text']
        parent = self.category_tree.parent(selected[0])
        
        # Update editor fields without affecting tree order
        self.key_entry.delete(0, tk.END)
        self.key_entry.insert(0, key)
        
        # Clear text areas
        self.value1_text.delete('1.0', tk.END)
        self.value2_text.delete('1.0', tk.END)
        
        # If it's a value (has a parent), get its category
        if parent:
            category = self.category_tree.item(parent)['text']
            lang1 = self.lang1_var.get()
            lang2 = self.lang2_var.get()
            
            # Update values if available without modifying tree structure
            if lang1 and category in self.lang_data[lang1] and key in self.lang_data[lang1][category]:
                self.value1_text.insert('1.0', self.lang_data[lang1][category][key])
                
            if lang2 and category in self.lang_data[lang2] and key in self.lang_data[lang2][category]:
                self.value2_text.insert('1.0', self.lang_data[lang2][category][key])

class HistoryWindow:
    def __init__(self, master, undo_stack, redo_stack, app):
        self.app = app
        self.top = tk.Toplevel(master)
        self.top.title("Action History")
        self.top.geometry("400x300")  # Set a larger default size
        self.history_listbox = tk.Listbox(self.top)
        self.history_listbox.pack(fill=tk.BOTH, expand=True)
        
        self.undo_stack = undo_stack
        self.redo_stack = redo_stack
        self.update_history()

        self.history_listbox.bind('<Double-Button-1>', self.on_history_click)

    def update_history(self):
        self.history_listbox.delete(0, tk.END)
        for i, action in enumerate(self.undo_stack):
            self.history_listbox.insert(tk.END, self.describe_action(action))
            self.history_listbox.itemconfig(i + len(self.undo_stack), {'fg': 'gray'})  # Gray out redo actions
        for i, action in enumerate(reversed(self.redo_stack)):
            self.history_listbox.insert(tk.END, self.describe_action(action))
            self.history_listbox.itemconfig(i + len(self.undo_stack), {'fg': 'gray'})  # Gray out redo actions

    def describe_action(self, action):
        if action['type'] == 'delete':
            return f"Deleted {'category' if action['is_category'] else 'value'} named {action['item_data']['name']}"
        elif action['type'] == 'add':
            return f"Added {'category' if action['is_category'] else 'value'} named {action['item_data']['name']}"
        elif action['type'] == 'rename':
            return f"Renamed {'category' if action['is_category'] else 'value'} from {action['old_name']} to {action['new_name']}"
        elif action['type'] == 'move':
            return f"Moved {action['item']} from {action['from_category']} to {action['to_category']}"
        elif action['type'] == 'paste':
            return f"Pasted item to {action['target']}"
        return "Unknown action"

    def on_history_click(self, event):
        selected_index = self.history_listbox.curselection()
        if selected_index:
            index = selected_index[0]
            if index < len(self.app.undo_stack):
                # Undo to this point
                while len(self.app.undo_stack) > index + 1:
                    self.app.undo()
            else:
                # Redo to this point
                while len(self.app.undo_stack) < index + 1:
                    self.app.redo()

# Run the app
if __name__ == "__main__":
    root = tk.Tk()
    app = LangFileViewer(root)
    root.mainloop()