function getButtonTextureUrl(texturePath) {
    if (!texturePath) return '';

    return imageManager.getImageUrl(texturePath);
}

function getExportTexturePath(texturePath) {
    if (texturePath === 'textures/ui/cell_image_selected') return defaultSlotTextures.selected;
    if (texturePath === 'textures/ui/slot_highlight') {
        return defaultSlotTextures.highlight;
    }

    if (texturePath && texturePath.startsWith('user_uploaded:')) {
        const imageName = texturePath.replace('user_uploaded:', '');
        return `textures/ui/custom/${imageName}`;
    }

    return texturePath;
}

const defaultSlotTextures = {
    background: 'textures/ui/cell_image',
    selected: 'textures/ui/recipe_book_touch_cell_selected',
    highlight: 'textures/ui/highlight_slot'
};

const defaultButtonTextures = {
    default_texture: 'textures/ui/button_borderless_light',
    hover_texture: 'textures/ui/button_borderless_lighthover',
    pressed_texture: 'textures/ui/button_borderless_lightpressed'
};

const defaultTabTextures = {
    default_texture: 'textures/ui/button_borderless_light',
    hover_texture: 'textures/ui/button_borderless_lightpressednohover',
    pressed_texture: 'textures/ui/button_borderless_lighthover'
};

function getTabTextureUrls(component) {
    const properties = component.properties || {};
    return {
        defaultUrl: getButtonTextureUrl(properties.default_texture || defaultTabTextures.default_texture),
        selectedUrl: getButtonTextureUrl(properties.hover_texture || defaultTabTextures.hover_texture),
        hoverUrl: getButtonTextureUrl(properties.pressed_texture || defaultTabTextures.pressed_texture)
    };
}

const pixelatedTextureRendering = 'image-rendering:pixelated;image-rendering:-moz-crisp-edges;image-rendering:crisp-edges';

function withPixelatedRendering(styles) {
    if (!styles) return pixelatedTextureRendering;
    return styles.includes('image-rendering') ? styles : `${styles};${pixelatedTextureRendering}`;
}

function getSlotTextureStyles(component) {
    const texturePath = component.properties.slot_background_texture;

    if (!texturePath || texturePath === defaultSlotTextures.background) {
        return '';
    }

    return withPixelatedRendering([
        `background-image:url('${imageManager.getImageUrl(texturePath)}')`,
        'background-size:100% 100%',
        'background-repeat:no-repeat',
        'background-position:center',
        'background-color:transparent',
        'border:none'
    ].join(';'));
}

function getButtonBorderStyles(defaultUrl, hoverUrl, pressedUrl) {
    const borderSlice = 1;
    const borderWidth = 1;

    return withPixelatedRendering([
        `--button-default-texture:url('${defaultUrl}')`,
        `--button-hover-texture:url('${hoverUrl}')`,
        `--button-pressed-texture:url('${pressedUrl}')`,
        'border-image-source:var(--button-default-texture)',
        `border-image-slice:${borderSlice} fill`,
        `border-image-width:${borderWidth}px`,
        `border-image-repeat:stretch`,
        `background-image:none`
    ].join(';'));
}

function getCloseButtonStyles(properties) {
    return withPixelatedRendering(['default', 'hover', 'pressed'].map(state =>
        `--close-${state}:url('${getButtonTextureUrl(properties[state + '_texture'])}')`
    ).join(';'));
}

