import type { Locator } from '@playwright/test';

/**
 * Base for reusable parts of a page (header, modal, table, form section).
 * Every locator is scoped to `root`, so the same component can appear several times on a page.
 */
export abstract class BaseComponent {
  constructor(readonly root: Locator) {}
}
