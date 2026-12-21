import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['ujian/**/*.test.ts'],
    // Ujian berkongsi satu pangkalan MySQL sebenar.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
})
