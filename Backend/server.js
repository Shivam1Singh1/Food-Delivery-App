import { createApp } from './app.js';
import { config } from './config/env.js';
import { connectDB } from './config/db.js';

const app = createApp();

const server = app.listen(config.port, () => {
    console.log(`Server started on http://localhost:${config.port}`);
});

/**
 * The database is connected after the port opens so a slow or briefly
 * unreachable cluster does not stop the process from booting. Requests that
 * need the database will fail until it connects; /api/health will not.
 */
try {
    await connectDB();
} catch (error) {
    console.error('Could not connect to MongoDB:', error.message);
    console.error('Check MONGODB_URI in your .env file. The API is up but database routes will fail.');
}

const shutdown = (signal) => () => {
    console.log(`\n${signal} received, shutting down.`);
    server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown('SIGINT'));
process.on('SIGTERM', shutdown('SIGTERM'));
