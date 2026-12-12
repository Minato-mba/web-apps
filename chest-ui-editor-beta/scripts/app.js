const defaultSettings = {
    mainPanelHeight: 166,  // Default total chest panel height (vanilla)
    mainPanelLayer: 5,
    titleOffsetX: 10,       // Default title horizontal offset
    titleOffsetY: -6,       // Default title vertical offset
    titleFontScaleFactor: 1.0,
    titleColor: [1.0, 1.0, 1.0],
    dialogBackground: 'textures/ui/dialog_background_opaque',  // Default chest panel background texture
    showCloseButton: true     // Default show close button
};

const chestUiManager = {
    uis: [],
    activeId: null,

    init: function () {
        const addButton = document.getElementById('add-chest-ui');
        const triggerTitleInput = document.getElementById('chest-ui-trigger-title');
        const newTitleInput = document.getElementById('chest-ui-new-title');

        if (addButton && triggerTitleInput && newTitleInput) {
            addButton.addEventListener('click', () => {
                const triggerTitle = triggerTitleInput.value.trim();
                const newTitle = newTitleInput.value.trim();

                this.addUi(triggerTitle, newTitle);
                triggerTitleInput.value = '';
                newTitleInput.value = '';
            });

            [triggerTitleInput, newTitleInput].forEach(input => {
                input.addEventListener('keydown', e => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        addButton.click();
                    }
                });
            });
        }
    },

    createDefaultUi: function (components = [], triggerTitle = '§F§l§a§g§r§T§i§t§l§e§r', newTitle = 'Display Name') {
        return {
            id: util.generateUniqueId(),
            triggerTitle,
            newTitle,
            title: newTitle, // Keep title for backward compatibility
            settings: this.normalizeSettings(),
            components: this.cloneComponents(components)
        };
    },

    resetFromCurrent: function (triggerTitle = '§F§l§a§g§r§T§i§t§l§e§r', newTitle = 'Display Name') {
        const ui = this.createDefaultUi(editor.getComponents(), triggerTitle, newTitle);
        this.uis = [ui];
        this.activeId = ui.id;
        this.renderList();

        this.loadActiveIntoEditor();
    },

    load: function (uiProject, fallbackComponents = []) {
        const importedUis = Array.isArray(uiProject?.uis) ? uiProject.uis : [];
        this.uis = importedUis.map(ui => {
            const title = ui.title ?? ui.newTitle ?? '';
            return {
                id: ui.id || util.generateUniqueId(),
                triggerTitle: ui.triggerTitle ?? title,
                newTitle: ui.newTitle ?? title,
                title,
                settings: this.normalizeSettings(ui.settings),
                components: this.cloneComponents(ui.components)
            };
        });

        if (this.uis.length === 0) {
            this.uis = [this.createDefaultUi(fallbackComponents)];
        }

        this.activeId = uiProject?.activeId || this.uis[0].id;
        if (!this.uis.some(ui => ui.id === this.activeId)) {
            this.activeId = this.uis[0].id;
        }

        this.loadActiveIntoEditor();
        this.renderList();
    },

    captureActive: function () {
        const active = this.getActiveUi();
        if (active) {
            active.components = this.cloneComponents(editor.getComponents());
        }
    },

    getActiveUi: function () {
        return this.uis.find(ui => ui.id === this.activeId) || null;
    },

    getExportUis: function () {
        // The code viewer and ZIP writer consume this view synchronously.
        // Only the current UI has unsaved changes in the editor.
        const current = editor.getComponents();
        return this.uis.map(ui => ui.id === this.activeId ? { ...ui, components: current } : ui);
    },

    toJSON: function () {
        return {
            activeId: this.activeId,
            uis: this.getExportUis()
        };
    },

    addUi: function (triggerTitle = '', newTitle = '') {
        let number = this.uis.length;
        const title = newTitle || triggerTitle;
        if (!triggerTitle) {
            const used = new Set(this.uis.map(ui => ui.triggerTitle));
            do {
                number++;
                triggerTitle = '§F§l§a§g§r§T§i§t§l§e§r' + this.insertSectionBeforeNumbers(number);
            } while (used.has(triggerTitle));
        }
        this.captureActive();
        const ui = this.createDefaultUi([], triggerTitle, title || `Display Name ${number}`);
        this.uis.push(ui);
        this.activeId = ui.id;
        this.loadActiveIntoEditor();
        this.renderList();
    },

    selectUi: function (id) {
        if (id === this.activeId) return;

        // Capture current UI settings before switching
        this.captureActive();

        // Switch to new UI
        this.activeId = id;

        // Load the new UI into editor
        this.loadActiveIntoEditor();

        this.renderList();
    },

    deleteUi: function (id) {
        if (this.uis.length <= 1) {
            alert('Keep at least one chest UI in the project.');
            return;
        }

        const index = this.uis.findIndex(ui => ui.id === id);
        if (index === -1) return;

        this.uis.splice(index, 1);
        if (this.activeId === id) {
            this.activeId = this.uis[Math.max(0, index - 1)].id;
            this.loadActiveIntoEditor();
        }
        this.renderList();
    },

    renameUi: function (id, title, type = 'title') {
        const ui = this.uis.find(item => item.id === id);
        if (!ui) return;

        // Allow empty string - don't trim if user wants empty title
        const processedTitle = title;

        if (type === 'trigger') {
            ui.triggerTitle = processedTitle;
        } else if (type === 'new') {
            ui.newTitle = processedTitle;
            ui.title = processedTitle; // Keep title in sync with new title for backward compatibility
        } else {
            ui.title = processedTitle;
            ui.triggerTitle = processedTitle;
            ui.newTitle = processedTitle;
        }

        if (this.activeId === ui.id) this.updateTitleDisplay(ui);
    },

    loadActiveIntoEditor() {
        const active = this.getActiveUi();
        if (!active) return;
        mobile.cancelPlacement();
        editor.replaceComponents(this.cloneComponents(active.components));
        util.applySettings(active.settings);
        this.updateTitleDisplay(active);
        editor.history = [];
        editor.historyIndex = -1;
        editor.saveState('Loaded chest UI');
    },

    updateTitleDisplay: function (ui) {
        const editorTitle = document.getElementById('editor-chest-title');
        const previewTitle = document.getElementById('preview-chest-title');
        const displayTitle = this.hasOwn(ui, 'newTitle') ? ui.newTitle : (this.hasOwn(ui, 'title') ? ui.title : '');

        if (editorTitle && ui.settings) {
            editorTitle.textContent = displayTitle;
            // Apply offset values directly (CSS provides base position)
            editorTitle.style.left = `${ui.settings.titleOffsetX ?? defaultSettings.titleOffsetX}px`;
            editorTitle.style.top = `${(ui.settings.titleOffsetY ?? defaultSettings.titleOffsetY) + 12}px`;
            editorTitle.style.fontSize = `${10 * (Number(ui.settings.titleFontScaleFactor) || defaultSettings.titleFontScaleFactor)}px`;
            editorTitle.style.color = util.rgbArrayToHex(ui.settings.titleColor || defaultSettings.titleColor);
        }

        if (previewTitle && ui.settings) {
            previewTitle.textContent = displayTitle;
            // Apply offset values directly (CSS provides base position)
            previewTitle.style.left = `${ui.settings.titleOffsetX ?? defaultSettings.titleOffsetX}px`;
            previewTitle.style.top = `${(ui.settings.titleOffsetY ?? defaultSettings.titleOffsetY) + 12}px`;
            previewTitle.style.fontSize = `${10 * (Number(ui.settings.titleFontScaleFactor) || defaultSettings.titleFontScaleFactor)}px`;
            previewTitle.style.color = util.rgbArrayToHex(ui.settings.titleColor || defaultSettings.titleColor);
        }
    },

    renderList: function () {
        const list = document.getElementById('chest-ui-list');
        if (!list) return;

        list.innerHTML = '';
        this.uis.forEach(ui => {
            const row = document.createElement('div');
            row.className = `chest-ui-row${ui.id === this.activeId ? ' active' : ''}`;
            row.innerHTML = `
                <button type="button" class="select-chest-ui" aria-pressed="${ui.id === this.activeId}" title="Edit this chest UI">${ui.id === this.activeId ? '✓' : 'Edit'}</button>
                <div class="chest-ui-titles">
                    <input class="chest-ui-trigger-title" value="${this.escapeAttribute(this.hasOwn(ui, 'triggerTitle') ? ui.triggerTitle : ui.title)}" title="Trigger title (condition)" placeholder="Trigger">
                    <input class="chest-ui-new-title" value="${this.escapeAttribute(this.hasOwn(ui, 'newTitle') ? ui.newTitle : ui.title)}" title="New title (display)" placeholder="Display">
                </div>
                <button class="delete-chest-ui" title="Delete chest UI">×</button>
            `;

            row.addEventListener('click', e => {
                if (!e.target.closest('.delete-chest-ui') && !e.target.classList.contains('chest-ui-trigger-title') && !e.target.classList.contains('chest-ui-new-title')) {
                    this.selectUi(ui.id);
                    mobile.closeDrawer();
                }
            });

            const triggerInput = row.querySelector('.chest-ui-trigger-title');
            const newInput = row.querySelector('.chest-ui-new-title');

            triggerInput.addEventListener('input', e => this.renameUi(ui.id, e.target.value, 'trigger'));

            newInput.addEventListener('input', e => this.renameUi(ui.id, e.target.value, 'new'));

            row.querySelector('.delete-chest-ui').addEventListener('click', e => {
                e.stopPropagation();
                this.deleteUi(ui.id);
            });

            list.appendChild(row);
        });
    },

    cloneComponents: function (components) {
        return JSON.parse(JSON.stringify(components || [])).map(component => {
            component.id = String(component.id || util.generateUniqueId());
            const componentType = componentTypes[component.type];
            if (componentType && componentType.defaultProps) {
                component.properties = {
                    ...componentType.defaultProps,
                    ...(component.properties || {})
                };
            }
            return jsonUiLayout.normalizeComponent(component);
        });
    },

    escapeAttribute: function (value) {
        return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    hasOwn: function (object, key) {
        return Object.prototype.hasOwnProperty.call(object || {}, key);
    },

    normalizeSettings: function (settings) {
        const result = {};
        for (const [key, fallback] of Object.entries(defaultSettings)) {
            const value = settings?.[key] ?? fallback;
            result[key] = typeof fallback === 'number' ? Number(value) : value;
        }
        return result;
    },

    insertSectionBeforeNumbers: function (number) {
        return String(number).split('').map(digit => `§${digit}`).join('');
    }
};

