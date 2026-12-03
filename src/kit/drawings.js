import { assetUrl, loadTexture } from './assets.js';
import drawingList from '../data/drawings.json';

const USES = ['flag', 'sticker', 'skin'];
const FILE_RE = /^[a-z0-9-]{1,30}\.png$/;

/** 목록에서 용도(use)가 같은 항목 중 index번째. 없거나 항목이 이상하면 null */
export function pickDrawing(list, use, index = 0) {
  if (!Array.isArray(list) || !USES.includes(use)) return null;
  const same = list.filter((d) => d && d.use === use && typeof d.file === 'string' && FILE_RE.test(d.file));
  return same[index] ?? null;
}

/**
 * 아이 그림 텍스처. 그림이 없거나 받기에 실패하면 null이라, 게임은 늘 기본 모습으로 돈다.
 * 같은 파일은 loadTexture가 한 번만 받는다. 공유 텍스처이니 dispose하지 않는다.
 */
export async function drawingFor(use, index = 0, list = drawingList) {
  const entry = pickDrawing(list, use, index);
  if (!entry) return null;
  try {
    return await loadTexture(assetUrl(`drawings/${entry.file}`));
  } catch {
    return null;
  }
}
