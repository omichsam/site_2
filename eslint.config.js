// Lint rules for the website, its scripts and tests, and the portal (crm/). Run with `npm run lint`.
// Only rules that catch mistakes: layout and style are left alone.
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const unused = { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_' }

export default tseslint.config(
  { ignores: ['**/node_modules/', 'dist/', 'dist-server/', 'crm/public/vendor/', 'crm/.wrangler/', '**/.wrangler/', 'holiday-cards/'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': ['error', unused], 'no-empty': ['error', { allowEmptyCatch: true }],
    // Off, because each use is deliberate: control characters are stripped from input, the byte-order
    // mark opens the CSV downloads, and a starting value is set before a try.
    'no-control-regex': 'off', 'no-irregular-whitespace': 'off', 'no-useless-assignment': 'off' } },
  // TypeScript: the website and the portal's Worker. The compiler already checks names and types.
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommended],
    rules: { '@typescript-eslint/no-unused-vars': ['error', unused] },
  },
  // Written against a browser feature TypeScript doesn't describe yet.
  { files: ['src/lib/niceSelect.ts'], rules: { '@typescript-eslint/ban-ts-comment': 'off' } },
  { files: ['src/**/*.{ts,tsx}'], plugins: { 'react-hooks': reactHooks }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' } },
  // The portal's pages: plain browser JavaScript, where a misspelt name would only fail when it runs.
  { files: ['crm/public/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['**/*.mjs', '*.config.{js,ts}'], languageOptions: { globals: globals.node } },
  { files: ['tests/browser.test.mjs'], languageOptions: { globals: globals.browser } },
)
