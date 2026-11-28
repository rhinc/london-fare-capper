import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:5050',
      '/stations.json': 'http://localhost:5050',
      '/caps.json': 'http://localhost:5050',
    },
  },
});
