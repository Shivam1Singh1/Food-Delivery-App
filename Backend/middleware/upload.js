import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { ApiError } from '../utils/asyncHandler.js';
import { ensureUploadDir } from '../config/paths.js';

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif']);

const storage = multer.diskStorage({
    destination: ensureUploadDir(),
    filename: (req, file, cb) => {
        // Random name: the original filename is attacker-controlled.
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
    },
});

export const uploadImage = multer({
    storage,
    limits: { fileSize: 4 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (!ALLOWED_MIME.has(file.mimetype)) {
            return cb(new ApiError(400, 'Only PNG, JPEG, WebP or AVIF images are allowed'));
        }
        cb(null, true);
    },
}).single('image');
