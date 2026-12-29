import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* Base relativa: la build funciona servida por el backend, alojada como PWA
   o abierta desde el ZIP descargable. Ninguna clave se inyecta al cliente:
   las claves viven solo en variables de entorno del servidor (server.ts). */
export default defineConfig({
  base: './',
  server: { port: 3000, host: '0.0.0.0' },
  plugins: [react()],
  build: { assetsInlineLimit: 100000000, chunkSizeWarningLimit: 4096 },
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
});
