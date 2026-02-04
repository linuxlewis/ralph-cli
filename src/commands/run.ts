import { spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync, statSync, readdirSync } from 'fs';
import { resolve, dirname, basename, join } from 'path';
import chalk from 'chalk';
import ora from 'ora';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface RunOptions {
  iterations: string;
  context?: string[];
  prompt?: string;
  headed?: boolean;
  dryRun?: boolean;
}

interface PRD {
  project?: string;
  branchName?: string;
  description?: string;
  userStories: {
    id: string;
    title: string;
    passes: boolean;
    priority?: number;
  }[];
}

function getBuiltInPrompt(): string {
  const promptPath = join(__dirname, '..', 'prompts', 'CLAUDE.md');
  return readFileSync(promptPath, 'utf-8');
}

function loadContextFiles(paths: string[]): string {
  const contents: string[] = [];
  
  for (const p of paths) {
    const resolved = resolve(p);
    
    if (!existsSync(resolved)) {
      console.warn(chalk.yellow(`Warning: Context path not found: ${p}`));
      continue;
    }
    
    const stat = statSync(resolved);
    
    if (stat.isDirectory()) {
      // Load all .md files from directory
      const files = readdirSync(resolved).filter(f => f.endsWith('.md'));
      for (const file of files) {
        const filePath = join(resolved, file);
        contents.push(`\n## Context: ${file}\n\n${readFileSync(filePath, 'utf-8')}`);
      }
    } else {
      contents.push(`\n## Context: ${basename(resolved)}\n\n${readFileSync(resolved, 'utf-8')}`);
    }
  }
  
  return contents.join('\n');
}

function buildPrompt(prdPath: string, options: RunOptions): string {
  // Load base prompt
  let prompt: string;
  if (options.prompt) {
    if (!existsSync(options.prompt)) {
      throw new Error(`Custom prompt not found: ${options.prompt}`);
    }
    prompt = readFileSync(options.prompt, 'utf-8');
  } else {
    prompt = getBuiltInPrompt();
  }
  
  // Add PRD path reference
  const prdDir = dirname(resolve(prdPath));
  prompt = prompt.replace(
    'Read the PRD at `prd.json` (in the same directory as this file)',
    `Read the PRD at \`${resolve(prdPath)}\``
  );
  prompt = prompt.replace(
    'Read the progress log at `progress.txt`',
    `Read the progress log at \`${join(prdDir, 'progress.txt')}\``
  );
  
  // Add context if provided
  if (options.context && options.context.length > 0) {
    const contextContent = loadContextFiles(options.context);
    if (contextContent) {
      prompt += `\n\n# Additional Context\n${contextContent}`;
    }
  }
  
  return prompt;
}

function initProgressFile(prdPath: string): void {
  const prdDir = dirname(resolve(prdPath));
  const progressPath = join(prdDir, 'progress.txt');
  
  if (!existsSync(progressPath)) {
    const content = `# Ralph Progress Log
Started: ${new Date().toISOString()}
---
`;
    writeFileSync(progressPath, content);
    console.log(chalk.dim(`Created ${progressPath}`));
  }
}

async function runIteration(prompt: string, headed: boolean): Promise<{ output: string; complete: boolean }> {
  return new Promise((resolve, reject) => {
    const args = ['--dangerously-skip-permissions'];
    if (!headed) {
      args.push('--print');
    }
    
    const claude = spawn('claude', args, {
      stdio: headed ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    });
    
    let output = '';
    
    if (!headed && claude.stdin) {
      // Write prompt to stdin and properly wait for it to flush
      claude.stdin.write(prompt, 'utf8', (err) => {
        if (err) {
          console.error('Error writing to stdin:', err);
        }
        claude.stdin?.end();
      });
      
      claude.stdout?.on('data', (data) => {
        const text = data.toString();
        output += text;
        process.stdout.write(text);
      });
      
      claude.stderr?.on('data', (data) => {
        process.stderr.write(data);
      });
    }
    
    claude.on('close', (code) => {
      const complete = output.includes('<promise>COMPLETE</promise>');
      resolve({ output, complete });
    });
    
    claude.on('error', (err) => {
      reject(err);
    });
  });
}

