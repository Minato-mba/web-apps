/**
 * Chest UI Editor project format (browser save/load and ZIP chest_ui_data.json).
 * Bump FORMAT_VERSION when making breaking changes.
 * Imports support v2 and v3. Saves always use FORMAT_VERSION.
 */
const projectFormat = {
    FORMAT_VERSION: 3,
    FORMAT_LABEL: '3.0.0',

    build: function ({ components, uiProject = null, settings = null, uploadedImages = null }) {
        const payload = {
            formatVersion: this.FORMAT_VERSION,
            formatLabel: this.FORMAT_LABEL,
            anchorConvention: 'bedrock',
            exportedAt: Date.now(),
            components: components || [],
            uiProject: uiProject
        };

        if (settings !== null && settings !== undefined) {
            payload.settings = settings;
        }

        if (uploadedImages !== null && uploadedImages !== undefined) {
            payload.uploadedImages = uploadedImages;
        }

        return payload;
    },

    buildFromEditor: function () {
        const cleanComponents = editor.getComponents().map(component => ({
            id: component.id,
            type: component.type,
            x: component.x,
            y: component.y,
            width: component.width,
            height: component.height,
            anchor_from: component.anchor_from,
            anchor_to: component.anchor_to,
            zIndex: component.zIndex,
            properties: { ...component.properties }
        }));

        const activeUi = typeof chestUiManager !== 'undefined' ? chestUiManager.getActiveUi() : null;
        const settings = activeUi?.settings || util.loadFromLocalStorage('chest_ui_settings') || {
            mainPanelHeight: 166,
            mainPanelLayer: 5
        };

        return this.build({
            components: cleanComponents,
            uiProject: typeof chestUiManager !== 'undefined' ? chestUiManager.toJSON() : null,
            settings,
            uploadedImages: typeof imageManager !== 'undefined' ? imageManager.uploadedImages : null
        });
    },

    validate: function (data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            return {
                ok: false,
                message: 'Invalid project file: expected a JSON project object.'
            };
        }

        if (![2, this.FORMAT_VERSION].includes(data.formatVersion)) {
            const legacy = data.formatVersion ?? data.version ?? 'none';
            return {
                ok: false,
                message:
                    `This project uses an unsupported format (${legacy}). ` +
                    `Use a project exported by Chest UI Editor 2.0.0 or later.`
            };
        }

        if (!Array.isArray(data.components)) {
            return {
                ok: false,
                message: 'Invalid project file: missing or invalid "components" array.'
            };
        }

        const validateSettings = settings => {
            if (settings == null) return true;
            if (typeof settings !== 'object' || Array.isArray(settings)) return false;
            if (settings.dialogBackground != null && !imageManager.isTexturePath(settings.dialogBackground)) return false;
            for (const key of ['mainPanelHeight', 'mainPanelLayer', 'titleOffsetX', 'titleOffsetY', 'titleFontScaleFactor']) {
                if (settings[key] != null && !Number.isFinite(Number(settings[key]))) return false;
            }
            return true;
        };
        if (!validateSettings(data.settings)) return { ok: false, message: 'Invalid chest UI settings.' };
        const validateComponents = (components, location) => {
            if (!Array.isArray(components)) {
                return `${location} must be an array.`;
            }
            if (components.length > 1000) {
                return `${location} exceeds the 1000 component safety limit.`;
            }
            const ids = new Set();
            for (let index = 0; index < components.length; index++) {
                const component = components[index];
                const path = `${location}[${index}]`;
                if (!component || typeof component !== 'object' || Array.isArray(component)) {
                    return `${path} must be an object.`;
                }
                if (typeof component.type !== 'string' ||
                    (typeof componentTypes !== 'undefined' && !Object.hasOwn(componentTypes, component.type))) {
                    return `${path} has an unsupported component type.`;
                }
                if (component.id != null) {
                    if (!/^[A-Za-z0-9_-]{1,100}$/.test(String(component.id))) {
                        return `${path}.id contains unsupported characters.`;
                    }
                    if (ids.has(String(component.id))) return `${path}.id is duplicated.`;
                    ids.add(String(component.id));
                }
                for (const field of ['x', 'y', 'width', 'height']) {
                    const value = Number(component[field]);
                    if (!Number.isFinite(value)) return `${path}.${field} must be finite.`;
                    if ((field === 'width' || field === 'height') && (value <= 0 || value > 4096)) {
                        return `${path}.${field} must be between 1 and 4096.`;
                    }
                    if ((field === 'x' || field === 'y') && Math.abs(value) > 100000) {
                        return `${path}.${field} is outside the supported range.`;
                    }
                }
                if (component.properties != null &&
                    (typeof component.properties !== 'object' || Array.isArray(component.properties))) {
                    return `${path}.properties must be an object.`;
                }
                for (const [key, value] of Object.entries(component.properties || {})) {
                    if (!/^[a-zA-Z0-9_-]+$/.test(key)) return `${path} has an invalid property name.`;
                    if ((key.endsWith('texture') || key === 'picture') && !imageManager.isTexturePath(value)) {
                        return `${path}.properties.${key} is not a safe texture path.`;
                    }
                    const defaults = typeof componentTypes === 'undefined' ? {} : componentTypes[component.type].defaultProps;
                    if ((typeof defaults[key] === 'number' || key === 'container_type') &&
                        (!['number', 'string'].includes(typeof value) || !Number.isFinite(Number(value)))) {
                        return `${path}.properties.${key} must be numeric.`;
                    }
                    if (typeof defaults[key] === 'boolean' && typeof value !== 'boolean') {
                        return `${path}.properties.${key} must be a boolean.`;
                    }
                    if (['label_text', 'text'].includes(key) && typeof value !== 'string') {
                        return `${path}.properties.${key} must be text.`;
                    }
                    if (['collection_index', 'target_collection_index', 'toggle_index'].includes(key) &&
                        (!Number.isSafeInteger(Number(value)) || Number(value) < 0)) {
                        return `${path}.properties.${key} must be a non-negative integer.`;
                    }
                }
            }
            return null;
        };

        for (const [name, image] of Object.entries(data.uploadedImages || {})) {
            if (!/^user_uploaded:[a-zA-Z0-9_-]+$/.test(name) || typeof image?.data !== 'string' ||
                !/^data:image\/[\w.+-]+;base64,[a-zA-Z0-9+/]+=*$/.test(image.data)) {
                return { ok: false, message: 'Invalid uploaded image in project.' };
            }
        }
        let componentError = validateComponents(data.components, 'components');
        if (componentError) return { ok: false, message: `Invalid project file: ${componentError}` };

        const uis = data.uiProject?.uis || data.uis;
        if (uis != null) {
            if (!Array.isArray(uis) || uis.length > 100) {
                return { ok: false, message: 'Invalid project file: uiProject.uis must contain at most 100 UIs.' };
            }
            const ids = new Set();
            for (let index = 0; index < uis.length; index++) {
                const ui = uis[index];
                if (ui?.id != null) {
                    if (ids.has(ui.id)) return { ok: false, message: 'Duplicate chest UI identifier.' };
                    ids.add(ui.id);
                }
                if (!validateSettings(ui?.settings)) {
                    return { ok: false, message: 'Invalid settings for chest UI ' + (index + 1) + '.' };
                }
                componentError = validateComponents(uis[index]?.components, `uiProject.uis[${index}].components`);
                if (componentError) return { ok: false, message: `Invalid project file: ${componentError}` };
            }
        }

        return { ok: true };
    },

    assertValid: function (data) {
        const result = this.validate(data);
        if (!result.ok) {
            throw new Error(result.message);
        }
    },

    apply: function (data, options = {}) {
        const silent = options.silent === true;
        const validation = this.validate(data);

        if (!validation.ok) {
            if (!silent) {
                alert(validation.message);
            }
            return false;
        }

        data = this.migrate(data);

        imageManager.uploadedImages = data.uploadedImages || {};
        const project = data.uiProject || (Array.isArray(data.uis) ? data : null);
        if (project?.uis?.length) {
            chestUiManager.load(project);
        } else {
            const ui = chestUiManager.createDefaultUi(data.components);
            ui.settings = chestUiManager.normalizeSettings(data.settings);
            chestUiManager.load({ uis: [ui] });
        }
        return true;
    },

    migrate: function (data) {
        // Never stringify and reparse large image buffers to migrate layout data.
        const { uploadedImages, ...layout } = data;
        const migrated = JSON.parse(JSON.stringify(layout));
        if (uploadedImages) migrated.uploadedImages = { ...uploadedImages };
        const legacy = migrated.formatVersion === 2;
        const normalize = components => {
            for (const component of components) {
                if (legacy) component.x = Number(component.x) - 7;
                // Earlier v3 projects interpreted "from" as the child anchor.
                // Swap once so unequal anchors keep their on-canvas position.
                if (!legacy && migrated.anchorConvention !== 'bedrock') {
                    [component.anchor_from, component.anchor_to] = [component.anchor_to, component.anchor_from];
                }
                jsonUiLayout.normalizeComponent(component);
                const props = component.properties || {};
                if (props.slot_selected_texture === 'textures/ui/cell_image_selected') {
                    props.slot_selected_texture = defaultSlotTextures.selected;
                }
                if (props.slot_highlight_texture === 'textures/ui/slot_highlight') {
                    props.slot_highlight_texture = defaultSlotTextures.highlight;
                }
            }
        };
        normalize(migrated.components);
        for (const ui of migrated.uiProject?.uis || migrated.uis || []) normalize(ui.components);
        if (legacy) migrated.migratedFrom = 2;
        migrated.anchorConvention = 'bedrock';
        migrated.formatVersion = this.FORMAT_VERSION;
        migrated.formatLabel = this.FORMAT_LABEL;
        return migrated;
    },

    persistLocal: function (data) {
        this.assertValid(data);
        const saved = util.saveToLocalStorage('minecraft_chest_ui_project', data);
        if (!saved) {
            throw new Error('The browser could not save this project. Storage may be full or unavailable.');
        }
        return true;
    },

    saveToBrowser: function () {
        const data = this.buildFromEditor();
        this.persistLocal(data);
        return data;
    }
};