document.addEventListener('DOMContentLoaded', function () {
    propertiesPanel.init();
    editor.init();
    preview.init();
    templates.init();
    mobile.init();
    chestUiManager.init();
    setupActionButtons();
    setupSettingsModal();
    setupFoldablePanels();
    if (!loadSavedProject({ silent: true })) {
        chestUiManager.resetFromCurrent();
        templates.loadTemplate('vanilla');
    }

    document.getElementById('import-zip').addEventListener('click', function() {
        importZipProject();
    });

    setupCodeViewer();

    if (typeof releaseNotice !== 'undefined') {
        releaseNotice.init();
    }
});

function setupActionButtons() {
    function clearWorkspace() {
        mobile.cancelPlacement();
        imageManager.uploadedImages = {};
        editor.clearComponents();
        chestUiManager.resetFromCurrent();
    }
    document.getElementById('reset-button').addEventListener('click', () => {
        if (!confirm('Clear the editor and delete the project saved in this browser?')) return;
        util.saveToLocalStorage('minecraft_chest_ui_project', null);
        util.saveToLocalStorage('chest_ui_settings', defaultSettings);
        clearWorkspace();
    });
    document.getElementById('new-project').addEventListener('click', () => {
        if (confirm('Start a new project? Unsaved changes will be lost.')) clearWorkspace();
    });
    document.getElementById('save-project').addEventListener('click', () => {
        try {
            projectFormat.saveToBrowser();
            alert('Project saved!');
        } catch (e) {
            console.error('Error while saving project:', e);
            alert('Error saving project: ' + e.message);
        }
    });
    document.getElementById('load-project').addEventListener('click', () => {
        loadSavedProject();
    });

    // Setup export dropdown functionality
    setupExportDropdown();
}

