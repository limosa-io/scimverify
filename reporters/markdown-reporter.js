import { createMarkdownCollector } from '../src/markdownReport.js';

/**
 * Markdown reporter for the Node.js test runner.
 *
 * Usage:
 *   node --test-reporter ./reporters/markdown-reporter.js \
 *        --test-reporter-destination report.md scim.test.js
 *
 * Optional environment variables: SCIM_REPORT_TARGET (shown in the report)
 * and SCIM_REPORT_CONFIG (config path shown in the report).
 */
export default async function* markdownReporter(source) {
  const collector = createMarkdownCollector();
  for await (const event of source) {
    collector.add(event);
  }
  yield collector.render({
    baseURL: process.env.SCIM_REPORT_TARGET,
    configPath: process.env.SCIM_REPORT_CONFIG,
  });
}
