// ESLint flat config (ESLint 9+); same rules as the old .eslintrc.js.
// caughtErrors: 'none' keeps ESLint 8's default (9 started flagging unused `catch (e)`).
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: {
                ...globals.browser,
                ...globals.es2021,
                ...globals.jest,
                PullToRefresh: 'readonly'
            }
        },
        rules: {
            'no-unused-vars': ['error', { 'argsIgnorePattern': '^_', 'caughtErrors': 'none' }],
            'no-console': ['error', { allow: ['error', 'warn'] }],
            'prefer-const': 'error',
            'no-var': 'error',
            'eqeqeq': 'error',
            'curly': 'error',
            'semi': ['error', 'always'],
            'quotes': ['error', 'single', { 'avoidEscape': true }]
        }
    }
];