function loadSavedProject(options = {}) {
    const silent = options.silent === true;

    try {
        const data = util.loadFromLocalStorage('minecraft_chest_ui_project');
        if (!data) {
            if (!silent) {
                alert('No saved project found. Use Save first.');
            }
            return false;
        }

        if (!projectFormat.apply(data, { silent })) {
            return false;
        }

        if (data.formatVersion !== projectFormat.FORMAT_VERSION) {
            projectFormat.persistLocal(projectFormat.buildFromEditor());
        }

        if (!silent) {
            alert('Project loaded successfully!');
        }
        return true;
    } catch (e) {
        console.error('Error loading project:', e);
        if (!silent) {
            alert('Error loading project: ' + e.message);
        }
        return false;
    }
}

function setupSettingsModal() {
    const settingsButton = document.getElementById('settings-button');
    const settingsModal = document.getElementById('settings-modal');
    const closeSettings = document.getElementById('close-settings');
    const cancelSettings = document.getElementById('cancel-settings');
    const saveSettings = document.getElementById('save-settings');
    const modalBackdrop = settingsModal.querySelector('.modal-backdrop');

    // Open settings modal
    settingsButton.addEventListener('click', () => {
        openSettingsModal();
    });

    // Close modal handlers
    const closeModal = () => {
        settingsModal.style.display = 'none';
    };

    closeSettings.addEventListener('click', closeModal);
    cancelSettings.addEventListener('click', closeModal);
    modalBackdrop.addEventListener('click', closeModal);

    // Handle background texture upload
    const uploadBackgroundBtn = document.getElementById('upload-background-btn');
    const backgroundUploadInput = document.getElementById('background-upload');
    const backgroundPreviewContainer = document.getElementById('background-preview-container');
    const customBackgroundPreview = document.getElementById('custom-background-preview');
    const dialogBackgroundInput = document.getElementById('dialog-background');
    const titleColorR = document.getElementById('title-color-r');
    const titleColorG = document.getElementById('title-color-g');
    const titleColorB = document.getElementById('title-color-b');
    const titleColorPreview = document.querySelector('.title-color-preview');
    const titleColorOptions = document.querySelectorAll('.title-color-picker .color-option');

    const setTitleColorInputs = (color) => {
        const nextColor = Array.isArray(color) ? color : defaultSettings.titleColor;
        if (titleColorR && titleColorR !== document.activeElement) titleColorR.value = nextColor[0];
        if (titleColorG && titleColorG !== document.activeElement) titleColorG.value = nextColor[1];
        if (titleColorB && titleColorB !== document.activeElement) titleColorB.value = nextColor[2];
        if (titleColorPreview) titleColorPreview.style.backgroundColor = util.rgbArrayToHex(nextColor);

        titleColorOptions.forEach(option => {
            option.classList.remove('selected');
            try {
                const optionColor = JSON.parse(option.getAttribute('data-color').replace(/'/g, '"'));
                if (JSON.stringify(optionColor) === JSON.stringify(nextColor)) {
                    option.classList.add('selected');
                }
            } catch (e) {
                console.error('Error parsing title color option', e);
            }
        });
    };

    titleColorOptions.forEach(option => {
        option.addEventListener('click', () => {
            try {
                setTitleColorInputs(JSON.parse(option.getAttribute('data-color').replace(/'/g, '"')));
            } catch (e) {
                console.error('Error parsing title color option', e);
            }
        });
    });

    [titleColorR, titleColorG, titleColorB].forEach(input => {
        if (input) {
            input.addEventListener('input', () => {
                setTitleColorInputs([
                    parseFloat(titleColorR.value) || 0,
                    parseFloat(titleColorG.value) || 0,
                    parseFloat(titleColorB.value) || 0
                ]);
            });
        }
    });

    uploadBackgroundBtn.addEventListener('click', () => backgroundUploadInput.click());
    backgroundUploadInput.addEventListener('change', async () => {
        const file = backgroundUploadInput.files[0];
        if (!file) return;
        backgroundUploadInput.value = '';
        saveSettings.disabled = true;
        try {
            const path = await imageManager.storeImage(file);
            dialogBackgroundInput.value = getExportTexturePath(path);
            dialogBackgroundInput.dataset.originalPath = path;
            backgroundPreviewContainer.style.display = 'block';
            customBackgroundPreview.style.backgroundImage = `url('${imageManager.getImageUrl(path)}')`;
        } catch (error) {
            alert(error.message);
        } finally {
            saveSettings.disabled = false;
        }
    });
    dialogBackgroundInput.addEventListener('input', () => {
        delete dialogBackgroundInput.dataset.originalPath;
        backgroundPreviewContainer.style.display = 'none';
    });

    // Save settings
    saveSettings.addEventListener('click', () => {
        dialogBackgroundInput.setCustomValidity(imageManager.isTexturePath(dialogBackgroundInput.value.trim())
            ? '' : 'Enter a Minecraft texture path without a file extension.');
        const invalidField = settingsModal.querySelector('input:invalid');
        if (invalidField) {
            invalidField.reportValidity();
            return;
        }
        const activeUi = chestUiManager.getActiveUi();
        if (!activeUi) {
            alert('No active chest UI to save settings to.');
            return;
        }

        const parsedHeight = parseInt(document.getElementById('main-panel-height').value);
        const parsedLayer = parseInt(document.getElementById('main-panel-layer').value);
        const parsedTitleOffsetX = parseInt(document.getElementById('title-offset-x').value);
        const parsedTitleOffsetY = parseInt(document.getElementById('title-offset-y').value);
        const parsedTitleFontScale = parseFloat(document.getElementById('title-font-scale-factor').value);
        const height = Number.isFinite(parsedHeight) ? Math.max(105, Math.min(400, parsedHeight)) : defaultSettings.mainPanelHeight;
        const layer = Number.isFinite(parsedLayer) ? parsedLayer : defaultSettings.mainPanelLayer;
        const titleOffsetX = Number.isFinite(parsedTitleOffsetX) ? parsedTitleOffsetX : defaultSettings.titleOffsetX;
        const titleOffsetY = Number.isFinite(parsedTitleOffsetY) ? parsedTitleOffsetY : defaultSettings.titleOffsetY;
        const titleFontScaleFactor = Number.isFinite(parsedTitleFontScale) ? parsedTitleFontScale : defaultSettings.titleFontScaleFactor;
        const titleColor = [
            parseFloat(document.getElementById('title-color-r').value) || 0,
            parseFloat(document.getElementById('title-color-g').value) || 0,
            parseFloat(document.getElementById('title-color-b').value) || 0
        ];
        const showCloseButton = document.getElementById('show-close-button').checked;
        let dialogBackground = dialogBackgroundInput.value.trim() || defaultSettings.dialogBackground;

        // Check if this is an uploaded image and get the original path
        const originalPath = dialogBackgroundInput.getAttribute('data-original-path');
        if (originalPath) {
            dialogBackground = originalPath;
        }

        // Update active UI settings
        activeUi.settings = {
            mainPanelHeight: height,
            mainPanelLayer: layer,
            titleOffsetX: titleOffsetX,
            titleOffsetY: titleOffsetY,
            titleFontScaleFactor: titleFontScaleFactor,
            titleColor: titleColor,
            dialogBackground: dialogBackground,
            showCloseButton: showCloseButton
        };

        // Update preview with new settings
        preview.updatePreviewWithSettings(editor.getComponents(), activeUi.settings);

        // Apply settings to the preview canvas
        util.applySettings(activeUi.settings);
        chestUiManager.updateTitleDisplay(activeUi);

        editor.saveState('Apply settings');
        try {
            projectFormat.saveToBrowser();
        } catch (error) {
            alert('Settings applied. ' + error.message);
            closeModal();
            return;
        }

        closeModal();
        alert('Settings applied successfully!');
    });
}

function openSettingsModal() {
    const settingsModal = document.getElementById('settings-modal');
    const activeUi = chestUiManager.getActiveUi();

    if (!activeUi) {
        alert('Please select a chest UI first.');
        return;
    }

    const settings = { ...defaultSettings, ...activeUi.settings };

    // Populate current values from active UI
    document.getElementById('main-panel-height').value = settings.mainPanelHeight;
    document.getElementById('main-panel-layer').value = settings.mainPanelLayer;
    document.getElementById('title-offset-x').value = settings.titleOffsetX;
    document.getElementById('title-offset-y').value = settings.titleOffsetY;
    document.getElementById('title-font-scale-factor').value = settings.titleFontScaleFactor ?? defaultSettings.titleFontScaleFactor;
    const titleColor = settings.titleColor || defaultSettings.titleColor;
    document.getElementById('title-color-r').value = titleColor[0];
    document.getElementById('title-color-g').value = titleColor[1];
    document.getElementById('title-color-b').value = titleColor[2];
    const titleColorPreview = document.querySelector('.title-color-preview');
    if (titleColorPreview) {
        titleColorPreview.style.backgroundColor = util.rgbArrayToHex(titleColor);
    }
    document.querySelectorAll('.title-color-picker .color-option').forEach(option => {
        option.classList.remove('selected');
        try {
            const optionColor = JSON.parse(option.getAttribute('data-color').replace(/'/g, '"'));
            if (JSON.stringify(optionColor) === JSON.stringify(titleColor)) {
                option.classList.add('selected');
            }
        } catch (e) {
            console.error('Error parsing title color option', e);
        }
    });
    document.getElementById('show-close-button').checked = settings.showCloseButton !== false;

    const dialogBackgroundInput = document.getElementById('dialog-background');
    const backgroundPreviewContainer = document.getElementById('background-preview-container');
    const customBackgroundPreview = document.getElementById('custom-background-preview');

    // Handle uploaded background image
    if (settings.dialogBackground && imageManager.isUploadedImage(settings.dialogBackground)) {
        const imageName = settings.dialogBackground.replace('user_uploaded:', '');
        const minecraftPath = `textures/ui/custom/${imageName}`;

        dialogBackgroundInput.value = minecraftPath;
        dialogBackgroundInput.setAttribute('data-original-path', settings.dialogBackground);

        // Show preview
        backgroundPreviewContainer.style.display = 'block';
        customBackgroundPreview.style.backgroundImage = `url('${imageManager.getImageUrl(settings.dialogBackground)}')`;
        customBackgroundPreview.style.backgroundSize = 'cover';
        customBackgroundPreview.style.backgroundPosition = 'center';
        customBackgroundPreview.style.width = '100%';
        customBackgroundPreview.style.height = '80px';
        customBackgroundPreview.style.border = '1px solid var(--mc-border)';
        customBackgroundPreview.style.borderRadius = '4px';
    } else {
        dialogBackgroundInput.value = settings.dialogBackground || defaultSettings.dialogBackground;
        dialogBackgroundInput.removeAttribute('data-original-path');
        backgroundPreviewContainer.style.display = 'none';
    }

    settingsModal.style.display = 'flex';
}

function setupFoldablePanels() {

    const panels = document.querySelectorAll('.panel');


    panels.forEach(panel => {
        const header = panel.querySelector('.panel-header');
        const foldButton = panel.querySelector('.fold-button');

        if (!header || !foldButton) return;


        const panelClass = Array.from(panel.classList)
            .find(cls => cls !== 'panel');

        const panelId = panelClass || panel.parentElement.className;
        const isFolded = util.loadFromLocalStorage(`panel_${panelId}_folded`) === true;

        if (isFolded) {
            panel.classList.add('folded');
        }

        const toggleFold = e => {
            e.preventDefault();
            e.stopPropagation();
            panel.classList.toggle('folded');
            util.saveToLocalStorage(
                `panel_${panelId}_folded`,
                panel.classList.contains('folded')
            );

        };


        foldButton.addEventListener('click', toggleFold);


        header.addEventListener('click', (e) => {
            if (mobile.isMobileViewport()) return;
            // Don't toggle if clicking on the fold button itself (prevents double toggle)
            if (e.target.classList.contains('fold-button') || e.target.closest('.fold-button')) {
                return;
            }

            if (e.target === header || e.target.tagName === 'H3') {
                toggleFold(e);
            }
        });
    });
    const propertiesPanel = document.querySelector('.properties-panel');
    if (propertiesPanel) {
        propertiesPanel.classList.remove('folded');

    }
}

function setupExportDropdown() {
    const exportButton = document.getElementById('export-json');
    const exportDropdown = document.getElementById('export-dropdown');
    const exportItems = exportDropdown.querySelectorAll('.export-dropdown-item');

    // Toggle dropdown on button click
    exportButton.addEventListener('click', (e) => {
        e.stopPropagation();
        const isVisible = exportDropdown.style.display === 'block';
        exportDropdown.style.display = isVisible ? 'none' : 'block';
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!exportButton.contains(e.target) && !exportDropdown.contains(e.target)) {
            exportDropdown.style.display = 'none';
        }
    });

    // Handle dropdown item clicks
    exportItems.forEach(item => {
        item.addEventListener('click', () => {
            const action = item.getAttribute('data-action');
            exportDropdown.style.display = 'none';

            if (action === 'zip') {
                exportAsZip();
            } else if (action === 'code') {
                viewAsCode();
            }
        });
    });
}

function exportAsZip() {
    if (typeof exporter !== 'undefined' && exporter.exportProject) {
        exporter.exportProject();
    } else {
        console.error('Exporter module not loaded properly');
        alert('Export functionality is not available. Please refresh the page and try again.');
    }
}

function viewAsCode() {
    try {
        const json = preview.generateProjectJSON(defaultSettings, chestUiManager.getExportUis());

        window.generatedJSON = exporter.getExportFiles(json);

        // Display in modal (default to full view)
        const modal = document.getElementById('code-viewer-modal');
        displayCodeView('custom_chest_ui.json');
        modal.style.display = 'flex';

        // Reset tab selection
        document.querySelectorAll('.code-tab').forEach(tab => {
            tab.classList.toggle('active', tab.getAttribute('data-view') === 'custom_chest_ui.json');
        });

    } catch (error) {
        console.error('Error generating code:', error);
        alert('Error generating code: ' + error.message);
    }
}

function displayCodeView(view) {
    const codeDisplay = document.getElementById('json-code-display');

    if (!window.generatedJSON) return;

    codeDisplay.textContent = JSON.stringify(window.generatedJSON[view], null, 2);
    codeDisplay.scrollTop = 0;

    // Store current view for copy function
    window.currentCodeView = view;
}

function setupCodeViewer() {
    const modal = document.getElementById('code-viewer-modal');
    const closeBtn = document.getElementById('close-code-viewer');
    const copyBtn = document.getElementById('copy-code-btn');
    const copyStatus = document.getElementById('copy-status');
    const backdrop = modal.querySelector('.modal-backdrop');
    const codeTabs = document.querySelectorAll('.code-tab');

    // Close modal handlers
    const closeModal = () => {
        modal.style.display = 'none';
    };

    closeBtn.addEventListener('click', closeModal);
    backdrop.addEventListener('click', closeModal);

    // Tab switching
    codeTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const view = tab.getAttribute('data-view');

            // Update active tab
            codeTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            // Display the selected view
            displayCodeView(view);
        });
    });

    // Copy to clipboard
    copyBtn.addEventListener('click', async () => {
        const codeDisplay = document.getElementById('json-code-display');
        const code = codeDisplay.textContent;

        try {
            await navigator.clipboard.writeText(code);
            copyStatus.textContent = 'Copied!';
            copyStatus.classList.add('show');

            setTimeout(() => {
                copyStatus.classList.remove('show');
            }, 2000);
        } catch (err) {
            console.error('Failed to copy:', err);
            // Fallback for older browsers
            const textArea = document.createElement('textarea');
            textArea.value = code;
            textArea.style.position = 'fixed';
            textArea.style.left = '-999999px';
            document.body.appendChild(textArea);
            textArea.select();
            try {
                document.execCommand('copy');
                copyStatus.textContent = 'Copied!';
                copyStatus.classList.add('show');

                setTimeout(() => {
                    copyStatus.classList.remove('show');
                }, 2000);
            } catch (err2) {
                alert('Failed to copy code. Please copy manually.');
            }
            document.body.removeChild(textArea);
        }
    });
}
