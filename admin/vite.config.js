import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Kept off 5173 so the storefront and the admin panel can run together.
    port: 5174,
    /*
     * Fail rather than drift to the next free port. The API's CORS allow-list
     * and the Stripe return URL both name these ports, so silently moving
     * breaks checkout and admin requests in ways that are hard to spot.
     */
    strictPort: true,
  },
});
