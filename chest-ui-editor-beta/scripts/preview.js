const preview = {
    zoomLevel: 1,
    elements: new Map(),

    init() {
        this.previewContainer = document.getElementById('preview-component-container');
        this.previewCanvas = document.getElementById('preview-canvas');
        this.setupZoom();
        this.previewContainer.addEventListener('click', event => {
            const tab = event.target.closest('.tab');
            if (tab) editor.selectComponent(editor.getComponentById(tab.dataset.id));
            const slot = event.target.closest('.dynamic-grid-slot, .container-item, .container-item-with-picture, .container-type');
            const selected = this.previewContainer.querySelector('.slot-selected');
            selected?.classList.remove('slot-selected');
            if (slot && slot !== selected) slot.classList.add('slot-selected');
        });
    },

    updatePreview(components) {
        this.updatePreviewWithSettings(components, chestUiManager.getActiveUi()?.settings || defaultSettings);
    },

    updatePreviewWithSettings(components, settings) {
        this.applyBackgroundToPreview(settings);
        this.renderComponents(components);
    },

    createElement(component, parentSize) {
        const template = document.createElement('template');
        template.innerHTML = componentTypes[component.type].renderPreview(component).trim();
        const element = template.content.firstElementChild;
        element.dataset.id = component.id;
        element.style.zIndex = component.zIndex || 0;
        jsonUiLayout.applyToElement(element, component, this.previewContainer, parentSize);
        const props = component.properties;
        if (props.slot_selected_texture) {
            const path = getExportTexturePath(props.slot_selected_texture) === defaultSlotTextures.selected
                ? defaultSlotTextures.selected : props.slot_selected_texture;
            element.style.setProperty('--selected-slot', `url("${imageManager.getImageUrl(path)}")`);
            element.style.setProperty('--highlight-slot', `url("${imageManager.getImageUrl(props.slot_highlight_texture || defaultSlotTextures.highlight)}")`);
        }
        if (component.type === 'dynamic_grid') {
            const content = element.querySelector('.dynamic-grid-content');
            const thumb = element.querySelector('.fake-scrollbar-thumb');
            if (thumb) content.addEventListener('scroll', () => {
                thumb.style.top = `${100 * content.scrollTop / content.scrollHeight}%`;
            });
        }
        this.elements.set(component.id, element);
        return element;
    },

    renderComponents(components) {
        this.elements.clear();
        const fragment = document.createDocumentFragment();
        const parentSize = jsonUiLayout.getParentSize(this.previewContainer);
        const activeId = editor.getActiveTab()?.id;
        for (const component of components) {
            if (activeId && component.properties.tab_parent_id && component.properties.tab_parent_id !== activeId) continue;
            fragment.appendChild(this.createElement(component, parentSize));
        }
        this.previewContainer.replaceChildren(fragment);
    },

    updateComponent(component) {
        // An edit only invalidates its own markup. Preserve scroll positions in other grids.
        const element = this.elements.get(component.id);
        if (element) element.replaceWith(this.createElement(component));
    },

    updatePosition(component, parentSize) {
        const element = this.elements.get(component.id);
        if (element) jsonUiLayout.applyToElement(element, component, this.previewContainer, parentSize);
    },

    generateProjectJSON(settings, chestUis) {
        return jsonUi.generate(chestUis?.length ? chestUis : [{
            title: '§F§l§a§g§r§T§i§t§l§e§r',
            settings: settings || defaultSettings,
            components: editor.getComponents()
        }]);
    },

    applyBackgroundToPreview: function (settings) {
        if (!settings) return;

        // Apply background directly to the chest panel
        const chestPanel = document.querySelector('.preview-canvas .chest-panel');
        if (!chestPanel) return;

        chestPanel.style.imageRendering = 'pixelated';

        // Handle close button visibility
        const closeButton = chestPanel.querySelector('.chest-close-button');
        if (closeButton) {
            closeButton.style.display = settings.showCloseButton !== false ? 'block' : 'none';
        }

        if (!settings.dialogBackground) return;

        // Check if it's an uploaded image
        if (settings.dialogBackground !== defaultSettings.dialogBackground) {
            const imageUrl = imageManager.getImageUrl(settings.dialogBackground);
            chestPanel.style.backgroundImage = `url('${imageUrl}')`;
            chestPanel.style.backgroundSize = '100% 100%';
            chestPanel.style.backgroundPosition = 'center';
            chestPanel.style.backgroundRepeat = 'no-repeat';
            // Override border-image that might interfere
            chestPanel.style.borderImageSource = 'none';
            chestPanel.style.borderImageSlice = 'initial';
            chestPanel.style.borderImageWidth = 'initial';
        } else {
            // For regular texture paths, restore default background
            chestPanel.style.backgroundImage = '';
            chestPanel.style.backgroundColor = 'var(--mc-panel-bg)';
            // Restore default border-image
            chestPanel.style.borderImageSource = "url('https://raw.githubusercontent.com/Mojang/bedrock-samples/main/resource_pack/textures/ui/dialog_background_opaque.png')";
            chestPanel.style.borderImageSlice = '4 fill';
            chestPanel.style.borderImageWidth = '4px';
        }
    },

    applyCloseButtonToEditor(settings) {
        const button = document.querySelector('.editor-canvas .chest-close-button');
        if (button) button.style.display = settings.showCloseButton === false ? 'none' : 'block';
    },

    setupZoom: function () {
        const zoomControls = document.createElement('div');
        zoomControls.className = 'zoom-controls';
        zoomControls.innerHTML = `
            <button id="preview-zoom-out" class="zoom-btn" title="Zoom Out">−</button>
            <button id="preview-zoom-level" class="zoom-level" title="Fit preview">100%</button>
            <button id="preview-zoom-in" class="zoom-btn" title="Zoom In">+</button>
            <button id="preview-zoom-reset" class="zoom-btn" title="Reset Zoom">↺</button>
        `;

        const controlsContainer = document.querySelector('.preview-area .panel-header .preview-controls-container');
        if (controlsContainer) {
            const foldButton = controlsContainer.querySelector('.fold-button');
            if (foldButton) {
                controlsContainer.insertBefore(zoomControls, foldButton);
            } else {
                controlsContainer.appendChild(zoomControls);
            }
        } else {
            const headerControls = document.querySelector('.preview-area .panel-header');
            if (headerControls) {
                headerControls.appendChild(zoomControls);
            }
        }

        document.getElementById('preview-zoom-in').addEventListener('click', () => this.adjustZoom(0.1));
        document.getElementById('preview-zoom-out').addEventListener('click', () => this.adjustZoom(-0.1));
        document.getElementById('preview-zoom-reset').addEventListener('click', () => this.setZoom(1));

        this.previewCanvas.addEventListener('wheel', e => {
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const delta = e.deltaY > 0 ? -0.1 : 0.1;
                this.adjustZoom(delta);
            }
        });
    },

    setZoom: function (level, manual = true) {
        this.manualZoom = manual;
        this.zoomLevel = level;
        this.applyZoom();
        this.updateZoomDisplay();
    },

    adjustZoom: function (delta) {
        const newZoom = Math.max(0.25, Math.min(3, this.zoomLevel + delta));
        this.setZoom(newZoom);
    },

    applyZoom() {
        util.zoomCanvas(this.previewCanvas, this.zoomLevel);
    },

    updateZoomDisplay: function () {
        const display = document.getElementById('preview-zoom-level');
        if (display) {
            display.textContent = `${Math.round(this.zoomLevel * 100)}%`;
        }
    }
};
