import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', 'storage/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
