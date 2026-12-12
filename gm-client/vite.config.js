import { defineConfig } from 'vite';

// Use 127.0.0.1 (not localhost) to avoid Windows IPv6 (::1) mismatch with Node
const BACKEND = 'http://127.0.0.1:3000';

export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? '/gm/' : '/',
  server: {
    port: 5173,
    proxy: {
      '/auth': {
        target: BACKEND,
        changeOrigin: true
      },
      '/api': {
        target: BACKEND,
        changeOrigin: true
      },
      // HTTP long-polling only — do NOT enable ws here.
      // Vite's WebSocket proxy causes ECONNRESET storms with Socket.io on Windows.
      '/socket.io': {
        target: BACKEND,
        changeOrigin: true,
        ws: false
      }
    }
  }
}));
