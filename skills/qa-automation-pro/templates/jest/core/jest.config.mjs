/** @type {import('jest').Config} */
const config = {
  // @if allure
  testEnvironment: 'allure-jest/node',
  testEnvironmentOptions: { resultsDir: 'allure-results' },
  // @else
  testEnvironment: 'node',
  // @endif
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  // SWC strips types (fast). Type errors are caught separately by `npm run typecheck`.
  // It also converts ESM-only packages (e.g. @faker-js/faker) to CommonJS for Jest.
  transform: {
    '^.+\\.(ts|m?js)$': [
      '@swc/jest',
      { jsc: { parser: { syntax: 'typescript' }, target: 'es2022' }, module: { type: 'commonjs' } },
    ],
  },
  // node_modules is not transformed by default; let ESM-only packages through. Add others here if needed.
  transformIgnorePatterns: ['/node_modules/(?!(@faker-js/faker)/)'],
  moduleNameMapper: {
    '^@config/(.*)$': '<rootDir>/src/config/$1',
    '^@clients/(.*)$': '<rootDir>/src/clients/$1',
    '^@services/(.*)$': '<rootDir>/src/services/$1',
    '^@schemas/(.*)$': '<rootDir>/src/schemas/$1',
    '^@data/(.*)$': '<rootDir>/src/data/$1',
    '^@db/(.*)$': '<rootDir>/src/db/$1',
    '^@utils/(.*)$': '<rootDir>/src/utils/$1',
    '^@support/(.*)$': '<rootDir>/tests/support/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/tests/support/jest.setup.ts'],
  testTimeout: 30_000,
  maxWorkers: process.env.CI ? 2 : '50%',
  reporters: [
    'default',
    ['jest-junit', { outputDirectory: 'reports', outputName: 'junit.xml', addFileAttribute: 'true' }],
    [
      'jest-html-reporters',
      { publicPath: 'reports/html', filename: 'index.html', pageTitle: '{{PROJECT_NAME}} API tests', expand: true },
    ],
  ],
};

export default config;