function showProgress(prd: PRD): void {
  const total = prd.userStories.length;
  const done = prd.userStories.filter(s => s.passes).length;
  const percent = Math.round((done / total) * 100);
  
  console.log('');
  console.log(chalk.bold('Progress:'), `${done}/${total} stories (${percent}%)`);
  
  const barWidth = 30;
  const filled = Math.round((done / total) * barWidth);
  const bar = chalk.green('█'.repeat(filled)) + chalk.dim('░'.repeat(barWidth - filled));
  console.log(`[${bar}]`);
  console.log('');
}

export async function run(prdPath: string, options: RunOptions): Promise<void> {
  const resolvedPath = resolve(prdPath);
  
  // Validate PRD exists
  if (!existsSync(resolvedPath)) {
    console.error(chalk.red(`Error: PRD file not found: ${prdPath}`));
    process.exit(1);
  }
  
  // Load and validate PRD
  let prd: PRD;
  try {
    prd = JSON.parse(readFileSync(resolvedPath, 'utf-8'));
  } catch (e) {
    console.error(chalk.red(`Error: Invalid JSON in ${prdPath}`));
    process.exit(1);
  }
  
  if (!prd.userStories || !Array.isArray(prd.userStories)) {
    console.error(chalk.red('Error: PRD must contain userStories array'));
    process.exit(1);
  }
  
  const maxIterations = parseInt(options.iterations, 10);
  
  console.log('');
  console.log(chalk.bold.blue('🔄 Ralph CLI'));
  console.log(chalk.dim('─'.repeat(50)));
  console.log(chalk.bold('PRD:'), prd.description || prdPath);
  console.log(chalk.bold('Branch:'), prd.branchName || 'not specified');
  console.log(chalk.bold('Max iterations:'), maxIterations);
  if (options.context) {
    console.log(chalk.bold('Context:'), options.context.join(', '));
  }
  console.log(chalk.dim('─'.repeat(50)));
  
  showProgress(prd);
  
  // Build the prompt
  const prompt = buildPrompt(prdPath, options);
  
  if (options.dryRun) {
    console.log(chalk.yellow('Dry run - prompt that would be sent:'));
    console.log(chalk.dim('─'.repeat(50)));
    console.log(prompt);
    return;
  }
  
  // Initialize progress file
  initProgressFile(prdPath);
  
  // Run the loop
  for (let i = 1; i <= maxIterations; i++) {
    console.log('');
    console.log(chalk.bold.cyan(`═══════════════════════════════════════════════════`));
    console.log(chalk.bold.cyan(`  Ralph Iteration ${i} of ${maxIterations}`));
    console.log(chalk.bold.cyan(`═══════════════════════════════════════════════════`));
    console.log('');
    
    const spinner = ora('Running Claude Code...').start();
    
    try {
      spinner.stop();
      const { output, complete } = await runIteration(prompt, options.headed || false);
      
      if (complete) {
        console.log('');
        console.log(chalk.bold.green('✅ Ralph completed all tasks!'));
        console.log(chalk.dim(`Finished at iteration ${i} of ${maxIterations}`));
        return;
      }
      
      // Reload PRD to show updated progress
      prd = JSON.parse(readFileSync(resolvedPath, 'utf-8'));
      showProgress(prd);
      
      console.log(chalk.dim('Continuing to next iteration in 2s...'));
      await new Promise(r => setTimeout(r, 2000));
      
    } catch (err) {
      spinner.fail('Iteration failed');
      console.error(chalk.red(err));
      process.exit(1);
    }
  }
  
  console.log('');
  console.log(chalk.yellow(`⚠️  Ralph reached max iterations (${maxIterations}) without completing all tasks.`));
  console.log(chalk.dim('Check progress.txt for status, or increase --iterations.'));
  process.exit(1);
}
