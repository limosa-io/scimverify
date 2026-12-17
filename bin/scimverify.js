#!/usr/bin/env node

import { runAllTests } from '../index.js';
import { parse } from 'yaml';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { spawnSync } from 'child_process';
import { writeHarFile, clearHarEntries } from '../src/helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Parse command line arguments
const args = process.argv.slice(2);
let configPath = null;
let baseUrl = null;
let authHeader = null;
let harFileName = null;
let skipTlsVerification = false;
let markdownPath = null;

// Simple argument parser
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--config' || arg === '-c') {
    configPath = args[++i];
  } else if (arg === '--base-url' || arg === '-b') {
    baseUrl = args[++i];
  } else if (arg === '--auth-header' || arg === '-a') {
    authHeader = args[++i];
  } else if (arg === '--har-file' || arg === '-o') {
    harFileName = args[++i];
  } else if (arg === '--markdown' || arg === '-md') {
    // Optional value: use the next argument only if it isn't another flag
    markdownPath = args[i + 1] && !args[i + 1].startsWith('-') ? args[++i] : 'scim-results.md';
  } else if (arg === '--skip-tls-check') {
    skipTlsVerification = true;
  } else if (arg === '--help' || arg === '-h') {
    printHelp();
    process.exit(0);
  }
}

function printHelp() {
  console.log(`
SCIM Verify - A tool to verify SCIM server implementations

Usage: npx scimverify [options]

Options:
  -c, --config <path>       Path to YAML configuration file
  -b, --base-url <url>      Base URL of the SCIM server
  -a, --auth-header <auth>  Authorization header (e.g. "Bearer token")
  -o, --har-file <path>     Path to write HAR file output
  -md, --markdown [path]    Write a markdown report (default: scim-results.md)
  --skip-tls-check          Use when running a server with self-signed certificates
  -h, --help                Show this help message

Example:
  npx scimverify --base-url https://api.scim.dev/scim/v2 --auth-header "Bearer token123" --config ./config.yaml

Documentation: https://verify.scim.dev
  `);
}

// Main function
async function main() {
  if (markdownPath && !process.env.SCIM_MARKDOWN_CHILD) {
    // Validate required params in the parent too, then delegate to the child
    if (baseUrl && authHeader) return runWithMarkdown();
  }

  // Check for required parameters
  if (!baseUrl) {
    console.error('Error: Base URL is required. Use --base-url or -b option.');
    printHelp();
    process.exit(1);
  }

  if (!authHeader) {
    console.error('Error: Authorization header is required. Use --auth-header or -a option.');
    printHelp();
    process.exit(1);
  }

  // Load config from file if provided
  let config = {};
  if (configPath) {
    try {
      const configFile = await fs.readFile(path.resolve(process.cwd(), configPath), 'utf8');
      config = parse(configFile);
    } catch (error) {
      console.error(`Error loading config file: ${error.message}`);
      process.exit(1);
    }
  }

  // Run tests
  try {
    const options = {
      baseURL: baseUrl,
      authHeader: authHeader,
      skipTlsVerification,
      ...config,
    };
    if (process.env.SCIM_MARKDOWN_CHILD) {
      process.env.SCIM_REPORT_TARGET = options.baseURL || '';
    }
    const result = await runAllTests(options);

    if (!result.success) {
      console.error('Tests failed!');
      process.exit(1);
    } else {
      console.log('All tests passed successfully!');
    }
  } catch (error) {
    console.error('Error running tests:', error);
    process.exit(1);
  } finally {
    if (harFileName) {
      // Make sure the HAR file has the correct extension
      if (!harFileName.toLowerCase().endsWith('.har')) {
        harFileName += '.har';
      }

      console.log('Writing HAR file:', harFileName);
      writeHarFile(harFileName);
    }
    clearHarEntries();
  }
}

// Re-runs this CLI in a child process with the markdown reporter attached, so the
// normal console output (spec reporter) and the markdown file are both produced.
async function runWithMarkdown() {
  const outPath = path.resolve(process.cwd(), markdownPath);
  // Only publish output from this invocation, even if an old report exists.
  const tempDir = await fs.mkdtemp(path.join(path.dirname(outPath), '.scimverify-'));
  const tempPath = path.join(tempDir, 'report.md');
  const childArgs = [
    '--test-reporter=spec', '--test-reporter-destination=stdout',
    `--test-reporter=${pathToFileURL(path.resolve(__dirname, '../reporters/markdown-reporter.js')).href}`,
    `--test-reporter-destination=${tempPath}`,
    fileURLToPath(import.meta.url),
    ...stripMarkdownArgs(args),
  ];
  try {
    const result = spawnSync(process.execPath, childArgs, {
      stdio: 'inherit',
      env: { ...process.env, SCIM_REPORT_CONFIG: configPath || '', SCIM_MARKDOWN_CHILD: '1' },
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    // A failing SCIM test still produces a valid report.
    if (result.signal || !(await fs.stat(tempPath)).size) {
      throw new Error('The test runner did not produce a report');
    }
    await fs.rename(tempPath, outPath);
    console.log(`\nMarkdown report written to ${outPath}`);
  } catch (error) {
    console.error(`Could not write Markdown report to ${outPath}:`, error.message);
    process.exitCode = 1;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

// Remove the -md flag (and its optional path) so the child runs the normal flow
function stripMarkdownArgs(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '--markdown' || list[i] === '-md') {
      if (list[i + 1] && !list[i + 1].startsWith('-')) i++;
      continue;
    }
    out.push(list[i]);
  }
  return out;
}

main().catch(error => {
  console.error('Unexpected error:', error);
  process.exit(1);
});