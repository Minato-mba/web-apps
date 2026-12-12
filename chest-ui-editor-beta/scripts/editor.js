const editor = {
    components: [],
    elements: new Map(),
    selectedComponent: null,
    selectedComponents: [],  // Array for multi-select
    lastClickedComponent: null,  // For Shift+Click range selection
    clipboard: null,  // Store copied components
    history: [],  // Undo/redo history
    historyIndex: -1,  // Current position in history
    maxHistorySize: 50,  // Maximum history entries
    snapToGrid: false,
    zoomLevel: 1,

    init: function () {
        this.canvas = document.getElementById('component-container');
        this.componentList = document.getElementById('component-list-container');
        this.editorCanvas = document.getElementById('editor-canvas');
        this.chestTopHalf = this.canvas.parentElement;  // Get the chest-top-half container
        this.setupEventListeners();
        this.setupCanvasDragDrop();
        this.setupComponentDragging();
        this.setupContextMenu();
        this.updateComponentList();
        this.setupZoom();
        

    },

    setupEventListeners: function () {
        const toggleGridButton = document.getElementById('toggle-grid');
        toggleGridButton.addEventListener('change', () => {
            this.canvas.parentElement.classList.toggle('grid-on', toggleGridButton.checked);
        });

        const snapToGridCheckbox = document.getElementById('snap-to-grid');
        snapToGridCheckbox.addEventListener('change', e => {
            this.snapToGrid = e.target.checked;
            e.target.blur();
        });

        document.addEventListener('keydown', e => {
            if (document.querySelector('dialog[open]') ||
                [...document.querySelectorAll('.settings-modal')].some(el => el.getClientRects().length)) return;

            const isEditingField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) ||
                e.target.isContentEditable;

            // Delete selected components
            if ((e.key === 'Delete' || e.key === 'Backspace') && !isEditingField) {
                e.preventDefault();
                if (this.selectedComponents.length > 0) {
                    // Delete all selected components as a batch
                    this.deleteComponents(this.selectedComponents);
                } else if (this.selectedComponent) {
                    this.removeComponent(this.selectedComponent);
                }
            }

            // Move selected components with arrow keys (1px at a time)
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && !isEditingField) {
                e.preventDefault();
                
                const componentsToMove = this.selectedComponents.length > 0 
                    ? this.selectedComponents 
                    : (this.selectedComponent ? [this.selectedComponent] : []);

                if (componentsToMove.length === 0) return;

                componentsToMove.forEach(component => {
                    switch(e.key) {
                        case 'ArrowUp':
                            component.y -= 1;
                            break;
                        case 'ArrowDown':
                            component.y += 1;
                            break;
                        case 'ArrowLeft':
                            component.x -= 1;
                            break;
                        case 'ArrowRight':
                            component.x += 1;
                            break;
                    }
                    this.updateComponentPosition(component);
                });

                // Save state once after all arrow key movements
                this.saveState('Move with arrow keys');
            }

            // Keyboard shortcuts for copy/paste/cut/undo/redo/select all
            if (e.ctrlKey || e.metaKey) {
                if (e.key === 'a' && !isEditingField) {
                    e.preventDefault();
                    this.selectAllComponents();
                } else if (e.key === 'c' && !isEditingField) {
                    e.preventDefault();
                    this.copyComponents();
                } else if (e.key === 'x' && !isEditingField) {
                    e.preventDefault();
                    this.cutComponents();
                } else if (e.key === 'v' && !isEditingField) {
                    e.preventDefault();
                    this.pasteComponents();
                } else if (e.key === 'z' && !e.shiftKey && !isEditingField) {
                    e.preventDefault();
                    this.undo();
                } else if ((e.key === 'y' || (e.key === 'z' && e.shiftKey)) && !isEditingField) {
                    e.preventDefault();
                    this.redo();
                }
            }
        });

        this.editorCanvas.addEventListener('wheel', e => {
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const delta = e.deltaY > 0 ? -0.1 : 0.1;
                this.adjustZoom(delta);
            }
        });
    },

    setupCanvasDragDrop() {
        const palette = document.querySelectorAll('.component-item');
        for (const item of palette) {
            item.addEventListener('dragstart', event => {
                event.dataTransfer.setData('component-type', item.dataset.type);
            });
            item.addEventListener('click', () => mobile.beginPlacement(item.dataset.type));
        }
        this.canvas.addEventListener('dragover', event => event.preventDefault());
        this.canvas.addEventListener('drop', event => {
            event.preventDefault();
            this.placeComponent(event.dataTransfer.getData('component-type'), event);
        });
    },

    placeComponent(type, point) {
        if (!Object.hasOwn(componentTypes, type)) return;
        const rect = this.canvas.getBoundingClientRect();
        const position = (value, start, scale, dimension, size) => {
            const raw = (value - start) / scale;
            const offset = this.snapToGrid ? util.snapToGrid(raw) : Math.round(raw);
            return Math.max(0, Math.min(offset, dimension - size));
        };
        const { defaultWidth, defaultHeight } = componentTypes[type];
        const x = position(point.clientX, rect.left, rect.width / this.canvas.offsetWidth, this.canvas.offsetWidth, defaultWidth);
        const y = position(point.clientY, rect.top, rect.height / this.canvas.offsetHeight, this.canvas.offsetHeight, defaultHeight);
        const component = createComponent(type, x, y);
        mobile.cancelPlacement();
        this.addComponent(component);
        this.selectComponent(component);
    },

    setupComponentDragging() {
        const area = this.editorCanvas;
        let gesture = null;
        let frame = 0;
        const draw = () => {
            frame = 0;
            const g = gesture;
            if (!g || !g.moved) return;
            if (g.offsets) {
                const dx = (g.x - g.startX) / g.scale;
                const dy = (g.y - g.startY) / g.scale;
                const parent = g.parent;
                const round = value => this.snapToGrid ? util.snapToGrid(value) : Math.round(value * 10) / 10;
                for (const { component, x, y } of g.offsets) {
                    component.x = round(x + dx);
                    component.y = round(y + dy);
                    this.updateComponentPosition(component, parent);
                }
            } else if (g.box) {
                const rect = area.getBoundingClientRect();
                const left = Math.min(g.x, g.startX);
                const top = Math.min(g.y, g.startY);
                const right = Math.max(g.x, g.startX);
                const bottom = Math.max(g.y, g.startY);
                Object.assign(g.box.style, {
                    left: `${left - rect.left + area.scrollLeft}px`,
                    top: `${top - rect.top + area.scrollTop}px`,
                    width: `${right - left}px`, height: `${bottom - top}px`
                });
                g.selection = [];
                for (const item of g.candidates) {
                    const hit = item.rect.left < right && item.rect.right > left &&
                        item.rect.top < bottom && item.rect.bottom > top;
                    item.element.classList.toggle('selecting', hit);
                    if (hit) g.selection.push(item.component);
                }
            }
        };
        const finish = cancel => {
            const g = gesture;
            if (!g) return;
            cancelAnimationFrame(frame);
            frame = 0;
            if (!cancel) draw();
            gesture = null;
            if (area.hasPointerCapture(g.id)) area.releasePointerCapture(g.id);
            g.box?.remove();
            for (const item of g.candidates || []) item.element.classList.remove('selecting');
            if (cancel) {
                for (const { component, x, y } of g.offsets || []) {
                    Object.assign(component, { x, y });
                    this.updateComponentPosition(component);
                }
            } else if (g.placement) {
                if (!g.moved) this.placeComponent(g.placement, { clientX: g.x, clientY: g.y });
            } else if (g.offsets) {
                if (g.moved) this.saveState('Move component');
            } else if (g.selection?.length) {
                this.selectMultipleComponents(g.selection);
            } else {
                this.selectComponent(null);
            }
        };
        area.addEventListener('pointerdown', event => {
            if (!event.isPrimary) {
                finish(true);
                return;
            }
            if (event.button !== 0 || gesture) return;
            const element = event.target.closest('.editor-component');
            const component = element && this.getComponentById(element.dataset.id);
            const placement = mobile.selectedComponentType;
            if (placement && !this.canvas.contains(event.target)) return;
            if (component && !placement && (event.ctrlKey || event.metaKey)) {
                this.toggleComponentSelection(component);
                return;
            }
            const g = {
                id: event.pointerId, startX: event.clientX, startY: event.clientY,
                x: event.clientX, y: event.clientY, placement, scale: this.zoomLevel
            };
            if (!placement && component) {
                if (!this.selectedComponents.includes(component)) this.selectComponent(component);
                g.parent = jsonUiLayout.getParentSize(this.canvas);
                g.offsets = this.selectedComponents.map(component => ({
                    component, x: component.x, y: component.y
                }));
            } else if (!placement && event.pointerType === 'mouse') {
                g.box = document.createElement('div');
                g.box.className = 'selection-box';
                g.candidates = this.components.flatMap(component => {
                    const element = this.elements.get(component.id);
                    if (!element || element.style.display === 'none') return [];
                    return [{ component, element, rect: element.getBoundingClientRect() }];
                });
                area.appendChild(g.box);
            }
            gesture = g;
            area.setPointerCapture(event.pointerId);
        });
        const track = event => {
            const g = gesture;
            if (!g || g.id !== event.pointerId) return;
            g.x = event.clientX;
            g.y = event.clientY;
            g.moved ||= Math.hypot(g.x - g.startX, g.y - g.startY) >= (event.pointerType === 'touch' ? 4 : 1);
            if (!frame && g.moved) frame = requestAnimationFrame(draw);
        };
        area.addEventListener('pointermove', track);
        area.addEventListener('pointerup', event => {
            if (event.pointerId !== gesture?.id) return;
            track(event);
            finish(false);
        });
        for (const type of ['pointercancel', 'lostpointercapture']) {
            area.addEventListener(type, event => {
                if (event.pointerId === gesture?.id) finish(true);
            });
        }
    },

    getComponentById: function (id) {
        return this.components.find(c => c.id === id) || null;
    },
    getTabs: function () {
        return this.components
            .filter(component => component.type === 'tab')
            .sort((a, b) => (Number(a.properties.toggle_index) || 0) - (Number(b.properties.toggle_index) || 0));
    },
    getActiveTab: function () {
        const tabs = this.getTabs();
        return tabs.find(tab => tab.properties.is_active) || tabs[0] || null;
    },
    isComponentVisibleInActiveTab: function (component) {
        if (!component?.properties?.tab_parent_id) return true;
        const activeTab = this.getActiveTab();
        return activeTab ? component.properties.tab_parent_id === activeTab.id : true;
    },
    prepareComponentForAdd: function (component) {
        if (component.type === 'tab') {
            const existingTabs = this.getTabs();
            component.properties.toggle_index = getNextToggleIndex(this.components);
            component.properties.is_active = existingTabs.length === 0;

            return true;
        }

        const activeTab = this.getActiveTab();
        if (activeTab && component.type !== 'tab' && !component.properties?.tab_parent_id) {
            component.properties = component.properties || {};
            component.properties.tab_parent_id = activeTab.id;
        }

        return true;
    },
    refreshTabVisibility: function () {
        const active = this.getActiveTab();
        this.canvas.parentElement.classList.toggle('has-tabs', !!active);
        for (const component of this.components) {
            const element = this.elements.get(component.id);
            if (!element) continue;
            if (component.type === 'tab') {
                element.classList.toggle('active', component === active);
            } else {
                const parent = component.properties.tab_parent_id;
                element.style.display = parent && active && parent !== active.id ? 'none' : '';
            }
        }
    },
    setActiveTab: function (tabId) {
        const tab = this.getComponentById(tabId);
        if (!tab || tab.type !== 'tab') return;

        this.components.forEach(component => {
            if (component.type === 'tab') {
                component.properties.is_active = component.id === tabId;
            }
        });

        for (const component of this.getTabs()) this.updateComponent(component);
        this.refreshTabVisibility();
        preview.updatePreview(this.getComponents());

    },
    addComponent: function (component) {
        if (!component) return;
        if (!this.prepareComponentForAdd(component)) return;

        if (component.zIndex === undefined) {
            const maxZIndex = this.components.reduce((max, comp) =>
                Math.max(max, comp.zIndex || 0), 0);

            component.zIndex = maxZIndex + 10;
        }

        this.components.push(component);
        this.renderComponent(component);
        if (component.type === 'tab') this.refreshTabVisibility();
        if (this.isComponentVisibleInActiveTab(component)) {
            preview.previewContainer.appendChild(preview.createElement(component));
        }
        this.updateComponentList();
        
        // Save state after adding component
        this.saveState('Add component');
    },
    replaceComponents(components) {
        this.elements.clear();
        this.components = components;
        this.lastClickedComponent = null;
        const fragment = document.createDocumentFragment();
        const size = jsonUiLayout.getParentSize(this.canvas);
        components.forEach((component, i) => {
            component.zIndex ??= (i + 1) * 10;
            this.renderComponent(component, fragment, size);
        });
        this.canvas.replaceChildren(fragment);
        this.selectComponent(null);
        this.refreshTabVisibility();
        this.updateComponentList();
        preview.updatePreview(components);
    },

    renderComponent: function (component, target = this.canvas, parentSize) {
        const componentType = componentTypes[component.type];
        if (!componentType) return;

        const html = componentType.render(component);
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = html;

        const element = tempDiv.firstElementChild;

        if (component.zIndex !== undefined) {
            element.style.zIndex = component.zIndex;
        } else {
            component.zIndex = 0; element.style.zIndex = 0;
        }

        target.appendChild(element);
        this.elements.set(component.id, element);
        jsonUiLayout.applyToElement(element, component, this.canvas, parentSize);
    },
    updateComponentPosition: function (component, parentSize) {
        const element = this.elements.get(component.id);
        if (!element) return;

        jsonUiLayout.applyToElement(element, component, this.canvas, parentSize);

        if (component.zIndex !== undefined) {
            element.style.zIndex = component.zIndex;
        }

        preview.updatePosition(component, parentSize);

        if (this.selectedComponent && this.selectedComponent.id === component.id) {
            const xInput = document.querySelector('[data-property="x"]');
            const yInput = document.querySelector('[data-property="y"]');

            if (xInput && xInput !== document.activeElement) xInput.value = component.x;
            if (yInput && yInput !== document.activeElement) yInput.value = component.y;
        }
    },
    updateComponent: function (component) {
        const element = this.elements.get(component.id);
        if (!element) return;

        // Check if this component was selected
        const wasSelected = this.selectedComponent && this.selectedComponent.id === component.id;
        const wasInMultiSelect = this.selectedComponents.includes(component);

        element.parentNode.removeChild(element);

        this.renderComponent(component);

        // Restore selection if it was selected
        if (wasSelected || wasInMultiSelect) {
            const newElement = this.elements.get(component.id);
            if (newElement) {
                newElement.classList.add('selected');
                if (wasSelected) {
                    this.selectedComponent = component;
                }
                if (!wasInMultiSelect) {
                    this.selectedComponents = [component];
                }
            }
        }

        if (!this.isComponentVisibleInActiveTab(component)) this.elements.get(component.id).style.display = 'none';
        preview.updateComponent(component);
    },
    refreshComponentLayouts() {
        const size = jsonUiLayout.getParentSize(this.canvas);
        for (const component of this.components) this.updateComponentPosition(component, size);
    },
    toggleComponentSelection: function (component) {
        const index = this.selectedComponents.indexOf(component);
        
        if (index > -1) {
            // Remove from selection
            this.selectedComponents.splice(index, 1);
            const element = this.elements.get(component.id);
            if (element) {
                element.classList.remove('selected');
            }
            
            const listItem = this.componentList.querySelector(`[data-id="${component.id}"]`);
            if (listItem) {
                listItem.classList.remove('selected');
            }
        } else {
            // Add to selection
            this.selectedComponents.push(component);
            const element = this.elements.get(component.id);
            if (element) {
                element.classList.add('selected');
            }
            
            const listItem = this.componentList.querySelector(`[data-id="${component.id}"]`);
            if (listItem) {
                listItem.classList.add('selected');
            }
        }

        // Update selectedComponent to the last selected
        this.selectedComponent = this.selectedComponents.length > 0 
            ? this.selectedComponents[this.selectedComponents.length - 1] 
            : null;

        mobile.syncToolbar();
        // Show properties for multi-select
        if (this.selectedComponents.length > 1) {
            propertiesPanel.showMultiSelectProperties(this.selectedComponents);
        } else if (this.selectedComponents.length === 1) {
            propertiesPanel.showPropertiesFor(this.selectedComponents[0]);
        } else {
            propertiesPanel.showPropertiesFor(null);
        }
    },

    selectMultipleComponents: function (components) {
        // Clear all previous selections
        const prevSelected = this.canvas.querySelectorAll('.editor-component.selected');
        prevSelected.forEach(el => el.classList.remove('selected'));

        const prevSelectedListItem = this.componentList.querySelectorAll('.component-list-item.selected');
        prevSelectedListItem.forEach(el => el.classList.remove('selected'));

        // Set new selections
        this.selectedComponents = [...components];
        this.selectedComponent = components.length > 0 ? components[0] : null;

        // Highlight all selected components
        components.forEach(comp => {
            const element = this.canvas.querySelector(`[data-id="${comp.id}"]`);
            if (element) {
                element.classList.add('selected');
            }

            const listItem = this.componentList.querySelector(`[data-id="${comp.id}"]`);
            if (listItem) {
                listItem.classList.add('selected');
            }
        });

        mobile.syncToolbar();
        // Show properties
        if (components.length > 1) {
            propertiesPanel.showMultiSelectProperties(components);
        } else if (components.length === 1) {
            propertiesPanel.showPropertiesFor(components[0]);
        } else {
            propertiesPanel.showPropertiesFor(null);
        }
    },

    selectAllComponents: function () {
        if (this.components.length === 0) return;
        
        // Select all components
        this.selectMultipleComponents(this.components.filter(c => this.isComponentVisibleInActiveTab(c)));
        
        console.log(`Selected all ${this.components.length} component(s)`);
    },

    selectRangeInList: function (startComponent, endComponent, sortedComponents) {
        // Find the indices of start and end components
        const startIndex = sortedComponents.findIndex(c => c.id === startComponent.id);
        const endIndex = sortedComponents.findIndex(c => c.id === endComponent.id);
        
        if (startIndex === -1 || endIndex === -1) return;
        
        // Determine range direction
        const minIndex = Math.min(startIndex, endIndex);
        const maxIndex = Math.max(startIndex, endIndex);
        
        // Select all components in range
        const componentsInRange = sortedComponents.slice(minIndex, maxIndex + 1);
        this.selectMultipleComponents(componentsInRange);
    },

    selectComponent: function (component) {
        // Clear all previous selections
        const prevSelected = this.canvas.querySelectorAll('.editor-component.selected');
        prevSelected.forEach(el => el.classList.remove('selected'));

        const prevSelectedListItem = this.componentList.querySelectorAll('.component-list-item.selected');
        prevSelectedListItem.forEach(el => el.classList.remove('selected'));

        // Clear multi-select array
        this.selectedComponents = [];
        this.selectedComponent = component;
        mobile.syncToolbar();
        if (component?.properties.tab_parent_id && !this.isComponentVisibleInActiveTab(component)) {
            this.setActiveTab(component.properties.tab_parent_id);
        }
        if (component) {
            if (component.type === 'tab') {
                this.setActiveTab(component.id);
            }

            // Add to multi-select array
            this.selectedComponents.push(component);

            const element = this.elements.get(component.id);
            if (element) {
                element.classList.add('selected');
            }

            const listItem = this.componentList.querySelector(`[data-id="${component.id}"]`);
            if (listItem) {
                listItem.classList.add('selected');
            }
        }

        propertiesPanel.showPropertiesFor(component);
    },
    removeComponent(component) {
        this.deleteComponents([component]);
    },

    deleteComponents(items) {
        if (!items.length) return;
        const ids = new Set(items.map(c => c.id));
        const remaining = this.components.filter(c => !ids.has(c.id) && !ids.has(c.properties.tab_parent_id));
        const tabs = remaining.filter(c => c.type === 'tab');
        if (tabs.length && !tabs.some(tab => tab.properties.is_active)) tabs[0].properties.is_active = true;
        this.replaceComponents(remaining);
        this.saveState('Delete components');
    },

    clearComponents() {
        this.replaceComponents([]);
    },
    getComponents: function () {
        return [...this.components].sort((a, b) => {
            return (a.zIndex || 0) - (b.zIndex || 0);
        });
    },
    updateComponentList: function () {
        if (!this.componentList) return;

        this.componentList.innerHTML = '';

        if (this.components.length === 0) {
            this.componentList.innerHTML = '<p class="no-components">No components added</p>';
            return;
        }

        const sortedComponents = [...this.components].sort((a, b) => {
            return (b.zIndex || 0) - (a.zIndex || 0);
        });

        sortedComponents.forEach((component, index) => {
            const componentType = componentTypes[component.type];
            if (!componentType) return;

            const listItem = document.createElement('div');
            listItem.className = 'component-list-item';
            if (this.selectedComponent && this.selectedComponent.id === component.id) {
                listItem.classList.add('selected');
            }
            listItem.setAttribute('data-id', component.id);

            let displayInfo = '';
            if (component.type === 'label') {
                displayInfo = `"${util.escapeHtml(component.properties.text.substring(0, 15))}"`;
                if (component.properties.text.length > 15) displayInfo += '...';
            } else if (component.type === 'tab') {
                displayInfo = component.properties.show_label && component.properties.label_text
                    ? util.escapeHtml(component.properties.label_text)
                    : `Tab ${component.properties.toggle_index || 1}`;
            } else if (component.properties.collection_index !== undefined) {
                displayInfo = `Index: ${component.properties.collection_index}`;
            }

            listItem.innerHTML = `
                <div class="component-info-container">
                    <span class="component-type">${componentType.name}</span>
                    <span class="component-info">${displayInfo}</span>
                </div>
                <div class="reorder-controls">
                    <button class="move-up-btn" title="Move Up" ${index === 0 ? 'disabled' : ''}>↑</button>
                    <button class="move-down-btn" title="Move Down" ${index === sortedComponents.length - 1 ? 'disabled' : ''}>↓</button>
                </div>
            `;

            listItem.addEventListener('click', (e) => {
                e.stopPropagation();
                
                // Shift+Click for range selection
                if (e.shiftKey && this.lastClickedComponent) {
                    e.preventDefault();
                    this.selectRangeInList(this.lastClickedComponent, component, sortedComponents);
                }
                // Ctrl+Click for toggle selection
                else if (e.ctrlKey || e.metaKey) {
                    e.preventDefault();
                    this.toggleComponentSelection(component);
                    this.lastClickedComponent = component;
                }
                // Regular click
                else {
                    this.selectComponent(component);
                    this.lastClickedComponent = component;
                    mobile.closeDrawer();
                }
            });

            const moveUpBtn = listItem.querySelector('.move-up-btn');
            const moveDownBtn = listItem.querySelector('.move-down-btn');

            moveUpBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (index > 0) {
                    this.reorderComponent(component, 1);
                }
            });

            moveDownBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (index < sortedComponents.length - 1) {
                    this.reorderComponent(component, -1);
                }
            });

            this.componentList.appendChild(listItem);
        });
    },
    reorderComponent: function (component, direction) {
        this.components.forEach((c, index) => {
            if (c.zIndex === undefined) {
                c.zIndex = index * 10;
            }
        });

        const sortedComponents = [...this.components].sort((a, b) => {
            return (a.zIndex || 0) - (b.zIndex || 0);
        });

        const currentIndex = sortedComponents.findIndex(c => c.id === component.id);
        const targetIndex = currentIndex + direction;

        if (targetIndex < 0 || targetIndex >= sortedComponents.length) {
            return;
        }

        const targetComponent = sortedComponents[targetIndex];
        sortedComponents[currentIndex] = targetComponent;
        sortedComponents[targetIndex] = component;
        sortedComponents.forEach((item, i) => {
            item.zIndex = (i + 1) * 10;
            this.elements.get(item.id).style.zIndex = item.zIndex;
        });

        this.updateComponentList();
        preview.updatePreview(this.getComponents());
        this.saveState('Reorder components');
    },
    setupZoom: function () {
        const zoomControls = document.createElement('div');
        zoomControls.className = 'zoom-controls';
        zoomControls.innerHTML = `
            <button id="editor-zoom-out" class="zoom-btn" title="Zoom Out">−</button>
            <button id="editor-zoom-level" class="zoom-level" title="Fit layout">100%</button>
            <button id="editor-zoom-in" class="zoom-btn" title="Zoom In">+</button>
            <button id="editor-zoom-reset" class="zoom-btn" title="Reset Zoom">↺</button>
        `;

        const headerControls = document.querySelector('.editor-area .panel-header .editor-controls-container');
        if (headerControls) {
            headerControls.prepend(zoomControls);
        }

        document.getElementById('editor-zoom-in').addEventListener('click', () => this.adjustZoom(0.1));
        document.getElementById('editor-zoom-out').addEventListener('click', () => this.adjustZoom(-0.1));
        document.getElementById('editor-zoom-reset').addEventListener('click', () => this.setZoom(1));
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
        util.zoomCanvas(this.editorCanvas, this.zoomLevel);
    },

    updateZoomDisplay: function () {
        const display = document.getElementById('editor-zoom-level');
        if (display) {
            display.textContent = `${Math.round(this.zoomLevel * 100)}%`;
        }
    },

    setupContextMenu: function () {
        const contextMenu = document.getElementById('context-menu');
        const copyBtn = document.getElementById('context-copy');
        const cutBtn = document.getElementById('context-cut');
        const pasteBtn = document.getElementById('context-paste');

        // Show context menu on right-click
        this.editorCanvas.addEventListener('contextmenu', (e) => {
            e.preventDefault();

            // Only show if components are selected
            if (this.selectedComponents.length === 0) {
                contextMenu.style.display = 'none';
                return;
            }

            // Position menu at mouse location
            contextMenu.style.left = `${e.clientX}px`;
            contextMenu.style.top = `${e.clientY}px`;
            contextMenu.style.display = 'block';

            // Show paste option only if clipboard has content
            if (this.clipboard && this.clipboard.length > 0) {
                pasteBtn.style.display = 'flex';
            } else {
                pasteBtn.style.display = 'none';
            }
        });

        // Hide context menu when clicking elsewhere
        document.addEventListener('click', () => {
            contextMenu.style.display = 'none';
        });

        // Context menu actions
        copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.copyComponents();
            contextMenu.style.display = 'none';
        });

        cutBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.cutComponents();
            contextMenu.style.display = 'none';
        });

        pasteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.pasteComponents();
            contextMenu.style.display = 'none';
        });
    },

    copyComponents: function () {
        if (this.selectedComponents.length === 0) return;

        const tabs = new Set(this.selectedComponents.filter(c => c.type === 'tab').map(c => c.id));
        this.clipboard = structuredClone(this.getComponents().filter(c =>
            this.selectedComponents.includes(c) || tabs.has(c.properties.tab_parent_id)));
    },

    cutComponents() {
        if (!this.selectedComponents.length) return;
        this.copyComponents();
        this.deleteComponents(this.selectedComponents);
    },

    pasteComponents() {
        if (!this.clipboard?.length) return;
        const pasted = structuredClone(this.clipboard);
        const ids = new Map(pasted.map(c => [c.id, util.generateUniqueId()]));
        const active = this.getActiveTab();
        let next = getNextToggleIndex(this.components);
        let top = this.getComponents().at(-1)?.zIndex || 0;
        for (const item of pasted) {
            item.id = ids.get(item.id);
            top += 10;
            item.zIndex = top;
            item.x += 10;
            item.y += 10;
            if (item.type === 'tab') {
                item.properties.toggle_index = next++;
                item.properties.is_active = !active && item === pasted.find(c => c.type === 'tab');
            } else {
                item.properties.tab_parent_id = ids.get(item.properties.tab_parent_id) || active?.id;
            }
        }
        this.replaceComponents([...this.components, ...pasted]);
        this.selectMultipleComponents(pasted.filter(c => this.isComponentVisibleInActiveTab(c)));
        this.saveState('Paste components');
    },

    saveState: function (action) {
        // Create deep clone of current state
        const state = {
            action: action,
            timestamp: Date.now(),
            components: JSON.parse(JSON.stringify(this.components))
        };

        state.settings = structuredClone(chestUiManager.getActiveUi()?.settings);
        // Remove any states after current index (for redo after undo)
        this.history = this.history.slice(0, this.historyIndex + 1);

        // Add new state
        this.history.push(state);

        // Limit history size
        if (this.history.length > this.maxHistorySize) {
            this.history.shift();
        } else {
            this.historyIndex++;
        }

        mobile.syncToolbar();
    },

    undo: function () {
        if (this.historyIndex <= 0) {
            console.log('Nothing to undo');
            return;
        }

        this.historyIndex--;
        this.restoreState(this.history[this.historyIndex]);
        console.log(`Undo: ${this.history[this.historyIndex].action} (${this.historyIndex + 1}/${this.history.length})`);
    },

    redo: function () {
        if (this.historyIndex >= this.history.length - 1) {
            console.log('Nothing to redo');
            return;
        }

        this.historyIndex++;
        this.restoreState(this.history[this.historyIndex]);
        console.log(`Redo: ${this.history[this.historyIndex].action} (${this.historyIndex + 1}/${this.history.length})`);
    },

    restoreState(state) {
        const ui = chestUiManager.getActiveUi();
        if (ui && state.settings) ui.settings = structuredClone(state.settings);
        this.replaceComponents(structuredClone(state.components));
        if (ui) {
            util.applySettings(ui.settings);
            chestUiManager.updateTitleDisplay(ui);
        }
        mobile.syncToolbar();
    }
};
