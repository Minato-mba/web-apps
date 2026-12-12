const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// The editor uses browser scripts without a bundler. Run the same scripts in
// order, without a DOM, to prove export doesn't depend on the active canvas.
const context = vm.createContext({ document: { addEventListener() {} }, console });
for (const name of ['util', 'imageManager', 'layout', 'project-format', 'components',
    'templates', 'json-ui', 'preview', 'editor', 'export', 'app']) {
    const filename = path.join(__dirname, '../scripts', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const { jsonUi, projectFormat, createComponent, templates, exporter, componentTypes } =
    vm.runInContext('({ jsonUi, projectFormat, createComponent, templates, exporter, componentTypes })', context);

function generate(...uis) {
    return JSON.parse(JSON.stringify(jsonUi.generate(uis)));
}

test('custom titles only change matching screens and preserve vanilla chest labels', () => {
    const uis = [
        { triggerTitle: "O'Brien", newTitle: 'two', components: [] },
        { triggerTitle: 'two', newTitle: 'Display', components: [] }
    ];
    const { chestScreen, customUi, uiDefs } = generate(...uis);
    assert.deepEqual(uiDefs.ui_defs, ['ui/custom_chest_ui.json']);
    assert(!chestScreen.chest_label);
    for (const size of ['small', 'large']) {
        const { modifications } = chestScreen[size + '_chest_screen'];
        assert.equal(modifications.length, 2);
        assert.equal(modifications[0].value.requires, "($container_title = 'O\\'Brien')");
        assert.equal(modifications[1].value.requires, "($container_title = 'two')");
        for (const [index, mod] of modifications.entries()) {
            const name = mod.value.$screen_content.split('.')[1];
            assert.equal(customUi[name + '@custom_chest_ui.chest_panel'].$display_title, uis[index].newTitle);
        }
    }
    assert.throws(() => generate(uis[0], uis[0]), /unique trigger/);
});

test('vanilla grids use the native touch handler and collection with per-UI dimensions', () => {
    const small = templates.templates.vanilla();
    const large = templates.templates.double_chest();
    const { customUi: ui } = generate({ title: 'S', ...small }, { title: 'L', ...large });
    for (const [prefix, height] of [['ui_1_s', 54], ['ui_2_l', 108]]) {
        const grid = ui[prefix + '_dynamic_grid_1@common.container_grid'];
        assert.equal(grid.$grid_item_template, 'chest.chest_grid_item');
        assert.equal(grid.$item_collection_name, 'container_items');
        const panel = ui[prefix + '_content'];
        assert.deepEqual(panel.size, [162, height + 8]);
        const scroll = panel.controls[0]['dynamic_grid_1@common.scrolling_panel'];
        assert.equal(scroll.$scrolling_content, 'custom_chest_ui.' + prefix + '_dynamic_grid_1');
        assert.deepEqual(scroll.size, [162, height]);
        assert.equal(scroll.$scroll_box_visible_touch, false);
    }
    assert(!ui.image_template);
    assert(!ui.container_item);
    assert(!ui.scroll_view_control);
});

test('custom slot textures, grids, labels and pictures work inside and outside tabs', () => {
    const tab = createComponent('tab', 1, 2);
    tab.properties.toggle_index = 4;
    const grid = createComponent('dynamic_grid', 2, 3, 140, 60, {
        slot_width: 22, slot_selected_texture: 'user_uploaded:selection',
        scroll_indent_image_texture: 'user_uploaded:rail', tab_parent_id: tab.id
    });
    const label = createComponent('label', 3, 6);
    const picture = createComponent('container_item_with_picture', 0, 0, 28, 20, {
        picture: 'user_uploaded:book', collection_index: 9
    });
    const { customUi: ui } = generate({ title: 'Tabs', components: [tab, grid, label, picture, { ...label, id: 'other_label' }, { ...picture, id: 'other_pic' }] });
    const controls = ui.ui_1_tabs_content.controls;
    const names = controls.map(control => Object.keys(control)[0].split('@')[0]);
    assert.equal(new Set(names).size, names.length);
    const slot = controls[1]['container_item_with_picture_4@common.container_item'];
    assert.equal(slot.collection_index, 9);
    assert.deepEqual(slot.$cell_image_size, [28, 20]);
    assert.equal(slot.$path_to_image, 'textures/ui/custom/book');
    assert.equal(slot.$cell_image_selected_texture, 'textures/ui/recipe_book_touch_cell_selected');
    const page = controls.at(-1).page_4;
    assert.equal(page.bindings[0].source_control_name, 'toggle4');
    assert.equal(controls.at(-2)['tab_4@custom_chest_ui.tab_toggle'].$initial_index, 4);
    const scroll = page.controls[0]['dynamic_grid_2@common.scrolling_panel'];
    assert.equal(scroll.$scroll_indent_image_texture, 'textures/ui/custom/rail');
    const item = ui['ui_1_tabs_dynamic_grid_2_item@common.container_item'];
    assert.deepEqual(item.size, [22, 18]);
    assert.equal(item.$cell_image_selected_texture, 'textures/ui/custom/selection');
    assert(!JSON.stringify(ui).includes('user_uploaded:'));
});

test('every palette item exports and bundled texture references point to actual files', () => {
    const components = Object.keys(componentTypes).map(type => createComponent(type));
    const result = generate({ title: 'Example', components });
    const files = exporter.getExportFiles(result);
    const textures = exporter.getBundledTextures(files);
    assert.equal(result.customUi.ui_1_example_content.controls.length, components.length + 1);
    assert.equal(result.customUi.progress_bar.controls.length, 11);
    assert.equal(result.customUi.variant_cell.controls.length, 12);
    assert.equal(result.customUi.on_off_item.controls.length, 2);
    assert(textures.has('textures/ui/progress_bar/progress_bar9'));
    assert(textures.has('textures/ui/container_type/container_type9'));
    assert(!textures.has('textures/ui/ScrollRail'));
    for (const url of textures.values()) {
        assert(fs.existsSync(path.join(__dirname, '..', url)), url);
    }
});

test('old project anchors and selected slot paths migrate exactly once', () => {
    const slot = createComponent('container_item', 10, 4);
    slot.anchor_from = 'top_right';
    slot.anchor_to = 'center';
    slot.properties.slot_selected_texture = 'textures/ui/cell_image_selected';
    const original = { formatVersion: 3, components: [slot], uiProject: { uis: [{ components: [slot] }] } };
    const migrated = projectFormat.migrate(original);
    const again = projectFormat.migrate(migrated);
    assert.equal(again.anchorConvention, 'bedrock');
    for (const component of [again.components[0], again.uiProject.uis[0].components[0]]) {
        assert.equal(component.anchor_from, 'center');
        assert.equal(component.anchor_to, 'top_right');
        assert.equal(component.properties.slot_selected_texture, 'textures/ui/recipe_book_touch_cell_selected');
    }
    assert.equal(projectFormat.migrate({ ...original, formatVersion: 2 }).components[0].x, 3);
    assert.equal(original.components[0].anchor_from, 'top_right');
});

test('invalid inactive chest settings and duplicate UI identifiers fail before switching', () => {
    const data = projectFormat.build({
        components: [],
        uiProject: { uis: [{ id: 'first', components: [] }, { id: 'other', components: [] }] }
    });
    const other = data.uiProject.uis[1];
    assert.doesNotThrow(() => projectFormat.assertValid(data));
    other.settings = { dialogBackground: { name: 'missing' } };
    assert.throws(() => projectFormat.assertValid(data), /settings for chest UI 2/);
    other.settings = { dialogBackground: 'user_uploaded:wall' };
    other.id = 'first';
    assert.throws(() => projectFormat.assertValid(data), /Duplicate chest UI/);
});

test('automatic triggers stay unique after deleting a middle UI', () => {
    const manager = vm.runInContext('chestUiManager', context);
    const project = Object.assign(Object.create(manager), {
        uis: [manager.createDefaultUi()], captureActive() {}, loadActiveIntoEditor() {}, renderList() {}
    });
    project.addUi();
    project.addUi();
    project.deleteUi(project.uis[1].id);
    project.addUi();
    assert.equal(project.uis.length, 3);
    assert.equal(project.uis.at(-1).newTitle, 'Display Name 4');
    assert.equal(generate(...project.uis).chestScreen.small_chest_screen.modifications.length, 3);
});
