// npm run new-game -- <id> <제목> [--template field|platform] [--tagline <문구>]
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, parseArgs } from './new-game-lib.mjs';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');

try {
  const game = generate({ root, ...parseArgs(process.argv.slice(2)) });
  console.log(`새 게임을 만들었어요: ${game.title} (${game.id}, ${game.template} 틀)`);
  for (const file of game.files) console.log(`  ${file}`);
  console.log(`주소: ${game.address}`);
  console.log('다음: npm run dev로 띄워서 확인하세요');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
