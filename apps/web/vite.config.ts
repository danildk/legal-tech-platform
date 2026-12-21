import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// Dev-сервер: 5173. Бэкенд ожидается на http://localhost:4000/api
// (переменные можно переопределить в .env.local).
export default defineConfig(({ mode }) => {
  const backend =
    mode === 'development'
      ? process.env.VITE_API_URL ?? 'http://localhost:4000/api'
      : process.env.VITE_API_URL ?? 'http://localhost:4000/api';
  return {
    plugins: [react(), tailwindcss()],
    define: {
      __API_URL__: JSON.stringify(backend),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@legaltech/shared': path.resolve(__dirname, '../../packages/shared/src'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: false,
    },
    preview: {
      host: '0.0.0.0',
      port: 5173,
    },
  };
});
