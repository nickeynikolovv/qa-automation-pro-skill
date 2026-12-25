import { test, expect } from '@fixtures';
// @if !a11y
import { formatViolations, scanAccessibility } from '@utils/a11y';
// @endif

test.describe('Home page', () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
  });

  test('shows the main heading and navigation', { tag: '@smoke' }, async ({ homePage }) => {
    await expect(homePage.mainHeading).toBeVisible();
    await expect(homePage.header.navigation).toBeVisible();
  });
  // @if !a11y

  test('has no WCAG A/AA accessibility violations', { tag: '@a11y' }, async ({ page }) => {
    const { violations } = await scanAccessibility(page);

    expect(violations, formatViolations(violations)).toEqual([]);
  });
  // @endif
});
