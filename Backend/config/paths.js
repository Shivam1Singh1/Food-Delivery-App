import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

/**
 * Absolute paths derived from this file location rather than process.cwd(),
 * so uploaded images resolve no matter which directory the server is
 * started from.
 */
const here = path.dirname(fileURLToPath(import.meta.url));

export const BACKEND_ROOT = path.resolve(here, '..');

/**
 * Overridable with UPLOAD_DIR so a test run can point at a temporary folder
 * and never read, write or delete inside the real uploads directory.
 */
export const UPLOAD_DIR = process.env.UPLOAD_DIR
    ? path.resolve(process.env.UPLOAD_DIR)
    : path.join(BACKEND_ROOT, 'uploads');

/** Multer will not create its destination, so make sure it exists at boot. */
export const ensureUploadDir = () => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    return UPLOAD_DIR;
};
