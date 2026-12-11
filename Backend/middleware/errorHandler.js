import { isProd } from '../config/env.js';
import { removeImage } from '../utils/images.js';

export const notFound = (req, res) => {
    res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
};

/* eslint-disable-next-line no-unused-vars -- Express identifies error middleware by arity */
export const errorHandler = async (error, req, res, next) => {
    /*
     * Any request that reaches here has failed, so a file multer already wrote
     * is an orphan. Doing it in one place covers every failure path -- missing
     * field, bad price, duplicate key, rate limit -- instead of relying on each
     * handler to remember. Awaited so the file is gone before the response, which
     * also makes it observable in tests.
     */
    if (req.file?.filename) {
        await removeImage(req.file.filename);
    }

    const status = error.status ?? (error.name === 'ValidationError' ? 400 : 500);

    // Mongoose duplicate key
    if (error.code === 11000) {
        return res.status(409).json({ success: false, message: 'That value is already taken' });
    }

    if (status >= 500) {
        console.error(error);
    }

    res.status(status).json({
        success: false,
        message: status >= 500 && isProd ? 'Something went wrong' : error.message,
    });
};
