import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // O portal importa os tipos e enums de ../functions/src (contrato das callables).
    fs: { allow: ['..'] },
  },
});
