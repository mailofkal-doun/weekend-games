// npm install 때 package.json의 prepare가 실행한다
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installHooks } from './install-hooks-lib.mjs';

const warning = installHooks(resolve(fileURLToPath(import.meta.url), '..', '..'));
if (warning) console.warn(warning);
