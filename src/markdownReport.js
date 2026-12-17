/**
 * Builds a markdown report from node:test runner events.
 *
 * Feed every event from `run()` to `collector.add(event)`, then call
 * `collector.render(meta)` to get the markdown string.
 */

const ICONS = { pass: '✅', fail: '❌', skip: '⏭ skipped' };

function reportTarget(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return url.origin + url.pathname;
    }
  } catch {
    // Invalid URLs can also contain credentials.
  }
  return '[invalid target]';
}

function escapeCell(text) {
  return String(text ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function describeFailure(error) {
  if (!error) return '';
  const cause = error.cause ?? error;
  // Assertion messages look like "<message>\n\n<actual> !== <expected>\n"
  let message = String(cause.message ?? error.message ?? 'Failed').split('\n\n')[0].trim();
  // Keep status codes and booleans without copying arbitrary response values.
  const safeValue = value => typeof value === 'number' || typeof value === 'boolean';
  if (cause.code === 'ERR_ASSERTION' && safeValue(cause.actual) && safeValue(cause.expected)) {
    message += ` (expected ${cause.expected}, got ${cause.actual})`;
  }
  // Keep very long messages (e.g. schema validation dumps) readable
  return message.length > 400 ? message.slice(0, 397) + '...' : message;
}

export function createMarkdownCollector() {
  const suites = [];
  let pendingTests = [];

  return {
    add(event) {
      if (!['test:pass', 'test:fail', 'test:skip'].includes(event.type)) return;
      const { name, nesting, details = {}, skip } = event.data;
      const status = event.type === 'test:fail' ? 'fail' : event.type === 'test:skip' || skip ? 'skip' : 'pass';

      if (nesting === 0) {
        // Suite events are emitted after all of their child tests
        suites.push({ name, status, durationMs: details.duration_ms, tests: pendingTests });
        pendingTests = [];
      } else {
        pendingTests.push({
          name,
          status,
          durationMs: details.duration_ms,
          detail: status === 'fail'
            ? describeFailure(details.error)
            : typeof skip === 'string' ? skip : '',
        });
      }
    },

    render({ baseURL, configPath, date = new Date() } = {}) {
      const all = suites.flatMap(s => s.tests);
      const count = status => all.filter(t => t.status === status).length;
      const totalMs = suites.reduce((sum, s) => sum + (s.durationMs || 0), 0);

      const lines = ['# SCIM Verify Results', ''];
      if (baseURL) lines.push(`- **Target:** ${reportTarget(baseURL)}`);
      if (configPath) lines.push(`- **Config:** ${configPath}`);
      lines.push(`- **Run date:** ${date.toISOString()}`);
      lines.push(
        `- **Totals:** ${all.length} tests — ${count('pass')} passed, ${count('fail')} failed, ${count('skip')} skipped (${(totalMs / 1000).toFixed(1)} s)`,
        '',
        '## Summary by suite',
        '',
        '| Suite | Result |',
        '|---|---|',
      );

      for (const suite of suites) {
        const passed = suite.tests.filter(t => t.status === 'pass').length;
        const failed = suite.tests.filter(t => t.status === 'fail').length;
        const skipped = suite.tests.filter(t => t.status === 'skip').length;
        const parts = [`${passed} passed`];
        if (failed) parts.push(`${failed} failed`);
        if (skipped) parts.push(`${skipped} skipped`);
        lines.push(`| ${escapeCell(suite.name)} | ${failed ? '❌' : '✅'} ${parts.join(', ')} |`);
      }

      for (const suite of suites) {
        lines.push('', `## ${suite.name}`, '', '| Test | Result | Detail |', '|---|---|---|');
        for (const t of suite.tests) {
          lines.push(`| ${escapeCell(t.name)} | ${ICONS[t.status]} | ${escapeCell(t.detail)} |`);
        }
      }

      return lines.join('\n') + '\n';
    },

    get failed() {
      return suites.some(s => s.status === 'fail' || s.tests.some(t => t.status === 'fail'));
    },
  };
}
