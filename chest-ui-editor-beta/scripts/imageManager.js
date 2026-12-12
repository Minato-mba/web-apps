const imageManager = {
    uploadedImages: {},

    isTexturePath(value) {
        return typeof value === 'string' && /^[A-Za-z0-9_./:-]*$/.test(value) && !value.includes('..');
    },

    // Only files owned by the editor are shipped. Other paths are resolved
    // by Bedrock's vanilla pack or a resource pack supplied by the author.
    bundledUrl(path) {
        const match = /^textures\/ui\/(book_ui|shard_ui|combiner_cross|dark_plus|pot(?:\/pot)?|on_off\/on_off(?:_active)?|container_type\/container_type[0-9]|progress_bar\/progress_bar[0-9]?)$/.exec(path);
        return match ? `assets/images/ui/${match[1]}.png` : null;
    },

    generateImageName: function (filename) {
        const baseName = String(filename || 'image').replace(/\.[^/.]+$/, '');
        const sanitizedName = baseName.replace(/[^a-z0-9_]/gi, '_').toLowerCase();
        const uniqueId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        return `custom_${sanitizedName}_${uniqueId}`;
    },

    async readImage(file) {
        if (file.size > 25 * 1024 * 1024) throw new Error('Choose an image smaller than 25 MB.');
        const url = URL.createObjectURL(file);
        const image = new Image();
        try {
            image.src = url;
            await image.decode();
            const { naturalWidth: width, naturalHeight: height } = image;
            if (!width || !height || width * height > 16777216) throw new Error('Unsupported image size.');
            // Preserve PNGs byte-for-byte. Encode other supported formats as actual
            // PNG data so Bedrock never receives a JPEG or WebP with a .png suffix.
            const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
            let data;
            if (header.join() === '137,80,78,71,13,10,26,10') {
                data = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onerror = () => reject(reader.error);
                    reader.onload = () => resolve(reader.result);
                    reader.readAsDataURL(new Blob([file], { type: 'image/png' }));
                });
            } else {
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                canvas.getContext('2d').drawImage(image, 0, 0);
                data = canvas.toDataURL('image/png');
            }
            return { data, type: 'image/png', originalName: file.name };
        } catch {
            throw new Error(`Could not read ${file.name}. Use an image up to 16 megapixels.`);
        } finally {
            URL.revokeObjectURL(url);
        }
    },

    async storeImage(file) {
        const path = 'user_uploaded:' + this.generateImageName(file.name);
        const images = this.uploadedImages;
        images[path] = await this.readImage(file);
        return path;
    },

    async pngPayload(image) {
        // Older browser saves can contain a JPEG or WebP with a PNG destination.
        if (image.data.startsWith('data:image/png;base64,iVBORw0KGgo')) {
            return image.data.split(',')[1];
        }
        const blob = await (await fetch(image.data)).blob();
        const converted = await this.readImage(new File([blob], image.originalName || 'texture', { type: blob.type }));
        return converted.data.split(',')[1];
    },

    getImageUrl: function (path) {
        if (!path || typeof path !== 'string') return '';
        if (path.startsWith('user_uploaded:')) {
            return this.uploadedImages[path]?.data || '';
        }
        const local = this.bundledUrl(path);
        if (local) return new URL(local, document.baseURI).href;
        if (path.startsWith('textures/ui/')) {
            const filename = path.replace('textures/ui/', '');
            return `https://raw.githubusercontent.com/Mojang/bedrock-samples/main/resource_pack/textures/ui/${filename}.png`;
        }
        return `assets/${path.replace('textures', 'images')}.png`;
    },

    isUploadedImage: function (path) {
        return typeof path === 'string' && path.startsWith('user_uploaded:');
    },

    deleteImage: function (path) {
        delete this.uploadedImages[path];
    }
};
