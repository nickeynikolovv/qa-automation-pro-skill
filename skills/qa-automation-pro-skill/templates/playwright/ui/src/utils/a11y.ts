import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

type AxeResults = Awaited<ReturnType<AxeBuilder['analyze']>>;
export type AxeViolation = AxeResults['violations'][number];

/**
 * Runs axe against WCAG 2.1 A/AA rules. Pass selectors to exclude known third-party widgets.
 * `incomplete` holds the checks axe could not decide: a person has to look at them.
 */
export async function scanAccessibility(
  page: Page,
  exclude: string[] = [],
): Promise<Pick<AxeResults, 'violations' | 'incomplete'>> {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  for (const selector of exclude) {
    builder = builder.exclude(selector);
  }
  const { violations, incomplete } = await builder.analyze();
  return { violations, incomplete };
}

/** One readable line per violation, used as the assertion message. */
export function formatViolations(violations: AxeViolation[]): string {
  return violations
    .map((v) => `[${v.impact ?? 'unknown'}] ${v.id}: ${v.help} (${v.nodes.length} element(s)) ${v.helpUrl}`)
    .join('\n');
}
// @if a11y

const BLOCKING_IMPACTS = new Set(['serious', 'critical']);

/** Serious and critical violations that are not on the accepted list. */
export function blockingViolations(violations: AxeViolation[], known: Record<string, string>): AxeViolation[] {
  return violations.filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? '') && !(violation.id in known));
}

/** Full report for one page, attached to the test: every violation with its status, then the undecided checks. */
export function toMarkdownReport(
  pageName: string,
  violations: AxeViolation[],
  incomplete: AxeViolation[],
  known: Record<string, string>,
): string {
  const rows = violations.map((violation) => {
    const status = violation.id in known ? `accepted: ${known[violation.id]}` : 'open';
    const targets = violation.nodes
      .slice(0, 3)
      .map((node) => `\`${node.target.join(' ')}\``)
      .join(', ');
    return `| ${violation.impact ?? 'unknown'} | ${violation.id} | ${violation.help} | ${violation.nodes.length} (${targets}) | ${status} |`;
  });
  const undecided = incomplete.map((check) => `- ${check.id}: ${check.help} (${check.nodes.length} element(s))`);
  return [
    `# Accessibility: ${pageName}`,
    '',
    violations.length === 0 ? 'No WCAG 2.1 A/AA violations found.' : '| Impact | Rule | Problem | Elements | Status |',
    violations.length === 0 ? '' : '|---|---|---|---|---|',
    ...rows,
    ...(undecided.length === 0 ? [] : ['', '## Needs a manual look (axe could not decide)', '', ...undecided]),
  ].join('\n');
}
// @endif
