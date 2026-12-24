import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '')
      }
    }
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      // Production builds strip console.log/debug/info (warn/error stay)
      treeshake: mode === 'production'
        ? { manualPureFunctions: ['console.log', 'console.debug', 'console.info'] }
        : undefined,
      output: {
        // React + router change rarely, so they get their own long-cached chunk
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor'
        },
      },
    },
  },
}))
