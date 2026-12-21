import { defineConfig } from 'vitest/config'

export default defineConfig({ test: { include: ['ujian/**/*.test.ts'], environment: 'node' } })