function getButtonContentHtml(component) {
    const properties = component.properties;
    const controls = [];

    if (properties.show_image) {
        const imageUrl = getButtonTextureUrl(properties.image_texture);
        controls.push(`<div class="button-embedded-image"
            style="${withPixelatedRendering(`width:${properties.image_width || 8}px;height:${properties.image_height || 8}px;left:calc(50% + ${properties.image_offset_x || 0}px);top:calc(50% + ${properties.image_offset_y || 0}px);background-image:url('${imageUrl}');background-size:contain;background-repeat:no-repeat;background-position:center`)}"></div>`);
    }

    if (properties.show_label) {
        const labelColor = util.rgbArrayToHex(properties.label_color || [1, 1, 1]);
        const labelScale = Number(properties.label_font_scale_factor) || 1.0;
        controls.push(`<div class="button-embedded-label"
            style="left:calc(50% + ${properties.label_offset_x || 0}px);top:calc(50% + ${properties.label_offset_y || 0}px);color:${labelColor};font-size:${10 * labelScale}px;">
            ${util.escapeHtml(properties.label_text || '')}
        </div>`);
    }

    return controls.join('');
}

function renderGrid(component, editing) {
    const p = component.properties;
    const width = Math.max(1, Number(p.slot_width) || 18);
    const height = Math.max(1, Number(p.slot_height) || 18);
    const slots = Math.max(0, Math.min(500, Number(p.preview_slots) || 0));
    const bar = Math.max(0, Number(p.scroll_size_width ?? 8));
    const columns = Math.max(1, Math.floor((component.width - bar) / width));
    const contentHeight = Math.max(component.height, Math.ceil(slots / columns) * height, Number(p.content_height) || 0);
    const styles = [
        `width:${component.width}px`, `height:${component.height}px`,
        `--slot-width:${width}px`, `--slot-height:${height}px`,
        `--grid-columns:${columns}`, `--scroll-size:${bar}px`,
        `--grid-content-height:${contentHeight}px`,
        `--thumb-size:${100 * component.height / contentHeight}%`
    ];
    // One inherited texture URL per grid, even for hundreds of slots.
    const custom = p.slot_background_texture && p.slot_background_texture !== defaultSlotTextures.background;
    if (custom) styles.push(`--slot-image:url('${imageManager.getImageUrl(p.slot_background_texture)}')`);
    if (p.show_background && p.scroll_background_image_texture) {
        styles.push(`--grid-background:url('${imageManager.getImageUrl(p.scroll_background_image_texture)}')`);
    }
    if (bar) {
        styles.push(`--rail:url('${imageManager.getImageUrl(p.scroll_indent_image_texture)}')`);
        styles.push(`--handle:url('${imageManager.getImageUrl(p.scrollbar_box_image_texture)}')`);
    }
    return `<div class="${editing ? 'editor' : 'preview'}-component dynamic-grid${custom ? ' custom-slots' : ''}"
        data-id="${component.id}" data-type="dynamic_grid" style="${styles.join(';')}">
        <div class="dynamic-grid-content">
            <div class="grid-slots">${'<span class="dynamic-grid-slot"></span>'.repeat(slots)}</div>
        </div>
        ${bar ? '<div class="fake-scrollbar"><div class="fake-scrollbar-thumb"></div></div>' : ''}
    </div>`;
}

