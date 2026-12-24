import { test, expect } from '@fixtures';

/*
 * Visual regression. Runs only through `npm run test:visual` (inside the pinned Playwright Docker image),
 * so every machine and CI render pixel-identical baselines. Update baselines with `npm run test:visual:update`
 * and review the new images in the PR like code.
 */
test.describe('Visual regression', { tag: '@visual' }, () => {
  // TODO(adapt): the pages and states where a layout break would hurt; mask everything that changes per run.
  test('home page', async ({ homePage, page }) => {
    await homePage.goto();

    await expect(page).toHaveScreenshot('home.png', {
      fullPage: true,
      mask: [page.getByTestId('timestamp')],
    });
  });
});
