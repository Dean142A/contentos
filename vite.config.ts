import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { rolldownOptions: { input: { app: 'index.html', render: 'render.html' } } },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
});
