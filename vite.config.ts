import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  const enableDebugBridge = mode === 'development' || mode === 'test';

  return {
    define: {
      __ENABLE_DEBUG_BRIDGE__: JSON.stringify(enableDebugBridge),
      __APP_MODE__: JSON.stringify(mode),
    },
    worker: {
      format: 'es',
    },
    build: {
      target: 'es2022',
      sourcemap: mode !== 'production',
    },
  };
});
