import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

// Previews render these components, so they receive their actions and never
// reach the database themselves. tests/unit/preview-isolation.test.ts also
// follows indirect imports.
const presentational = [
  'src/components/{group,checkin,goals,widgets,viz,motion,community,config}/**/*.{ts,tsx}',
  'src/lib/preview/**/*.ts',
]
const writeMessage = 'Previews render this code. Receive actions from context instead.'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: presentational,
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        patterns: [
          { regex: '(^|/)supabase(\\.ts)?$|^@supabase/', message: writeMessage, allowTypeImports: true },
          // Everything in lib/api except the pure type and message modules.
          { regex: '(^|/)api(/(?!(types|errors)(\\.ts)?$)[^/]*)?$', message: writeMessage, allowTypeImports: true },
        ],
      }],
    },
  },
  {
    files: ['tests/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
])
