import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '')
      },
      // WebSocket (socket.io) : même origine que la page, donc plus de "localhost:3000" en dur
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true
      }
    }
  }
})