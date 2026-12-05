import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'content/build/**',
      'apps/web/public/**',
      'apps/web/dev-dist/**',
      '**/*.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node, ...globals.worker },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    // 画面の文言は apps/web/src/messages/ に置く（CLAUDE.md・P6-21）
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/messages/**', 'apps/web/src/**/*.test.{ts,tsx}', 'apps/web/src/workers/**', 'apps/web/src/db/**', 'apps/web/src/sw.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'JSXText[value=/[ぁ-んァ-ヶ一-龯]/]', message: '画面の文言は src/messages/ に置く' },
        { selector: 'Literal[value=/[ぁ-んァ-ヶ一-龯]/]', message: '画面の文言は src/messages/ に置く' },
        { selector: 'TemplateElement[value.raw=/[ぁ-んァ-ヶ一-龯]/]', message: '画面の文言は src/messages/ に置く' },
      ],
    },
  },
  {
    // 判断型AIは決定的であること（仕様4.3：乱数を使わない）。時刻は Clock で注入する
    files: ['packages/engine/src/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: '判断型AIでは乱数を使わない（仕様4.3）' },
        { object: 'Date', property: 'now', message: '現在時刻は Clock から受け取る' },
      ],
      'no-restricted-globals': ['error', { name: 'fetch', message: 'engine は通信しない' }],
    },
  },
  {
    files: ['tools/**/*.ts', 'scripts/**/*.{js,mjs,ts}'],
    rules: { 'no-console': 'off' },
  },
);
