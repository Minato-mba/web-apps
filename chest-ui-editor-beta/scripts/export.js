const exporter = {
    getBundledTextures(files) {
        const paths = new Map();
        function visit(obj) {
            for (const [key, value] of Object.entries(obj)) {
                if (value && typeof value === 'object') visit(value);
                if (typeof value !== 'string' || !/(?:texture|path_to_image)$/.test(key)) continue;
                const url = imageManager.bundledUrl(value);
                if (url) paths.set(value, url);
            }
        }
        visit(files);
        return paths;
    },

    getExportFiles: function (json) {
        if (json && json.uiDefs && json.chestScreen && json.customUi) {
            const files = {
                "_ui_defs.json": json.uiDefs,
                "chest_screen.json": json.chestScreen,
                "custom_chest_ui.json": json.customUi
            };

            return files;
        }

        return {
            "chest_screen.json": json
        };
    },

    async createResourcePackZip(json, settings = null) {
        const zip = new JSZip();
        const resourcePack = zip.folder('ChestUI_ResourcePack');
        const exportFiles = this.getExportFiles(json);
        const project = projectFormat.build({
            components: editor.getComponents(),
            uiProject: chestUiManager.toJSON(),
            settings: chestUiManager.getActiveUi()?.settings || settings
        });
        projectFormat.assertValid(project);
        zip.file('chest_ui_data.json', JSON.stringify(project));
        resourcePack.file('manifest.json', JSON.stringify(this.generateManifestJson(), null, 2));
        for (const [name, file] of Object.entries(exportFiles)) {
            resourcePack.file(`ui/${name}`, JSON.stringify(file, null, 2));
        }

        // Keep uploads from inactive pages for a lossless ZIP round trip.
        for (const [path, image] of Object.entries(imageManager.uploadedImages)) {
            if (!/^user_uploaded:[a-z0-9_-]+$/i.test(path)) throw new Error('Invalid uploaded texture name.');
            const payload = await imageManager.pngPayload(image);
            resourcePack.file(`${getExportTexturePath(path)}.png`, payload, { base64: true, compression: 'STORE' });
        }
        await Promise.all([...this.getBundledTextures(exportFiles)].map(async ([path, url]) => {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Could not load bundled texture ${url} (${response.status}).`);
            resourcePack.file(`${path}.png`, await response.arrayBuffer(), { compression: 'STORE' });
        }));
        return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    },

    generateManifestJson: function () {
        return {
            "format_version": 2,
            "header": {
                "name": "Custom Chest UI",
                "description": "Custom chest UI created with Chest UI Editor",
                "uuid": this.generateUUID(),
                "version": [1, 0, 0],
                "min_engine_version": [1, 16, 0]
            },
            "modules": [
                {
                    "type": "resources",
                    "uuid": this.generateUUID(),
                    "version": [1, 0, 0]
                }
            ]
        };
    },

    generateUUID: function () {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            const r = Math.random() * 16 | 0,
                v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    },

    exportProject: async function () {
        try {
            const exportButton = document.getElementById('export-json');
            const originalText = exportButton.innerHTML;
            exportButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span class="button-text">Processing...</span>';
            exportButton.disabled = true;

            const settings = chestUiManager.getActiveUi()?.settings || defaultSettings;
            const json = preview.generateProjectJSON(settings, chestUiManager.getExportUis());
            const zipBlob = await this.createResourcePackZip(json, settings);

            // Create a blob with explicit MIME type for ZIP files
            const properZipBlob = new Blob([zipBlob], { type: 'application/zip' });

            const a = document.createElement('a');
            a.href = URL.createObjectURL(properZipBlob);
            a.download = "ChestUI_ResourcePack.zip";
            a.setAttribute('download', 'ChestUI_ResourcePack.zip'); // Force download attribute
            document.body.appendChild(a);
            a.click();

            setTimeout(() => {
                document.body.removeChild(a);
                URL.revokeObjectURL(a.href);
                exportButton.innerHTML = originalText;
                exportButton.disabled = false;
            }, 100);

        } catch (error) {
            console.error("Error exporting project:", error);
            alert("Error creating resource pack: " + error.message);

            document.getElementById('export-json').innerHTML = '<i class="fas fa-file-export"></i><span class="button-text">Export</span>';
            document.getElementById('export-json').disabled = false;
        }
    }
};

function importZipProject() {
    util.importZipFile(async (data, imageFiles) => {
        try {
            projectFormat.assertValid(data);

            const uploads = {};
            for (const { file, path } of imageFiles) {
                uploads[path] = await imageManager.readImage(file);
            }
            data.uploadedImages = uploads;

            if (!projectFormat.apply(data, { silent: true })) {
                throw new Error('Imported ZIP project failed validation after loading images.');
            }

            try {
                projectFormat.persistLocal(projectFormat.buildFromEditor());
            } catch (error) {
                alert('Project opened in the editor. ' + error.message + ' Keep your ZIP as a backup.');
                return;
            }

            alert(`Project imported successfully (format ${projectFormat.FORMAT_LABEL}).`);
        } catch (err) {
            console.error('Error importing project:', err);
            alert('Error importing project: ' + err.message);
        }
    });
}
