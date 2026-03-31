/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Develop a server agent configuration that will /api Forward the request to the backend service
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    // Enable global testing API(describe, it, expect No need to do it manually import)
    globals: true,
    // use jsdom Simulate browser environment, support Web Audio API mock
    environment: 'jsdom',
    // Test file matching pattern
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // Test coverage configuration
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'src/**/*.tsx'],
    },
  },
})
