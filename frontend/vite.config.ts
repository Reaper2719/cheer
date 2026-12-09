import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'PEDANA_');
  const django = {
    target: env.PEDANA_API_TARGET || 'http://127.0.0.1:8010',
    changeOrigin: false,
  };
  return {
    plugins: [react(), tailwind()],
    server: {
      allowedHosts: env.PEDANA_PREVIEW_HOST ? [env.PEDANA_PREVIEW_HOST] : [],
      proxy: {
        '/api': django,
        '/admin': django,
        '/static/admin': django,
      },
    },
  };
});
