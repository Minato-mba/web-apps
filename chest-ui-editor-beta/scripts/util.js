const util = {
    escapeHtml: function (value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    },

    generateUniqueId: () => {
        return 'component_' + Math.random().toString(36).substr(2, 9);
    },


    rgbArrayToHex: (rgbArray) => {
        if (!Array.isArray(rgbArray) || rgbArray.length < 3) {
            return '#FFFFFF';
        }

        const r = Math.round(rgbArray[0] * 255);
        const g = Math.round(rgbArray[1] * 255);
        const b = Math.round(rgbArray[2] * 255);

        return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
    },


    hexToRgbArray: (hex) => {

        hex = hex.replace('#', '');


        const r = parseInt(hex.substring(0, 2), 16) / 255;
        const g = parseInt(hex.substring(2, 4), 16) / 255;
        const b = parseInt(hex.substring(4, 6), 16) / 255;


        return [r, g, b];
    },
    snapToGrid: (value, gridSize = 18) => {
        return Math.round(value / gridSize) * gridSize;
    },
    formatNumber: (value, decimals = 1) => {
        return Number(value).toFixed(decimals);
    },
    saveToLocalStorage: (key, data) => {
        try {
            if (data === null) {
                localStorage.removeItem(key);
                return;
            }


            const serialized = JSON.stringify(data);


            localStorage.setItem(key, serialized);
            return true;
        } catch (e) {
            console.error('Error saving to local storage:', e);

            if (e.name === 'QuotaExceededError') {
                alert('Storage quota exceeded. Try clearing some browser data.');
            }
            return false;
        }
    },
    loadFromLocalStorage: (key) => {
        try {
            const data = localStorage.getItem(key);
            if (!data) {
                return null;
            }

            const parsed = JSON.parse(data);
            return parsed;
        } catch (e) {
            console.error('Error loading from local storage:', e);
            return null;
        }
    },
    downloadJSON: (data, filename = 'chest_ui.json') => {
        const json = JSON.stringify(data, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();


        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 100);
    },
    uploadFile: (onLoad, accept = 'application/json') => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;

        input.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const data = JSON.parse(event.target.result);
                    onLoad(data);
                } catch (error) {
                    console.error('Error parsing JSON file:', error);
                    alert('Invalid JSON file');
                }
            };
            reader.readAsText(file);
        };

        input.click();
    },
    importZipFile: (onLoad) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.zip';

        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            if (file.size > 25 * 1024 * 1024) {
                alert('ZIP is too large. The maximum supported archive size is 25 MB.');
                return;
            }

            try {
                const zipData = await file.arrayBuffer();
                const zip = await JSZip.loadAsync(zipData);
                const entries = Object.values(zip.files);
                if (entries.length > 500) {
                    throw new Error('ZIP contains too many files (maximum 500).');
                }
                const totalUncompressed = entries.reduce((total, entry) => {
                    return total + Number(entry?._data?.uncompressedSize || 0);
                }, 0);
                if (totalUncompressed > 100 * 1024 * 1024) {
                    throw new Error('ZIP expands beyond the 100 MB safety limit.');
                }

                const jsonFile = zip.file("chest_ui_data.json");
                if (!jsonFile) {
                    alert('Invalid ZIP file: Missing UI data (chest_ui_data.json not found)');
                    return;
                }

                const jsonContent = await jsonFile.async('string');
                if (jsonContent.length > 5 * 1024 * 1024) {
                    throw new Error('chest_ui_data.json exceeds the 5 MB safety limit.');
                }
                let data;
                try {
                    data = JSON.parse(jsonContent);
                } catch (parseError) {
                    alert('Invalid ZIP file: chest_ui_data.json is not valid JSON.');
                    return;
                }

                const imagePromises = [];
                const imageFiles = [];

                // JSZip.folder() also creates missing folders and shares the archive's
                // files map, so it cannot tell us whether a legacy folder exists.
                for (const entry of entries) {
                    const match = /^(?:ChestUI_ResourcePack\/textures\/ui\/custom|images)\/([\w-]+)\.png$/i.exec(entry.name);
                    if (!entry.dir && match) {
                        imagePromises.push(entry.async('blob').then(blob => {
                            imageFiles.push({
                                file: new File([blob], `${match[1]}.png`, { type: 'image/png' }),
                                path: `user_uploaded:${match[1]}`
                            });
                        }));
                    }
                }

                await Promise.all(imagePromises);

                onLoad(data, imageFiles);
            } catch (error) {
                console.error('Error importing ZIP file:', error);
                alert('Error importing ZIP file: ' + error.message);
            }
        };

        input.click();
    },
    applySettings(settings) {
        for (const canvas of [editor.editorCanvas, preview.previewCanvas]) {
            const panel = canvas.querySelector('.chest-panel');
            panel.style.height = `${settings.mainPanelHeight}px`;
            const content = panel.querySelector('.component-container');
            content.style.width = `${jsonUiLayout.DEFAULT_PARENT_WIDTH}px`;
            content.style.height = `${jsonUiLayout.contentHeight(settings)}px`;
            content.style.zIndex = settings.mainPanelLayer;
            panel.querySelector('.chest-close-button').style.display = settings.showCloseButton === false ? 'none' : 'block';
        }
        editor.refreshComponentLayouts();
        editor.applyZoom();
        preview.applyZoom();
    },

    zoomCanvas(canvas, level) {
        const panel = canvas.querySelector('.chest-panel');
        const height = parseFloat(panel.style.height) || defaultSettings.mainPanelHeight;
        canvas.style.setProperty('--scaled-width', `${176 * level}px`);
        canvas.style.setProperty('--scaled-height', `${height * level}px`);
        panel.style.transform = `scale(${level})`;
    }
};
