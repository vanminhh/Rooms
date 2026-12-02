import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Applied drafts keep their old copies here; the code they tested is already in src/.
    exclude: [...configDefaults.exclude, 'artifact_BE/approved/**'],
    // Vitest reads the developer's .env; without this a test that builds AppModule would mail through the real provider (Q-14).
    // Same for the Claude key: no test may call the real chat provider (CHAT-02).
    env: { MAIL_PROVIDER: '', ANTHROPIC_API_KEY: '', CHAT_PURGE_ENABLED: 'false' },
  },
});
