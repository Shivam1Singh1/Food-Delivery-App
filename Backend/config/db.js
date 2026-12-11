import mongoose from 'mongoose';
import { config } from './env.js';

export const connectDB = async () => {
    mongoose.connection.on('connected', () => console.log('DB Connected'));
    mongoose.connection.on('error', (error) => console.error('DB error:', error.message));

    await mongoose.connect(config.mongoUri, {
        serverSelectionTimeoutMS: 10000,
    });
};
