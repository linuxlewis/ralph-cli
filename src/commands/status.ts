import { existsSync, readFileSync } from 'fs';
import { resolve, dirname, join } from 'path';
import chalk from 'chalk';

interface UserStory {
  id: string;
  title: string;
  description?: string;
  passes: boolean;
  priority?: number;
  notes?: string;
}

interface PRD {
  project?: string;
  branchName?: string;
  description?: string;
  userStories: UserStory[];
}

export async function status(prdPath: string): Promise<void> {
  const resolvedPath = resolve(prdPath);
  
  if (!existsSync(resolvedPath)) {
    console.error(chalk.red(`Error: PRD file not found: ${prdPath}`));
    process.exit(1);
  }
  
  let prd: PRD;
  try {
    prd = JSON.parse(readFileSync(resolvedPath, 'utf-8'));
  } catch (e) {
    console.error(chalk.red(`Error: Invalid JSON in ${prdPath}`));
    process.exit(1);
  }
  
  const total = prd.userStories.length;
  const done = prd.userStories.filter(s => s.passes).length;
  const pending = total - done;
  const percent = Math.round((done / total) * 100);
  
  console.log('');
  console.log(chalk.bold.blue('📋 Ralph Status'));
  console.log(chalk.dim('─'.repeat(50)));
  
  if (prd.project) {
    console.log(chalk.bold('Project:'), prd.project);
  }
  if (prd.description) {
    console.log(chalk.bold('Description:'), prd.description);
  }
  if (prd.branchName) {
    console.log(chalk.bold('Branch:'), prd.branchName);
  }
  
  console.log('');
  console.log(chalk.bold('Progress:'), `${done}/${total} stories complete (${percent}%)`);
  
  const barWidth = 40;
  const filled = Math.round((done / total) * barWidth);
  const bar = chalk.green('█'.repeat(filled)) + chalk.dim('░'.repeat(barWidth - filled));
  console.log(`[${bar}]`);
  
  console.log('');
  console.log(chalk.bold('User Stories:'));
  console.log(chalk.dim('─'.repeat(50)));
  
  // Sort by priority
  const sorted = [...prd.userStories].sort((a, b) => (a.priority || 999) - (b.priority || 999));
  
  for (const story of sorted) {
    const icon = story.passes ? chalk.green('✓') : chalk.red('○');
    const status = story.passes ? chalk.dim('done') : chalk.yellow('pending');
    const priority = story.priority ? chalk.dim(`[P${story.priority}]`) : '';
    
    console.log(`  ${icon} ${chalk.bold(story.id)} ${story.title} ${priority} ${status}`);
    
    if (story.notes) {
      console.log(chalk.dim(`      Note: ${story.notes}`));
    }
  }
  
  console.log('');
  
  // Check for progress file
  const prdDir = dirname(resolvedPath);
  const progressPath = join(prdDir, 'progress.txt');
  
  if (existsSync(progressPath)) {
    const progressContent = readFileSync(progressPath, 'utf-8');
    const lines = progressContent.split('\n').length;
    console.log(chalk.dim(`Progress log: ${progressPath} (${lines} lines)`));
  }
  
  if (pending > 0) {
    console.log('');
    console.log(chalk.cyan(`Run: ralph run ${prdPath}`));
  } else {
    console.log(chalk.green('All stories complete! 🎉'));
  }
}
