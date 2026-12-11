import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Kept off 5173 so the storefront and the admin panel can run together.
    port: 5174,
  },
});