const componentTypes = {
    tab: {
        name: 'Tab',
        defaultWidth: 16,
        defaultHeight: 16,
        defaultProps: {
            toggle_index: 1,
            toggle_group_name: 'custom_chest_tabs',
            is_active: false,
            ...defaultTabTextures,
            show_label: false,
            label_text: '',
            label_color: [1.0, 1.0, 1.0],
            label_font_scale_factor: 1.0,
            label_offset_x: 0,
            label_offset_y: 0,
            show_image: false,
            image_texture: 'textures/ui/dark_plus',
            image_width: 8,
            image_height: 8,
            image_offset_x: 0,
            image_offset_y: 0
        },
        template: '#tab-properties',
        render: (component) => {
            const { defaultUrl, selectedUrl, hoverUrl } = getTabTextureUrls(component);
            const isActive = !!component.properties.is_active;
            const displayUrl = isActive ? selectedUrl : defaultUrl;

            return `<div class="editor-component button tab${isActive ? ' active' : ''}"
                        data-id="${component.id}"
                        data-type="tab"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getButtonBorderStyles(displayUrl, isActive ? selectedUrl : hoverUrl, selectedUrl)}"
                       >
                        ${getButtonContentHtml(component)}
                    </div>`;
        },
        renderPreview: (component) => {
            const { defaultUrl, selectedUrl, hoverUrl } = getTabTextureUrls(component);
            const isActive = !!component.properties.is_active;
            const displayUrl = isActive ? selectedUrl : defaultUrl;

            return `<div class="preview-component button tab${isActive ? ' active' : ''}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getButtonBorderStyles(displayUrl, isActive ? selectedUrl : hoverUrl, selectedUrl)}">
                        ${getButtonContentHtml(component)}
                    </div>`;
        }
    },

    container_item: {
        name: 'Container Item',
        defaultWidth: 18,
        defaultHeight: 18,
        defaultProps: {
            collection_index: 0,
            slot_background_texture: defaultSlotTextures.background,
            slot_selected_texture: defaultSlotTextures.selected,
            slot_highlight_texture: defaultSlotTextures.highlight
        },
        template: '#container-item-properties',
        render: (component) => {
            return `<div class="editor-component container-item"
                        data-id="${component.id}"
                        data-type="container_item"
                        data-collection-index="${component.properties.collection_index}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getSlotTextureStyles(component)}">
                    </div>`;
        },
        renderPreview: (component) => {
            return `<div class="preview-component container-item"
                        data-collection-index="${component.properties.collection_index}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getSlotTextureStyles(component)}">
                    </div>`;
        }
    },

    container_item_with_picture: {
        name: 'Container Item with Picture',
        defaultWidth: 18,
        defaultHeight: 18,
        defaultProps: {
            collection_index: 0,
            picture: 'textures/ui/book_ui',
            slot_background_texture: defaultSlotTextures.background,
            slot_selected_texture: defaultSlotTextures.selected,
            slot_highlight_texture: defaultSlotTextures.highlight
        },
        template: '#container-item-with-picture-properties',
        render: (component) => {
            const hasTexture = !!component.properties.picture;
            const bgImage = hasTexture ?
                withPixelatedRendering(`background-image:url('${imageManager.getImageUrl(component.properties.picture)}');background-size:contain;background-repeat:no-repeat;background-position:center`) : '';

            return `<div class="editor-component container-item-with-picture ${hasTexture ? 'custom-picture' : ''}"
                        data-id="${component.id}"
                        data-type="container_item_with_picture"
                        data-collection-index="${component.properties.collection_index}"
                        data-picture="${component.properties.picture}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getSlotTextureStyles(component)}">
                        ${hasTexture ? '<div class="custom-picture-content" style="' + bgImage + '"></div>' : ''}
                    </div>`;
        },
        renderPreview: (component) => {
            const hasTexture = !!component.properties.picture;
            const bgImage = hasTexture ?
                withPixelatedRendering(`background-image:url('${imageManager.getImageUrl(component.properties.picture)}');background-size:contain;background-repeat:no-repeat;background-position:center`) : '';

                    return `<div class="preview-component container-item-with-picture ${hasTexture ? 'custom-picture' : ''}"
                        data-collection-index="${component.properties.collection_index}"
                        data-picture="${component.properties.picture}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getSlotTextureStyles(component)}">
                        ${hasTexture ? '<div class="custom-picture-content" style="' + bgImage + '"></div>' : ''}
                    </div>`;
        }
    },

    progress_bar: {
        name: 'Progress Bar',
        defaultWidth: 22,
        defaultHeight: 15,
        defaultProps: {
            collection_index: 0,
            value: 0
        },
        template: '#progress-bar-properties',
        render: (component) => {
            return `<div class="editor-component progress-bar"
                        data-id="${component.id}"
                        data-type="progress_bar"
                        data-collection-index="${component.properties.collection_index}"
                        data-value="${component.properties.value}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;">
                    </div>`;
        },
        renderPreview: (component) => {
            return `<div class="preview-component progress-bar"
                        data-collection-index="${component.properties.collection_index}"
                        data-value="${component.properties.value}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;">
                    </div>`;
        }
    },

    on_off_item: {
        name: 'on_off Item',
        defaultWidth: 16,
        defaultHeight: 14,
        defaultProps: {
            collection_index: 0,
            active: false
        },
        template: '#on_off-item-properties',
        render: (component) => {
            const activeClass = component.properties.active ? ' active' : '';
            return `<div class="editor-component on_off-item${activeClass}"
                        data-id="${component.id}"
                        data-type="on_off_item"
                        data-collection-index="${component.properties.collection_index}"
                        data-active="${component.properties.active}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;">
                    </div>`;
        },
        renderPreview: (component) => {
            const activeClass = component.properties.active ? ' active' : '';
            return `<div class="preview-component on_off-item${activeClass}"
                        data-collection-index="${component.properties.collection_index}"
                        data-active="${component.properties.active}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;">
                    </div>`;
        }
    },

    pot: {
        name: 'Display Slot',
        defaultWidth: 26,
        defaultHeight: 30,
        defaultProps: {
            collection_index: 0,
            texture: 'textures/ui/pot/pot'
        },
        template: '#pot-properties',
        render: (component) => {
            const hasTexture = !!component.properties.texture;
            const bgImage = hasTexture ?
                withPixelatedRendering(`background-image:url('${imageManager.getImageUrl(component.properties.texture)}');background-size:contain;background-repeat:no-repeat;background-position:center`) : '';

            return `<div class="editor-component pot ${hasTexture ? 'custom-texture' : ''}"
                        data-id="${component.id}"
                        data-type="pot"
                        data-collection-index="${component.properties.collection_index}"
                        data-texture="${component.properties.texture}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;">
                        ${hasTexture ? '<div class="custom-texture-content" style="' + bgImage + '"></div>' : ''}
                    </div>`;
        },
        renderPreview: (component) => {
            const hasTexture = !!component.properties.texture;
            const bgImage = hasTexture ?
                withPixelatedRendering(`background-image:url('${imageManager.getImageUrl(component.properties.texture)}');background-size:contain;background-repeat:no-repeat;background-position:center`) : '';

            return `<div class="preview-component pot ${hasTexture ? 'custom-texture' : ''}"
                        data-collection-index="${component.properties.collection_index}"
                        data-texture="${component.properties.texture}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;">
                        ${hasTexture ? '<div class="custom-texture-content" style="' + bgImage + '"></div>' : ''}
                    </div>`;
        }
    },

    container_type: {
        name: 'Container Type',
        defaultWidth: 18,
        defaultHeight: 18,
        defaultProps: {
            collection_index: 0,
            container_type: '0',
            slot_background_texture: defaultSlotTextures.background,
            slot_selected_texture: defaultSlotTextures.selected,
            slot_highlight_texture: defaultSlotTextures.highlight
        },
        template: '#container-type-properties',
        render: (component) => {
            return `<div class="editor-component container-type"
                        data-id="${component.id}"
                        data-type="container_type"
                        data-collection-index="${component.properties.collection_index}"
                        data-variant="${component.properties.container_type}"
                        style="--variant:url('${imageManager.getImageUrl('textures/ui/container_type/container_type' + component.properties.container_type)}');left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getSlotTextureStyles(component)}">
                    </div>`;
        },
        renderPreview: (component) => {
                    return `<div class="preview-component container-type"
                        data-collection-index="${component.properties.collection_index}"
                        data-variant="${component.properties.container_type}"
                        style="--variant:url('${imageManager.getImageUrl('textures/ui/container_type/container_type' + component.properties.container_type)}');left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getSlotTextureStyles(component)}">
                    </div>`;
        }
    },

    dynamic_grid: {
        name: 'Dynamic Grid',
        defaultWidth: 162,
        defaultHeight: 54,
        defaultProps: {
            slot_width: 18,
            slot_height: 18,
            preview_slots: 27,
            content_height: 180,
            scroll_size_width: 8,
            scrollbar_box_image_size_width: 8,
            scroll_indent_image_texture: "textures/ui/ScrollRail",
            scrollbar_box_image_texture: "textures/ui/ScrollHandle",
            show_background: true,
            scroll_background_image_texture: "textures/ui/ScrollRail",
            slot_background_texture: defaultSlotTextures.background,
            slot_selected_texture: defaultSlotTextures.selected,
            slot_highlight_texture: defaultSlotTextures.highlight
        },
        template: '#dynamic-grid-properties',
        render: component => renderGrid(component, true),
        renderPreview: component => renderGrid(component, false)
    },

    /* removed duplicate tab_panel */

    button: {
        name: 'Button',
        defaultWidth: 16,
        defaultHeight: 16,
        defaultProps: {
            target_collection_index: 0,
            pressed_button_name: 'button.container_auto_place',
            default_texture: 'textures/ui/button_borderless_light',
            hover_texture: 'textures/ui/button_borderless_lighthover',
            pressed_texture: 'textures/ui/button_borderless_lightpressed',
            show_label: false,
            label_text: 'Button',
            label_color: [1.0, 1.0, 1.0],
            label_font_scale_factor: 1.0,
            label_offset_x: 0,
            label_offset_y: 0,
            show_image: false,
            image_texture: 'textures/ui/dark_plus',
            image_width: 8,
            image_height: 8,
            image_offset_x: 0,
            image_offset_y: 0
        },
        template: '#button-properties',
        render: (component) => {
            const defaultUrl = getButtonTextureUrl(component.properties.default_texture);
            const hoverUrl = getButtonTextureUrl(component.properties.hover_texture);
            const pressedUrl = getButtonTextureUrl(component.properties.pressed_texture);

            return `<div class="editor-component button"
                        data-id="${component.id}"
                        data-type="button"
                        data-target-collection-index="${component.properties.target_collection_index}"

                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getButtonBorderStyles(defaultUrl, hoverUrl, pressedUrl)}">
                        ${getButtonContentHtml(component)}
                    </div>`;
        },
        renderPreview: (component) => {
            const defaultUrl = getButtonTextureUrl(component.properties.default_texture);
            const hoverUrl = getButtonTextureUrl(component.properties.hover_texture);
            const pressedUrl = getButtonTextureUrl(component.properties.pressed_texture);

            return `<div class="preview-component button"
                        data-target-collection-index="${component.properties.target_collection_index}"

                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getButtonBorderStyles(defaultUrl, hoverUrl, pressedUrl)}">
                        ${getButtonContentHtml(component)}
                    </div>`;
        }
    },

    image: {
        name: 'Image',
        defaultWidth: 32,
        defaultHeight: 32,
        defaultProps: {
            texture: 'textures/ui/combiner_cross',
            alpha: 1.0
        },
        template: '#image-properties',
        render: (component) => {
            const hasTexture = !!component.properties.texture;
            const bgImage = hasTexture ?
                withPixelatedRendering(`background-image:url('${imageManager.getImageUrl(component.properties.texture)}');background-size:contain;background-repeat:no-repeat;background-position:center`) :
                '';

            return `<div class="editor-component image ${hasTexture ? 'custom-image' : ''}"
                        data-id="${component.id}"
                        data-type="image"
                        data-texture="${component.properties.texture}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;opacity:${component.properties.alpha};${bgImage}">
                    </div>`;
        },
        renderPreview: (component) => {
            const hasTexture = !!component.properties.texture;
            const bgImage = hasTexture ?
                withPixelatedRendering(`background-image:url('${imageManager.getImageUrl(component.properties.texture)}');background-size:contain;background-repeat:no-repeat;background-position:center`) :
                '';

            return `<div class="preview-component image ${hasTexture ? 'custom-image' : ''}"
                        data-texture="${component.properties.texture}"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;opacity:${component.properties.alpha};${bgImage}">
                    </div>`;
        }
    },

    label: {
        name: 'Label',
        defaultWidth: 80,
        defaultHeight: 20,
        defaultProps: {
            text: 'Label Text',
            color: [1.0, 1.0, 1.0],
            font_scale_factor: 1.0
        },
        template: '#label-properties',
        render: (component) => {
            const color = util.rgbArrayToHex(component.properties.color);
            const fontScale = Number(component.properties.font_scale_factor) || 1.0;
            return `<div class="editor-component label"
                        data-id="${component.id}"
                        data-type="label"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;color:${color};font-size:${10 * fontScale}px;">
                        ${util.escapeHtml(component.properties.text)}
                    </div>`;
        },
        renderPreview: (component) => {
            const color = util.rgbArrayToHex(component.properties.color);
            const fontScale = Number(component.properties.font_scale_factor) || 1.0;
            return `<div class="preview-component label"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;color:${color};font-size:${10 * fontScale}px;">
                        ${util.escapeHtml(component.properties.text)}
                    </div>`;
        }
    },

    close_button: {
        name: 'Close Button',
        defaultWidth: 16,
        defaultHeight: 16,
        defaultProps: {
            default_texture: 'textures/ui/close_button_default',
            hover_texture: 'textures/ui/close_button_hover',
            pressed_texture: 'textures/ui/close_button_pressed'
        },
        template: '#close-button-properties',
        render: (component) => {
            return `<div class="editor-component close-button"
                        data-id="${component.id}"
                        data-type="close_button"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getCloseButtonStyles(component.properties)}">
                    </div>`;
        },
        renderPreview: (component) => {
            return `<div class="preview-component close-button"
                        style="left:${component.x}px;top:${component.y}px;width:${component.width}px;height:${component.height}px;${getCloseButtonStyles(component.properties)}">
                    </div>`;
        }
    }
};

