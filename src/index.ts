#!/usr/bin/env node

import { Command } from 'commander';
import { run } from './commands/run.js';
import { status } from './commands/status.js';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Get version from package.json
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

const program = new Command();

program
  .name('ralph')
  .description('CLI for running Ralph Wiggum loops with Claude Code')
  .version(pkg.version);

program
  .command('run')
  .description('Run the Ralph loop on a PRD file')
  .argument('<prd>', 'Path to prd.json file')
  .option('-i, --iterations <number>', 'Maximum iterations', '10')
  .option('-c, --context <paths...>', 'Context files or directories to include')
  .option('-p, --prompt <path>', 'Custom prompt template (default: built-in CLAUDE.md)')
  .option('--headed', 'Run Claude Code with visible output (no --print)')
  .option('--dry-run', 'Show what would be executed without running')
  .action(run);

program
  .command('status')
  .description('Show progress status for a PRD')
  .argument('[prd]', 'Path to prd.json file', 'prd.json')
  .action(status);

program.parse();
