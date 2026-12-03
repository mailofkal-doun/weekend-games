import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(fileURLToPath(import.meta.url), '..', '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

// 남색 바탕에 노란 게임 패드 모양. maskable은 가장자리 20%가 잘려도 되도록 그림을 작게 둔다
function svg(scale) {
  const s = 512 * scale;
  const o = (512 - s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#1b2340"/>
  <g transform="translate(${o} ${o}) scale(${scale})">
    <rect x="76" y="156" width="360" height="200" rx="100" fill="#ffd23f"/>
    <rect x="132" y="236" width="76" height="22" rx="6" fill="#1b2340"/>
    <rect x="159" y="209" width="22" height="76" rx="6" fill="#1b2340"/>
    <circle cx="332" cy="226" r="19" fill="#1b2340"/>
    <circle cx="380" cy="276" r="19" fill="#1b2340"/>
  </g>
</svg>`;
}

const jobs = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-512-maskable.png', 512, 0.7],
];
for (const [name, size, scale] of jobs) {
  await sharp(Buffer.from(svg(scale))).resize(size, size).png().toFile(resolve(out, name));
  console.log(name);
}
