import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The API key lives only in the Node server; the browser just calls /api/*.
    proxy: { '/api': 'http://localhost:8787' },
  },
});
