// Generate one resource pack for every chest in the project. No DOM or active tab state.
const jsonUi = {
    generate(uis) {
        const namespace = 'custom_chest_ui';
        const customUi = { namespace };
        const modifications = [];
        const triggers = new Set();
        const components = [];
        uis.forEach((ui, index) => {
            const trigger = String(ui.triggerTitle ?? ui.title ?? '');
            if (triggers.has(trigger)) {
                throw new Error(`Two chest UIs use the same trigger "${trigger}". Give each UI a unique trigger.`);
            }
            triggers.add(trigger);
            const prefix = this.createPanelPrefix(ui, index);
            const settings = { ...defaultSettings, ...ui.settings };
            modifications.push({
                array_name: 'variables',
                operation: 'insert_back',
                value: {
                    requires: `($container_title = '${this.escapeJsonUiString(trigger)}')`,
                    $screen_content: `${namespace}.${prefix}_panel`
                }
            });

            customUi[`${prefix}_panel@${namespace}.chest_panel`] = {
                $panel_size: [176, settings.mainPanelHeight],
                $panel_layer: settings.mainPanelLayer,
                $dialog_background_texture: getExportTexturePath(settings.dialogBackground),
                $show_close_button: settings.showCloseButton !== false,
                $display_title: ui.newTitle ?? ui.title ?? '',
                $title_offset: [settings.titleOffsetX, settings.titleOffsetY],
                $title_color: settings.titleColor,
                $title_scale: settings.titleFontScaleFactor,
                $layout_content: `${namespace}.${prefix}_content`
            };
            const items = ui.components || [];
            components.push(...items);
            // Scoped names keep grids from different UIs and repeated slot indices independent.
            const tabs = items.filter(c => c.type === 'tab')
                .sort((a, b) => a.properties.toggle_index - b.properties.toggle_index);
            const pages = new Map(tabs.map(tab => [tab.id, []]));
            const controls = [];
            for (const [index, item] of items.entries()) {
                if (item.type === 'tab') continue;
                const target = pages.get(item.properties.tab_parent_id) || controls;
                target.push(this.createControl(item, `${item.type}_${index + 1}`, customUi, prefix));
            }
            if (tabs.length) controls.push(...this.tabControls(tabs, pages, namespace));
            customUi[`${prefix}_content`] = {
                type: 'collection_panel',
                collection_name: 'container_items',
                $item_collection_name: 'container_items',
                size: [jsonUiLayout.DEFAULT_PARENT_WIDTH, jsonUiLayout.contentHeight(settings)],
                anchor_from: 'top_middle',
                anchor_to: 'top_middle',
                controls
            };
        });
        this.addComponentDefinitions(customUi, components);
        // chest_screen.json is already registered by the vanilla resource pack.
        return {
            uiDefs: { ui_defs: ['ui/custom_chest_ui.json'] },
            chestScreen: {
                namespace: 'chest',
                small_chest_screen: { modifications },
                large_chest_screen: { modifications }
            },
            customUi
        };
    },

    chestPanel() {
        return {
            type: 'panel',
            '$panel_size|default': [176, 166],
            '$panel_layer|default': 5,
            '$layout_content|default': 'common.empty_panel',
            '$display_title|default': '',
            '$title_offset|default': [10, -6],
            '$title_color|default': [1, 1, 1],
            '$title_scale|default': 1,
            controls: [
                { 'container_gamepad_helpers@common.container_gamepad_helpers': {} },
                { 'selected_item_details_factory@common.selected_item_details_factory': {} },
                { 'item_lock_notification_factory@common.item_lock_notification_factory': {} },
                { 'root_panel@common.root_panel': {
                    size: '$panel_size', layer: 1,
                    controls: [
                        { 'common_panel@common.common_panel': {
                            $dialog_background: 'custom_chest_ui.dialog_background'
                        } },
                        { chest_panel: {
                            type: 'panel', layer: '$panel_layer',
                            controls: [
                                { top_half: {
                                    type: 'panel', anchor_from: 'top_left', anchor_to: 'top_left',
                                    size: ['100%', '50%'], offset: [0, 12],
                                    controls: [
                                        { 'title@chest.chest_label': {
                                            text: '$display_title', localize: false,
                                            offset: '$title_offset', color: '$title_color',
                                            font_scale_factor: '$title_scale'
                                        } },
                                        { 'layout@$layout_content': {} }
                                    ]
                                } },
                                { 'inventory@common.inventory_panel_bottom_half_with_label': {} },
                                { 'hotbar@common.hotbar_grid_template': {} },
                                { 'take_progress@common.inventory_take_progress_icon_button': {} },
                                { 'flying_item_renderer@common.flying_item_renderer': { layer: 15 } }
                            ]
                        } },
                        { 'inventory_selected_icon_button@common.inventory_selected_icon_button': {} },
                        { 'gamepad_cursor@common.gamepad_cursor_button': {} }
                    ]
                } }
            ]
        };
    },

    createPanelPrefix: function (ui, index) {
        const raw = String(ui.title || ui.newTitle || ui.triggerTitle || ui.id || `custom_${index + 1}`).toLowerCase();
        const clean = raw.replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
        return clean ? `ui_${index + 1}_${clean}` : `ui_${index + 1}`;
    },

    escapeJsonUiString: function (value) {
        return String(value || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    },

    createControl(component, name, json, prefix) {
        const { type, properties: p, width, height } = component;
        const namespace = json.namespace;
        const placement = { ...jsonUiLayout.getPlacement(component), size: [width, height] };
        const instance = (reference, values) => ({
            [reference ? `${name}@${reference}` : name]: { ...placement, ...values }
        });
        const slot = { collection_index: Number(p.collection_index) || 0 };
        switch (type) {
            case 'label':
                return instance(null, {
                    type: 'label', text: p.text, localize: false,
                    color: p.color, font_scale_factor: Number(p.font_scale_factor) || 1
                });
            case 'image':
                return instance(null, { type: 'image', texture: getExportTexturePath(p.texture), alpha: p.alpha });
            case 'close_button':
                return instance('common.close_button', {
                    $close_button_panel_size: [width, height],
                    controls: ['default', 'hover', 'pressed'].map(state => ({
                        [`${state}@common.close_button_panel`]: {
                            $close_button_texture: getExportTexturePath(p[`${state}_texture`])
                        }
                    }))
                });
            case 'button':
                return instance(`${namespace}.drop_button`, {
                    $pressed_button_name: p.pressed_button_name,
                    property_bag: {
                        '#collection_index': Number(p.target_collection_index) || 0,
                        '#collection_name': 'container_items'
                    },
                    $default_button_texture: getExportTexturePath(p.default_texture),
                    $hover_button_texture: getExportTexturePath(p.hover_texture),
                    $pressed_button_texture: getExportTexturePath(p.pressed_texture),
                    ...this.embeddedContent(p)
                });
            case 'dynamic_grid':
                return this.gridControl(component, `${prefix}_${name}`, json, instance);
            case 'pot':
                return instance(`${namespace}.pot`, { ...slot, $texture: getExportTexturePath(p.texture) });
            case 'progress_bar':
            case 'on_off_item':
                return instance(`${namespace}.${type}`, slot);
            case 'container_item':
            case 'container_item_with_picture':
            case 'container_type':
                return instance('common.container_item', { ...slot, ...this.slotVariables(component, json) });
            default:
                throw new Error(`Unsupported component: ${type}`);
        }
    },

    embeddedContent(p) {
        return {
            $show_embedded_image: !!p.show_image,
            $embedded_image_texture: getExportTexturePath(p.image_texture),
            $embedded_image_size: [Number(p.image_width) || 8, Number(p.image_height) || 8],
            $embedded_image_offset: [Number(p.image_offset_x) || 0, Number(p.image_offset_y) || 0],
            $show_embedded_label: !!p.show_label,
            $embedded_label_text: p.label_text || '',
            $embedded_label_color: p.label_color || [1, 1, 1],
            $embedded_label_font_scale_factor: Number(p.label_font_scale_factor) || 1,
            $embedded_label_offset: [Number(p.label_offset_x) || 0, Number(p.label_offset_y) || 0]
        };
    },

    gridControl(component, name, json, instance) {
        const { properties: p } = component;
        const ns = json.namespace;
        const width = Math.max(1, Number(p.slot_width) || 18);
        const height = Math.max(1, Number(p.slot_height) || 18);
        const bar = Math.max(0, Number(p.scroll_size_width ?? 8));
        const item = this.slotVariables(component, json, width, height);
        let template = 'chest.chest_grid_item';
        if (Object.keys(item).length > 1) {
            json[`${name}_item@common.container_item`] = { size: [width, height], ...item };
            template = `${ns}.${name}_item`;
        }
        json[`${name}@common.container_grid`] = {
            $grid_item_template: template,
            $item_collection_name: 'container_items',
            min_size: [0, Math.max(1, Number(p.content_height) || component.height)]
        };
        // Use vanilla touch and pointer scroll handlers, including gesture and focus bindings.
        json.scroll_background ??= {
            type: 'image', texture: '$scroll_background_image_texture',
            '$scroll_background_image_texture|default': 'textures/ui/ScrollRail'
        };
        json.scroll_rail ??= {
            type: 'image', texture: '$scroll_indent_image_texture',
            '$scroll_indent_image_texture|default': 'textures/ui/ScrollRail'
        };
        json.scroll_handle ??= {
            type: 'image', texture: '$scrollbar_box_image_texture', size: '$handle_size',
            '$scrollbar_box_image_texture|default': 'textures/ui/ScrollHandle',
            '$handle_size|default': ['100%', '100%']
        };
        return instance('common.scrolling_panel', {
            $scrolling_content: `${ns}.${name}`,
            $scroll_size: [bar, '100%'],
            $scroll_size_touch: [bar, '100%'],
            $scroll_box_visible: bar > 0,
            $scroll_box_visible_touch: bar > 0,
            $scroll_bar_left_padding_size: [0, 0],
            $scroll_bar_right_padding_size: [0, 0],
            $scroll_view_port_size_touch: [`100% - ${bar}px`, '100%'],
            $show_background: p.show_background !== false,
            $handle_size: [Number(p.scrollbar_box_image_size_width ?? bar), '100%'],
            $scroll_background_image_control: `${ns}.scroll_background`,
            $scroll_track_image_control: `${ns}.scroll_rail`,
            $scroll_box_mouse_image_control: `${ns}.scroll_handle`,
            $scroll_box_touch_image_control: `${ns}.scroll_handle`,
            $scroll_background_image_texture: getExportTexturePath(p.scroll_background_image_texture || 'textures/ui/ScrollRail'),
            $scroll_indent_image_texture: getExportTexturePath(p.scroll_indent_image_texture || 'textures/ui/ScrollRail'),
            $scrollbar_box_image_texture: getExportTexturePath(p.scrollbar_box_image_texture || 'textures/ui/ScrollHandle')
        });
    },

    // Keep vanilla selection, input, durability, bundle and lock controls. Only
    // override the background or highlight when the project actually changes it.
    slotVariables(component, json, width = component.width, height = component.height) {
        const { properties: p, type } = component;
        const namespace = json.namespace;
        const vars = { $item_collection_name: 'container_items' };
        if (width !== 18 || height !== 18) vars.$cell_image_size = [width, height];
        const background = getExportTexturePath(p.slot_background_texture || defaultSlotTextures.background);
        const selected = getExportTexturePath(p.slot_selected_texture || defaultSlotTextures.selected);
        const highlight = getExportTexturePath(p.slot_highlight_texture || defaultSlotTextures.highlight);

        if (highlight !== defaultSlotTextures.highlight) {
            vars.$highlight_control = `${namespace}.highlight_slot_panel`;
            vars.$highlight_slot_texture = highlight;
            json.highlight_slot ??= {
                '$highlight_slot_texture|default': defaultSlotTextures.highlight,
                "type": "image",
                "texture": "$highlight_slot_texture",
                "size": ["100% - 2px", "100% - 2px"],
                "alpha": 0.8
            };

            json.highlight_slot_panel ??= {
                '$item_collection_name|default': 'container_items',
                "type": "panel",
                "controls": [
                    {
                        [`highlight@${namespace}.highlight_slot`]: {
                            "controls": [
                                {
                                    "hover_text@common.hover_text": {
                                        "layer": 29,
                                        "$hover_text_binding_name|default": "#hover_text",
                                        "bindings": [
                                            {
                                                "binding_name": "$hover_text_binding_name",
                                                "binding_name_override": "#hover_text",
                                                "binding_type": "collection",
                                                "binding_collection_name": "$item_collection_name"
                                            }
                                        ]
                                    }
                                }
                            ],
                            "bindings": [
                                {
                                    "binding_name": "#show_persistent_bundle_hover_text",
                                    "binding_name_override": "#visible"
                                }
                            ]
                        }
                    },
                    {
                        "white_border@common.white_border_slot": {
                            "bindings": [
                                {
                                    "binding_name": "#show_persistent_bundle_hover_text",
                                    "binding_name_override": "#visible"
                                }
                            ]
                        }
                    }
                ]
            };

        }
        const picture = type === 'container_item_with_picture';
        const variants = type === 'container_type';
        if (!picture && !variants && background === defaultSlotTextures.background &&
            selected === defaultSlotTextures.selected) return vars;

        const panel = picture ? 'picture_cell' : variants ? 'variant_cell' : 'custom_cell';
        vars.$background_images = `${namespace}.${panel}`;
        vars.$cell_image_texture = background;
        vars.$cell_image_selected_texture = selected;
        if (picture) vars.$path_to_image = getExportTexturePath(p.picture);
        if (!json[panel]) {
            const controls = [false, true].map(active => ({
                [active ? 'selected' : 'normal']: {
                    type: 'image', texture: active ? '$cell_image_selected_texture' : '$cell_image_texture',
                    visible: !active, layer: 1,
                    bindings: [{
                        binding_name: active ? '#is_selected_slot' : '(not #is_selected_slot)',
                        binding_name_override: '#visible',
                        binding_type: 'collection', binding_collection_name: '$item_collection_name'
                    }]
                }
            }));
            if (picture) controls.push({ picture: {
                type: 'image', texture: '$path_to_image', size: [16, 16], layer: 2
            } });
            if (variants) controls.push(...this.stateImages(namespace, 'container_type', 10));
            json[panel] = {
                type: 'panel',
                '$item_collection_name|default': 'container_items',
                '$cell_image_texture|default': defaultSlotTextures.background,
                '$cell_image_selected_texture|default': defaultSlotTextures.selected,
                ...(picture ? { '$path_to_image|default': 'textures/ui/book_ui' } : {}),
                controls
            };
        }
        return vars;
    },

    stateImages(namespace, type, count) {
        return Array.from({ length: count }, (_, i) => ({
            [`state_${i}@${namespace}.image_template`]: {
                $texture: type === 'on_off' ? 'textures/ui/on_off/on_off_active' : `textures/ui/${type}/${type}${i}`,
                $binding_text: type === 'on_off' ? 1 : i,
                layer: 3
            }
        }));
    },

    tabControls(tabs, pages, namespace) {
        const used = new Set();
        const controls = [];
        const tabIndex = tab => {
            const index = Number(tab.properties.toggle_index);
            return Number.isSafeInteger(index) && index > 0 && index <= 2147483647 ? index : 1;
        };
        const initial = tabIndex(tabs[0]);
        for (const tab of tabs) {
            const p = tab.properties;
            let index = tabIndex(tab);
            while (used.has(index)) index++;
            used.add(index);
            const toggle = `toggle${index}`;
            controls.push({
                [`tab_${index}@${namespace}.tab_toggle`]: {
                    ...jsonUiLayout.getPlacement(tab),
                    $name: toggle, $index: index, $initial_index: initial,
                    $toggle_name: tabs[0].properties.toggle_group_name || 'custom_chest_tabs',
                    $toggle_size: [tab.width, tab.height], $padding: [tab.width, tab.height],
                    $default_texture: getExportTexturePath(p.default_texture || defaultTabTextures.default_texture),
                    $hover_texture: getExportTexturePath(p.hover_texture || defaultTabTextures.hover_texture),
                    $pressed_texture: getExportTexturePath(p.pressed_texture || defaultTabTextures.pressed_texture),
                    $pressed_no_hover_texture: getExportTexturePath(p.hover_texture || defaultTabTextures.hover_texture),
                    ...this.embeddedContent(p), layer: 20
                }
            }, {
                [`page_${index}`]: {
                    type: 'collection_panel', collection_name: 'container_items',
                    size: ['100%', '100%'],
                    bindings: [{
                        binding_type: 'view', source_control_name: toggle,
                        source_property_name: '#toggle_state', target_property_name: '#visible'
                    }],
                    controls: pages.get(tab.id)
                }
            });
        }
        return controls;
    },

    addComponentDefinitions(json, components) {
        const namespace = json.namespace;
        json.chest_panel = this.chestPanel();
        const types = new Set(components.map(c => c.type));
        if (types.has('container_type') || types.has('progress_bar') || types.has('on_off_item')) {
            json.image_template = {
                '$texture|default': 'textures/ui/cell_image',
                '$binding_text|default': 0,
                type: 'image', texture: '$texture',
                bindings: [
                    { binding_name: '#hover_text', binding_type: 'collection', binding_collection_name: 'container_items' },
                    {
                        binding_type: 'view',
                        source_property_name: "(#hover_text - ('%.6s' * #hover_text) = $binding_text)",
                        target_property_name: '#visible'
                    }
                ]
            };
        }
        for (const type of ['progress_bar', 'on_off_item']) {
            if (!types.has(type)) continue;
            const name = type === 'progress_bar' ? type : 'on_off';
            json[type] = {
                type: 'panel',
                controls: [
                    { base: { type: 'image', texture: `textures/ui/${name}/${name}`, layer: 2 } },
                    ...this.stateImages(namespace, name, type === 'progress_bar' ? 10 : 1)
                ]
            };
        }

        if (types.has('tab')) {
            json.tab_toggle = {
                '$initial_index|default': 1,
                "type": "panel",
                "$toggle_size|default": [16, 16],
                "$padding|default": [16, 16],
                "$name|default": "toggle1",
                "$text|default": "",
                "$index|default": 1,
                "$toggle_name|default": "custom_chest_tabs",
                "$default_texture|default": "textures/ui/button_borderless_light",
                "$hover_texture|default": "textures/ui/button_borderless_lightpressednohover",
                "$pressed_texture|default": "textures/ui/button_borderless_lighthover",
                "$pressed_no_hover_texture|default": "textures/ui/button_borderless_lightpressednohover",
                "$show_embedded_image|default": false,
                "$embedded_image_texture|default": "",
                "$embedded_image_size|default": [8, 8],
                "$embedded_image_offset|default": [0, 0],
                "$show_embedded_label|default": false,
                "$embedded_label_text|default": "",
                "$embedded_label_color|default": [1.0, 1.0, 1.0],
                "$embedded_label_font_scale_factor|default": 1.0,
                "$embedded_label_offset|default": [0, 0],
                "size": "$padding",
                "controls": [
                    {
                        "custom_toggle@common_toggles.light_text_toggle": {

                            "$hover_checked_text_color": [0.8, 0.8, 0.8],
                            "$default_checked_text_color": [0.8, 0.8, 0.8],
                            "$hover_text_color": [0.7, 0.7, 0.7],
                            "$default_text_color": [0.6, 0.6, 0.6],
                            "$default_border_visible": false,
                            "$hover_border_visible": false,

                            "$button_text": "$text",
                            "size": "$toggle_size",
                            "$toggle_view_binding_name": "$name",
                            "$radio_toggle_group": true,
                            "$toggle_group_default_selected": "$initial_index",
                            "$toggle_group_forced_index": "$index",
                            "anchor_from": "center",
                            "anchor_to": "center"
                        }
                    },
                    {
                        "embedded_image": {
                            "type": "image",
                            "texture": "$embedded_image_texture",
                            "visible": "$show_embedded_image",
                            "anchor_from": "center",
                            "anchor_to": "center",
                            "offset": "$embedded_image_offset",
                            "size": "$embedded_image_size",
                            "layer": 3
                        }
                    },
                    {
                        "embedded_label": {
                            "type": "label",
                            "text": "$embedded_label_text",
                            "color": "$embedded_label_color",
                            "font_scale_factor": "$embedded_label_font_scale_factor",
                            "visible": "$show_embedded_label",
                            "anchor_from": "center",
                            "anchor_to": "center",
                            "offset": "$embedded_label_offset",
                            "size": ["100%", "100%"],
                            "layer": 4
                        }
                    }
                ]
            };
        }

        if (types.has('pot')) {
            json.pot = {
                '$texture|default': 'textures/ui/pot/pot',
                "type": "input_panel",
                "size": [26, 30],
                "layer": 1,
                "$cell_image_size|default": ["100%", "100%"],
                "$cell_overlay_ref|default": "common.cell_overlay",
                "$item_collection_name": "container_items",
                "$stack_count_required|default": true,
                "$durability_bar_required|default": false,
                "$storage_bar_required|default": false,
                "$item_renderer|default": "common.item_renderer",
                "$item_renderer_panel_size|default": ["100%", "100%"],
                "$item_renderer_size|default": [16, 16],
                "$item_renderer_offset|default": [0, 3],

                "controls": [
                    {
                        "default": {
                            "type": "image",
                            "texture": "$texture", "layer": 0,
                            "size": ["100%", "100%"]
                        }
                    },
                    {
                        "item_cell": {
                            "type": "panel",
                            "size": "$cell_image_size",
                            "layer": 0,
                            "controls": [
                                {
                                    "item": {
                                        "type": "panel",
                                        "size": "$item_renderer_panel_size",
                                        "layer": 1,
                                        "controls": [
                                            {
                                                "stack_count_label@common.stack_count_label": {
                                                    "layer": 27,
                                                    "offset": [-3, -3]
                                                }
                                            },
                                            {
                                                "$item_renderer@$item_renderer": {
                                                    "size": "$item_renderer_size",
                                                    "offset": "$item_renderer_offset",
                                                    "anchor_to": "center",
                                                    "anchor_from": "center",
                                                    "layer": 7
                                                }
                                            }
                                        ]
                                    }
                                }
                            ]
                        }
                    },
                    {
                        "item_cell_overlay_ref@$cell_overlay_ref": {
                            "layer": 3
                        }
                    },
                    {
                        "item_selected_image@common.slot_selected": {
                            "layer": 4
                        }
                    }
                ]
            };
        }

        if (types.has('button')) {
            json["drop_button@common.button"] = {
                '$pressed_button_name|default': 'button.container_take_all_place_all',
                "$default_button_texture|default": "textures/ui/button_borderless_light",
                "$hover_button_texture|default": "textures/ui/button_borderless_lighthover",
                "$pressed_button_texture|default": "textures/ui/button_borderless_lightpressed",
                "$show_embedded_image|default": false,
                "$embedded_image_texture|default": "",
                "$embedded_image_size|default": [8, 8],
                "$embedded_image_offset|default": [0, 0],
                "$show_embedded_label|default": false,
                "$embedded_label_text|default": "",
                "$embedded_label_color|default": [1.0, 1.0, 1.0],
                "$embedded_label_font_scale_factor|default": 1.0,
                "$embedded_label_offset|default": [0, 0],
                "controls": [
                    {
                        "default": {
                            "type": "image",
                            "texture": "$default_button_texture",
                            "nineslice_size": 1
                        }
                    },
                    {
                        "hover": {
                            "type": "image",
                            "texture": "$hover_button_texture",
                            "nineslice_size": 1
                        }
                    },
                    {
                        "pressed": {
                            "type": "image",
                            "texture": "$pressed_button_texture",
                            "nineslice_size": 1
                        }
                    },
                    {
                        "embedded_image": {
                            "type": "image",
                            "texture": "$embedded_image_texture",
                            "visible": "$show_embedded_image",
                            "anchor_from": "center",
                            "anchor_to": "center",
                            "offset": "$embedded_image_offset",
                            "size": "$embedded_image_size",
                            "layer": 2
                        }
                    },
                    {
                        "embedded_label": {
                            "type": "label",
                            "text": "$embedded_label_text",
                            "color": "$embedded_label_color",
                            "font_scale_factor": "$embedded_label_font_scale_factor",
                            "visible": "$show_embedded_label",
                            "anchor_from": "center",
                            "anchor_to": "center",
                            "offset": "$embedded_label_offset",
                            "layer": 3
                        }
                    }
                ]
            };
        }

        // Always include dialog_background component
        json.dialog_background = {
            "type": "image",
            "$dialog_background_texture|default": "textures/ui/dialog_background_opaque",
            "texture": "$dialog_background_texture",
            "layer": 1
        };
    }
};
