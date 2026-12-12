import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __ENABLE_DEBUG_BRIDGE__: true,
    __APP_MODE__: JSON.stringify('test'),
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
