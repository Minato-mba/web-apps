// Mobile and desktop share the same controls and listeners. A native dialog
// temporarily hosts a panel so inputs, uploads and selection never diverge.
const mobile = {
    selectedComponentType: null,
    currentView: 'editor',
    isMobileViewport() {
        return window.matchMedia('(max-width: 1024px)').matches;
    },

    init() {
        this.drawer = document.getElementById('mobile-drawer');
        this.toolbar = document.getElementById('mobile-editor-toolbar');
        this.hint = document.getElementById('mobile-placement-instructions');
        const drawers = {
            'project-menu': ['.project-actions', 'Project'],
            'show-components': ['.component-palette-panel', 'Add component'],
            'show-templates': ['.template-selector-panel', 'Templates'],
            'mobile-chest-ui-button': ['.chest-ui-manager-panel', 'Chest UIs'],
            'mobile-list-button': ['.components-list-panel', 'Layers'],
            'mobile-properties-button': ['.properties-panel', 'Properties']
        };
        for (const [id, [selector, title]] of Object.entries(drawers)) {
            const button = document.getElementById(id);
            button.setAttribute('aria-haspopup', 'dialog');
            button.addEventListener('click', () => {
                if (id !== 'project-menu') this.switchView('editor');
                this.openDrawer(document.querySelector(selector), title);
            });
        }
        document.getElementById('drawer-done').addEventListener('click', () => this.closeDrawer());
        this.drawer.addEventListener('cancel', event => {
            event.preventDefault();
            this.closeDrawer();
        });
        this.drawer.addEventListener('click', event => {
            if (event.target === this.drawer || event.target.closest('.project-actions button')) this.closeDrawer();
        });
        document.getElementById('delete-selection').addEventListener('click', () => {
            editor.deleteComponents(editor.selectedComponents);
            this.closeDrawer();
        });
        document.getElementById('cancel-placement').addEventListener('click', () => this.cancelPlacement());
        document.getElementById('undo').addEventListener('click', () => editor.undo());
        document.getElementById('redo').addEventListener('click', () => editor.redo());
        for (const view of ['editor', 'preview']) {
            document.getElementById('show-' + view).addEventListener('click', () => this.switchView(view));
        }
        for (const item of document.querySelectorAll('.component-item, .template-item')) {
            item.setAttribute('role', 'button');
            item.tabIndex = 0;
            item.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    item.click();
                }
            });
        }
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                this.cancelPlacement();
                document.getElementById('export-dropdown').style.display = 'none';
            }
        });
        const breakpoint = window.matchMedia('(max-width: 1024px)');
        const update = () => {
            this.closeDrawer();
            this.cancelPlacement();
            this.switchView(this.currentView);
            document.querySelectorAll('.component-item').forEach(item => {
                item.draggable = !breakpoint.matches;
            });
            this.syncToolbar();
        };
        breakpoint.addEventListener('change', update);
        update();
        this.setupZoom(editor.editorCanvas, editor);
        this.setupZoom(preview.previewCanvas, preview);
    },

    syncToolbar() {
        if (!this.toolbar) return;
        document.getElementById('mobile-properties-button').disabled = !editor.selectedComponent;
        document.getElementById('undo').disabled = editor.historyIndex <= 0;
        document.getElementById('redo').disabled = editor.historyIndex >= editor.history.length - 1;
    },

    switchView(view) {
        this.cancelPlacement();
        this.currentView = view;
        document.body.dataset.view = view;
        for (const name of ['editor', 'preview']) {
            const button = document.getElementById('show-' + name);
            button.classList.toggle('active', name === view);
            button.setAttribute('aria-pressed', String(name === view));
        }
    },

    openDrawer(panel, title) {
        this.closeDrawer();
        this.placeholder = document.createComment('Panel location');
        panel.before(this.placeholder);
        document.getElementById('drawer-body').appendChild(panel);
        this.panel = panel;
        const properties = panel.classList.contains('properties-panel');
        document.getElementById('drawer-heading').textContent = properties && editor.selectedComponent
            ? componentTypes[editor.selectedComponent.type].name : title;
        document.getElementById('delete-selection').hidden = !properties;
        this.drawer.showModal();
        document.getElementById('drawer-body').scrollTop = 0;
        if (properties) document.getElementById('properties-container').scrollTop = 0;
    },

    closeDrawer() {
        if (!this.drawer?.open) return;
        this.drawer.close();
        this.placeholder.replaceWith(this.panel);
        this.panel = null;
    },

    beginPlacement(type) {
        this.closeDrawer();
        this.switchView('editor');
        this.selectedComponentType = type;
        this.hint.querySelector('span').textContent = `Tap to place ${componentTypes[type].name}`;
        this.hint.hidden = false;
        editor.canvas.classList.add('placing');
    },

    cancelPlacement() {
        this.selectedComponentType = null;
        if (this.hint) this.hint.hidden = true;
        editor.canvas?.classList.remove('placing');
    },

    setupZoom(canvas, target) {
        let initial = null;
        const distance = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        canvas.addEventListener('touchstart', event => {
            if (event.touches.length === 2) {
                event.preventDefault();
                initial = { distance: distance(event.touches), zoom: target.zoomLevel };
            }
        }, { passive: false });
        canvas.addEventListener('touchmove', event => {
            if (!initial?.distance || event.touches.length !== 2) return;
            event.preventDefault();
            target.setZoom(Math.max(0.25, Math.min(3, initial.zoom * distance(event.touches) / initial.distance)));
        }, { passive: false });
        for (const event of ['touchend', 'touchcancel']) {
            canvas.addEventListener(event, () => { initial = null; });
        }

        // Fit the initial chest to available space, preserving any manual zoom.
        const fit = () => {
            if (!canvas.clientWidth || !canvas.clientHeight || target.manualZoom) return;
            const panelHeight = parseFloat(canvas.querySelector('.chest-panel').style.height) || 166;
            const scale = Math.min((canvas.clientWidth - 32) / 176, (canvas.clientHeight - 32) / panelHeight, 3);
            target.setZoom(Math.max(0.5, Math.floor(scale * 20) / 20), false);
        };
        canvas.closest('.panel').querySelector('.zoom-level').addEventListener('click', () => {
            target.manualZoom = false;
            fit();
        });
        const observer = new ResizeObserver(fit);
        observer.observe(canvas);
        observer.observe(canvas.querySelector('.chest-panel'));
    }
};
