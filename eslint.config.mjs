import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const javascript = ['app/**/*.{js,mjs,cjs}', 'android/**/*.{js,mjs,cjs}', 'servidor/**/*.{js,mjs,cjs}', 'site/**/*.{js,mjs,cjs}']
const typescript = ['app/**/*.{ts,tsx}', 'android/**/*.{ts,tsx}', 'servidor/**/*.{ts,tsx}']
const fontes = ['app/src/**/*.{ts,tsx}', 'android/src/**/*.{ts,tsx}', 'servidor/supabase/functions/**/*.ts']

export default [
  {
    ignores: ['**/node_modules/**', '**/out/**', '**/dist/**', '**/saida/**', '.git/**']
  },
  {
    files: javascript,
    rules: { 'no-return-assign': 'error' }
  },
  {
    files: typescript,
    languageOptions: { parser: tseslint.parser },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'react-hooks': reactHooks
    },
    rules: {
      'no-return-assign': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/rules-of-hooks': 'error'
    }
  },
  {
    files: fontes,
    ignores: ['servidor/supabase/functions/kymera/index.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }
    },
    rules: { '@typescript-eslint/no-floating-promises': 'error' }
  }
]
