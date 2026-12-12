const propertiesPanel = {

    selectedComponent: null,
    container: null,
    init: function () {
        this.container = document.getElementById('properties-container');
        this.propertiesContainer = this.container;  // Keep backward compatibility
    },
    showMultiSelectProperties: function (components) {
        if (!this.container) return;
        
        this.container.innerHTML = '';
        
        if (!components || components.length === 0) {
            this.container.innerHTML = '<p class="no-selection">No component selected</p>';
            return;
        }

        const info = document.createElement('div');
        info.className = 'multi-select-info';
        info.innerHTML = `
            <h4>Multiple Components Selected</h4>
            <p>${components.length} components selected</p>
            <p class="help-text">Use arrow keys to move all selected components by 1px. Click on canvas to deselect.</p>
        `;
        this.container.appendChild(info);
    },
    showPropertiesFor: function (component) {
        this.selectedComponent = component;

        if (!component) {
            this.propertiesContainer.innerHTML = '<p class="no-selection">No component selected</p>';
            return;
        }

        const componentType = componentTypes[component.type];
        if (!componentType || !componentType.template) {
            this.propertiesContainer.innerHTML = '<p>No properties available for this component</p>';
            return;
        }


        const template = document.querySelector(componentType.template);
        if (!template) {
            console.error(`Template ${componentType.template} not found`);
            return;
        }


        const fragment = document.importNode(template.content, true);


        this.setInputValues(fragment, component);


        this.setupEventListeners(fragment, component);


        this.propertiesContainer.innerHTML = '';
        this.propertiesContainer.appendChild(fragment);
        if (!mobile.isMobileViewport()) {
            const panel = this.container.closest('.properties-panel');
            panel.classList.remove('folded');
            panel.scrollIntoView({ block: 'nearest' });
        }
    },
    setInputValues: function (fragment, component) {
        this.addLayoutControls(fragment, component);

        const xInput = fragment.querySelector('[data-property="x"]');
        const yInput = fragment.querySelector('[data-property="y"]');

        if (xInput) xInput.value = component.x;
        if (yInput) yInput.value = component.y;


        const widthInput = fragment.querySelector('[data-property="width"]');
        const heightInput = fragment.querySelector('[data-property="height"]');

        if (widthInput) widthInput.value = component.width;
        if (heightInput) heightInput.value = component.height;


        Object.keys(component.properties).forEach(propName => {
            const input = fragment.querySelector(`[data-property="${propName}"]`);
            if (!input) return;

            const propValue = component.properties[propName];
            if (propName === 'slot_highlight_texture' && propValue === 'textures/ui/slot_highlight') {
                component.properties[propName] = defaultSlotTextures.highlight;
            }

            if (input.type === 'checkbox') {
                input.checked = !!component.properties[propName];
            } else if (input.tagName === 'SELECT') {
                input.value = component.properties[propName];
            } else if (input.type === 'range') {
                input.value = component.properties[propName];
                const display = input.nextElementSibling;
                if (display && display.classList.contains('value-display')) {
                    display.textContent = util.formatNumber(component.properties[propName]);
                }
            } else {
                input.value = component.properties[propName];
            }
        });


        if (component.properties.color) {
            const colorOptions = fragment.querySelectorAll('.color-option');
            colorOptions.forEach(option => {
                const colorData = option.getAttribute('data-color');
                try {
                    const colorArray = JSON.parse(colorData.replace(/'/g, '"'));
                    if (JSON.stringify(colorArray) === JSON.stringify(component.properties.color)) {
                        option.classList.add('selected');
                    }
                } catch (e) {
                    console.error('Error parsing color data', e);
                }
            });
        }

        if (component.type === 'label' && component.properties.color) {
            const colorR = fragment.querySelector('[data-property="color-r"]');
            const colorG = fragment.querySelector('[data-property="color-g"]');
            const colorB = fragment.querySelector('[data-property="color-b"]');
            const colorPreview = fragment.querySelector('.color-preview');

            if (colorR) colorR.value = component.properties.color[0];
            if (colorG) colorG.value = component.properties.color[1];
            if (colorB) colorB.value = component.properties.color[2];

            if (colorPreview) {
                const colorHex = util.rgbArrayToHex(component.properties.color);
                colorPreview.style.backgroundColor = colorHex;
            }
        }

        if ((component.type === 'button' || component.type === 'tab') && component.properties.label_color) {
            const colorR = fragment.querySelector('[data-property="label_color-r"]');
            const colorG = fragment.querySelector('[data-property="label_color-g"]');
            const colorB = fragment.querySelector('[data-property="label_color-b"]');
            const colorPreview = fragment.querySelector('.button-label-color-preview');

            if (colorR) colorR.value = component.properties.label_color[0];
            if (colorG) colorG.value = component.properties.label_color[1];
            if (colorB) colorB.value = component.properties.label_color[2];

            if (colorPreview) {
                const colorHex = util.rgbArrayToHex(component.properties.label_color);
                colorPreview.style.backgroundColor = colorHex;
            }
        }
    },

    addLayoutControls: function (fragment, component) {
        if (!fragment || fragment.querySelector('.layout-anchor-group')) return;
        jsonUiLayout.normalizeComponent(component);

        const firstGroup = fragment.querySelector('.property-group');
        if (!firstGroup) return;

        const anchorLabels = {
            top_left: 'Top left',
            top_middle: 'Top middle',
            top_right: 'Top right',
            left_middle: 'Left middle',
            center: 'Center',
            right_middle: 'Right middle',
            bottom_left: 'Bottom left',
            bottom_middle: 'Bottom middle',
            bottom_right: 'Bottom right'
        };
        const options = Object.keys(jsonUiLayout.anchors)
            .map(anchor => `<option value="${anchor}">${anchorLabels[anchor]}</option>`)
            .join('');

        const group = document.createElement('div');
        group.className = 'property-group layout-anchor-group';
        group.innerHTML = `
            <h4>Bedrock Layout</h4>
            <div class="property">
                <label>Anchor From:</label>
                <select data-layout-property="anchor_from">${options}</select>
            </div>
            <div class="property">
                <label>Anchor To:</label>
                <select data-layout-property="anchor_to">${options}</select>
            </div>
            <p class="help-text">Anchor From picks the point on the chest. Anchor To picks the point on this component. Changing either keeps the component in place.</p>
        `;
        firstGroup.parentNode.insertBefore(group, firstGroup);

        const xLabel = firstGroup.querySelector('[data-property="x"]')?.closest('.property')?.querySelector('label');
        const yLabel = firstGroup.querySelector('[data-property="y"]')?.closest('.property')?.querySelector('label');
        if (xLabel) xLabel.textContent = 'Offset X:';
        if (yLabel) yLabel.textContent = 'Offset Y:';

        const hasWidth = !!fragment.querySelector('[data-property="width"]');
        const hasHeight = !!fragment.querySelector('[data-property="height"]');
        if (!hasWidth || !hasHeight) {
            const sizeGroup = document.createElement('div');
            sizeGroup.className = 'property-group';
            sizeGroup.innerHTML = `
                <h4>Size</h4>
                ${hasWidth ? '' : '<div class="property"><label>Width:</label><input type="number" min="1" step="1" data-property="width" class="size-input"></div>'}
                ${hasHeight ? '' : '<div class="property"><label>Height:</label><input type="number" min="1" step="1" data-property="height" class="size-input"></div>'}
            `;
            firstGroup.parentNode.insertBefore(sizeGroup, firstGroup.nextSibling);
        }

        group.querySelector('[data-layout-property="anchor_from"]').value = component.anchor_from;
        group.querySelector('[data-layout-property="anchor_to"]').value = component.anchor_to;
    },

    setupEventListeners: function (fragment, component) {
        const xInput = fragment.querySelector('[data-property="x"]');
        const yInput = fragment.querySelector('[data-property="y"]');

        if (xInput) {
            xInput.addEventListener('input', e => {
                component.x = Number.parseFloat(e.target.value) || 0;
                editor.updateComponentPosition(component);
            });
        }

        if (yInput) {
            yInput.addEventListener('input', e => {
                component.y = Number.parseFloat(e.target.value) || 0;
                editor.updateComponentPosition(component);
            });
        }

        const anchorFromInput = fragment.querySelector('[data-layout-property="anchor_from"]');
        const anchorToInput = fragment.querySelector('[data-layout-property="anchor_to"]');
        const updateAnchors = () => {
            const parentSize = jsonUiLayout.getParentSize(editor.canvas);
            jsonUiLayout.setAnchorsPreservingPosition(
                component,
                anchorFromInput?.value || component.anchor_from,
                anchorToInput?.value || component.anchor_to,
                parentSize
            );
            editor.updateComponent(component);
            if (xInput) xInput.value = component.x;
            if (yInput) yInput.value = component.y;
            if (anchorFromInput) anchorFromInput.value = component.anchor_from;
            if (anchorToInput) anchorToInput.value = component.anchor_to;
        };
        anchorFromInput?.addEventListener('change', updateAnchors);
        anchorToInput?.addEventListener('change', updateAnchors);

        const widthInput = fragment.querySelector('[data-property="width"]');
        const heightInput = fragment.querySelector('[data-property="height"]');

        if (widthInput) {
            widthInput.addEventListener('input', e => {
                component.width = Math.max(1, Number.parseFloat(e.target.value) || componentTypes[component.type].defaultWidth);
                editor.updateComponent(component);
            });
        }

        if (heightInput) {
            heightInput.addEventListener('input', e => {
                component.height = Math.max(1, Number.parseFloat(e.target.value) || componentTypes[component.type].defaultHeight);
                editor.updateComponent(component);
            });
        }

        const propertyInputs = fragment.querySelectorAll('[data-property]');
        propertyInputs.forEach(input => {
            const propName = input.getAttribute('data-property');
            if (propName === 'x' || propName === 'y' || propName === 'width' || propName === 'height' ||
                propName === 'target_collection_index' || propName.startsWith('label_color-') || propName.startsWith('color-')) {
                return;
            }

            if (input.type === 'checkbox') {
                input.addEventListener('change', e => {
                    component.properties[propName] = e.target.checked;
                    editor.updateComponent(component);
                });
            } else if (input.tagName === 'SELECT') {
                input.addEventListener('change', e => {
                    component.properties[propName] = e.target.value;
                    editor.updateComponent(component);
                });
            } else if (input.type === 'range') {
                input.addEventListener('input', e => {
                    const value = parseFloat(e.target.value);
                    component.properties[propName] = value;
                    const display = input.nextElementSibling;
                    if (display && display.classList.contains('value-display')) {
                        display.textContent = util.formatNumber(value);
                    }
                    editor.updateComponent(component);
                });
            } else {
                input.addEventListener('input', e => {
                    if ((propName.includes('texture') || propName === 'picture') &&
                        !imageManager.isTexturePath(e.target.value)) {
                        e.target.setCustomValidity('Use a Minecraft texture path or an uploaded image path.');
                        return;
                    }
                    e.target.setCustomValidity('');
                    if (input.type === 'number') {
                        let value = Number.parseFloat(e.target.value);
                        if (!Number.isFinite(value)) return;
                        if (input.min !== '') value = Math.max(value, Number(input.min));
                        if (input.max !== '') value = Math.min(value, Number(input.max));
                        if (['collection_index', 'preview_slots', 'toggle_index'].includes(propName)) value = Math.trunc(value);
                        component.properties[propName] = value;
                    } else {
                        component.properties[propName] = e.target.value;
                    }
                    editor.updateComponent(component);
                });
            }
        });

        if (component.type === 'button') {
            const targetSelect = fragment.querySelector('[data-property="target_collection_index"]');
            const targetIndexInput = fragment.querySelector('.target-slot-index-input');
            if (targetSelect && targetIndexInput) {
                const indexes = [...new Set(editor.getComponents()
                    .filter(current => current.id !== component.id && current.properties && 'collection_index' in current.properties)
                    .map(current => Number(current.properties.collection_index))
                    .filter(index => Number.isFinite(index) && index >= 0))]
                    .sort((a, b) => a - b);

                const currentTarget = Number(component.properties.target_collection_index) || 0;
                targetSelect.innerHTML = indexes.length
                    ? indexes.map(index => `<option value="${index}">Slot ${index}</option>`).join('')
                    : '<option value="">No slots</option>';
                targetSelect.value = indexes.includes(currentTarget) ? String(currentTarget) : '';
                targetIndexInput.value = String(currentTarget);

                targetSelect.addEventListener('change', e => {
                    if (e.target.value === '') return;

                    component.properties.target_collection_index = Number(e.target.value);
                    targetIndexInput.value = e.target.value;
                    editor.updateComponent(component);
                });

                targetIndexInput.addEventListener('input', e => {
                    const value = Math.max(0, parseInt(e.target.value, 10) || 0);
                    component.properties.target_collection_index = value;
                    targetSelect.value = indexes.includes(value) ? String(value) : '';
                    editor.updateComponent(component);
                });
            }

        }

        const colorKey = component.type === 'label' ? 'color' : 'label_color';
        const swatches = fragment.querySelectorAll('.color-option');
        if (swatches.length) {
            const channels = ['r', 'g', 'b'].map(channel =>
                fragment.querySelector(`[data-property="${colorKey}-${channel}"]`));
            const preview = fragment.querySelector('.color-preview');
            const updateColor = color => {
                component.properties[colorKey] = color;
                if (preview) preview.style.backgroundColor = util.rgbArrayToHex(color);
                swatches.forEach(option => option.classList.toggle('selected',
                    JSON.stringify(JSON.parse(option.dataset.color)) === JSON.stringify(color)));
                editor.updateComponent(component);
            };
            channels.forEach(input => input.addEventListener('input', () => {
                updateColor(channels.map(field => Math.min(1, Math.max(0, Number(field.value) || 0))));
            }));
            swatches.forEach(option => option.addEventListener('click', () => {
                const color = JSON.parse(option.dataset.color);
                channels.forEach((field, i) => { field.value = color[i]; });
                updateColor(color);
                editor.saveState('Change color');
            }));
        }

        for (const field of propertyInputs) {
            const name = field.dataset.property;
            if (name.includes('texture') || name === 'picture') this.setupTextureUpload(field, component);
        }
        const background = fragment.querySelector('[data-property="show_background"]');
        if (background) {
            const row = fragment.querySelector('[data-property="scroll_background_image_texture"]').closest('.property');
            const update = () => { row.hidden = !background.checked; };
            background.addEventListener('change', update);
            update();
        }
        fragment.querySelectorAll('input:not([type=file]), select, textarea').forEach(input => {
            const label = input.closest('.property')?.querySelector('label');
            if (label) input.setAttribute('aria-label', label.textContent.replace(/:$/, ''));
            input.addEventListener('change', () => {
                if (!input.validity.valid && input.type === 'number') {
                    const key = input.dataset.property;
                    input.value = component[key] ?? component.properties[key] ?? input.value;
                }
                editor.saveState('Edit component properties');
                editor.updateComponentList();
            });
        });
    },

    setupTextureUpload(input, component) {
        const name = input.dataset.property;
        const row = input.closest('.property');
        if (!row.querySelector('.image-upload-container')) {
            row.insertAdjacentHTML('beforeend', `
                <div class="image-upload-container">
                    <button type="button" class="upload-image-btn">Upload image</button>
                    <input type="file" class="image-upload" accept="image/*" hidden>
                </div>`);
        }
        const fileInput = row.querySelector('.image-upload');
        const button = row.querySelector('.image-upload-container button');
        const thumbnail = document.createElement('img');
        thumbnail.className = 'texture-preview';
        thumbnail.alt = 'Uploaded texture';
        row.appendChild(thumbnail);
        const refresh = () => {
            const path = component.properties[name];
            thumbnail.hidden = !imageManager.isUploadedImage(path);
            if (!thumbnail.hidden) {
                thumbnail.src = imageManager.getImageUrl(path);
                input.value = getExportTexturePath(path);
            }
        };
        refresh();
        input.addEventListener('change', refresh);
        button.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', async () => {
            const file = fileInput.files[0];
            if (!file) return;
            fileInput.value = '';
            try {
                const path = await imageManager.storeImage(file);
                if (!editor.components.includes(component)) return;
                component.properties[name] = path;
                input.setCustomValidity('');
                refresh();
                editor.updateComponent(component);
                editor.saveState('Upload texture');
            } catch (error) {
                alert(error.message);
            }
        });
    },

    clear: function () {
        this.selectedComponent = null;
        this.propertiesContainer.innerHTML = '<p class="no-selection">No component selected</p>';
    }
};
