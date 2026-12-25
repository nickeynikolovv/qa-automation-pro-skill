import type { Locator, Page } from '@playwright/test';
import { test, expect } from '@fixtures';
import { blockingViolations, formatViolations, scanAccessibility, toMarkdownReport } from '@utils/a11y';
import { KNOWN_VIOLATIONS } from './known-violations';

type KeyPage = { name: string; path: string; ready: (page: Page) => Locator };

// TODO(adapt): the pages users depend on, and the element that proves each one finished rendering.
const KEY_PAGES: KeyPage[] = [{ name: 'home', path: '/', ready: (page) => page.getByRole('main') }];

test.describe('Accessibility: WCAG 2.1 A/AA', { tag: '@a11y' }, () => {
  for (const keyPage of KEY_PAGES) {
    test(`${keyPage.name} has no serious or critical violations`, async ({ page }, testInfo) => {
      await page.goto(keyPage.path);
      await expect(keyPage.ready(page)).toBeVisible();

      const { violations, incomplete } = await scanAccessibility(page);
      await testInfo.attach(`a11y-${keyPage.name}.md`, {
        body: toMarkdownReport(keyPage.name, violations, incomplete, KNOWN_VIOLATIONS),
        contentType: 'text/markdown',
      });

      const blocking = blockingViolations(violations, KNOWN_VIOLATIONS);
      expect(blocking, formatViolations(blocking)).toEqual([]);
    });
  }
});