function getNextToggleIndex(components) {
    let maxIndex = 0;

    components.forEach(component => {
        if (component.type === 'tab' &&
            component.properties &&
            Number(component.properties.toggle_index) > maxIndex) {
            maxIndex = Number(component.properties.toggle_index);
        }
    });

    return maxIndex + 1;
}

function getNextCollectionIndex(components) {
    let maxIndex = -1;

    components.forEach(component => {
        if (component.properties &&
            'collection_index' in component.properties &&
            component.properties.collection_index > maxIndex) {
            maxIndex = Number(component.properties.collection_index);
        }
    });

    return maxIndex + 1;
}

function createComponent(type, x = 0, y = 0, width = null, height = null, properties = null, layout = null) {
    if (!componentTypes[type]) {
        console.error(`Unknown component type: ${type}`);
        return null;
    }

    const componentType = componentTypes[type];
    const component = {
        id: util.generateUniqueId(),
        type: type,
        x: x,
        y: y,
        width: width ?? componentType.defaultWidth,
        height: height ?? componentType.defaultHeight,
        anchor_from: layout?.anchor_from || layout?.anchorFrom || jsonUiLayout.DEFAULT_ANCHOR,
        anchor_to: layout?.anchor_to || layout?.anchorTo || jsonUiLayout.DEFAULT_ANCHOR,
        properties: { ...componentType.defaultProps, ...(properties || {}) }
    };
    const needsIndex = ['container_item', 'container_item_with_picture', 'progress_bar',
        'on_off_item', 'pot', 'container_type'].includes(type);

    if (needsIndex && properties?.collection_index == null) {
        const currentComponents = editor.getComponents();
        component.properties.collection_index = getNextCollectionIndex(currentComponents);
    }

    return jsonUiLayout.normalizeComponent(component);
}
