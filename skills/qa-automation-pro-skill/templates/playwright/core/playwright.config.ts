import { defineConfig, devices, type PlaywrightTestProject, type ReporterDescription } from '@playwright/test';
import { env } from './src/config/env';

/**
 * Everywhere: list output + JUnit and JSON in reports/, read by `npm run triage` and `npm run trace`.
 * Local: plus the HTML report. CI: plus blob reports, merged into one HTML/JUnit/JSON report after sharding.
 */
const reporter: ReporterDescription[] = [
  ['list'],
  ['junit', { outputFile: 'reports/junit.xml' }],
  ['json', { outputFile: 'reports/results.json' }],
  env.CI ? ['blob'] : ['html', { open: 'never' }],
];
// @if allure
reporter.push(['allure-playwright', { resultsDir: 'allure-results' }]);
// @endif
// @if ui

/** Specs that run in every browser project. */
// @if a11y
const BROWSER_TESTS = /[\\/](ui|e2e|a11y)[\\/].*\.spec\.ts$/;
// @else
const BROWSER_TESTS = /[\\/](ui|e2e)[\\/].*\.spec\.ts$/;
// @endif

const browserProject = (name: string, device: PlaywrightTestProject['use']): PlaywrightTestProject => ({
  name,
  testMatch: BROWSER_TESTS,
  use: device,
  // @if auth && !worker
  dependencies: ['setup'],
  // @endif
});
// @endif

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: env.CI,
  retries: env.CI ? 2 : 0,
  workers: env.CI ? '50%' : undefined,
  timeout: 30_000,
  expect: {
    timeout: 5_000,
    // @if visual
    // Small tolerance for anti-aliasing; animations and the caret are frozen for every screenshot.
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
    // @endif
  },
  // @if visual
  // One baseline per test and name, without an OS suffix: baselines are only made in the pinned Docker image.
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  // @endif
  reporter,

  use: {
    // @if ui
    baseURL: env.BASE_URL,
    testIdAttribute: env.TEST_ID_ATTRIBUTE,
    // @endif
    // @if auth
    // Off in CI: a trace records request bodies and cookies, so uploaded reports would contain the login.
    // Use 'on-first-retry' only when nobody outside the team can open the CI reports.
    trace: env.CI ? 'off' : 'retain-on-failure',
    // @else
    trace: env.CI ? 'on-first-retry' : 'retain-on-failure',
    // @endif
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },

  projects: [
    // @if ui && auth && !worker
    { name: 'setup', testMatch: /[\\/]setup[\\/].*\.setup\.ts$/ },
    // @endif
    // @if mfa
    { name: 'unit', testMatch: /[\\/]unit[\\/].*\.spec\.ts$/ },
    // @endif
    // @if api
    { name: 'api', testMatch: /[\\/]api[\\/].*\.spec\.ts$/ },
    // @endif
    // @if ui
    browserProject('chromium', devices['Desktop Chrome']),
    // @if cross
    browserProject('firefox', devices['Desktop Firefox']),
    browserProject('webkit', devices['Desktop Safari']),
    browserProject('mobile-chrome', devices['Pixel 7']),
    browserProject('mobile-safari', devices['iPhone 14']),
    // @else
    // More browsers when the risk justifies the run time (or scaffold with --browsers cross):
    // browserProject('firefox', devices['Desktop Firefox']),
    // browserProject('mobile-chrome', devices['Pixel 7']),
    // @endif
    // @if visual
    // Visual regression: one browser, fixed viewport, only inside Docker (npm run test:visual).
    ...(env.VISUAL
      ? [
          {
            ...browserProject('visual', { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }),
            testMatch: /[\\/]visual[\\/].*\.spec\.ts$/,
          },
        ]
      : []),
    // @endif
    // @endif
  ],

  // Start the app under test before the run when it is local:
  // webServer: { command: 'npm run start', url: 'http://localhost:3000', reuseExistingServer: !env.CI },
});
