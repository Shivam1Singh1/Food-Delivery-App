import fs from 'node:fs/promises';
import path from 'node:path';
import { UPLOAD_DIR } from '../config/paths.js';

/**
 * Deletes an uploaded image, ignoring the case where it is already gone.
 * Shared by the food controller (replacing or removing a dish) and the error
 * handler (discarding the upload from a request that failed).
 */
export const removeImage = async (filename) => {
    if (!filename) return;
    try {
        // basename() stops a stored "../" ever escaping the uploads directory.
        await fs.unlink(path.join(UPLOAD_DIR, path.basename(filename)));
    } catch (error) {
        if (error.code !== 'ENOENT') console.error('Failed to delete image:', error.message);
    }
};
