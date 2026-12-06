/**
 * @typedef {'solo'|'local2p'|'online'|'cup'} Mode
 * cup: 토너먼트 대진표(체스). 선수는 이 폰의 별명 2~8명. 경기는 이 폰에서 바로 두거나, 다른 폰에서 둔 뒤 이긴 쪽만 누른다
 * @typedef {object} GameContext
 * @property {object} engine
 * @property {object} ui
 * @property {object} sound
 * @property {object} juice
 * @property {Mode} mode
 * @property {HTMLElement} layer 터치 입력 층(조이스틱·버튼을 붙인다). play.js가 만들고 지운다
 * @property {object} [room]
 * @property {object|null} stats 랭킹 기록(kit/records.js createStats). 승패형은 stats.match(이긴 자리 0|1|null), 기록형은 stats.best()·saveBest(초). 토너먼트는 null
 * @property {() => void} onExit
 * (engine/ui/sound/juice는 작업 4~6에서 정의한다)
 *
 * @typedef {object} GameInstance
 * @property {(dt: number) => void} update
 * @property {() => void} dispose
 *
 * 모델을 받는 동안 기다릴 수 있게 Promise를 돌려줘도 된다(그동안 "불러오는 중…")
 * @typedef {(ctx: GameContext) => GameInstance | Promise<GameInstance>} GameFactory
 *
 * @typedef {object} GameEntry
 * @property {string} id
 * @property {string} title
 * @property {string} tagline
 * @property {string} color
 * @property {Mode[]} modes
 * @property {'match'|'time'} [rank] 랭킹 종류: 승패(match) 또는 기록(time, 낮을수록 좋음). 없으면 랭킹에 안 나온다
 * @property {[string, string]} [sides] 둘이 한 폰에서 누가 하는지 고를 때 두 자리 이름
 * @property {() => Promise<{default: GameFactory}>} load
 */

/** @type {GameEntry[]} */
export const GAMES = [
  {
    id: 'arena',
    title: '블래스터 아레나',
    tagline: '장난감 총으로 1대1 대결!',
    color: '#ffd23f',
    modes: ['solo', 'local2p'],
    rank: 'match',
    sides: ['1P 주황', '2P 보라'],
    load: () => import('./arena/index.js'),
  },
  {
    id: 'obby',
    title: '점프 챌린지',
    tagline: '발판을 뛰어 골까지!',
    color: '#ffffff',
    modes: ['solo', 'online'],
    rank: 'time',
    load: () => import('./obby/index.js'),
  },
  {
    id: 'chess',
    title: '체스 대작전',
    tagline: '컴퓨터·친구와 체스 한 판!',
    color: '#ffd23f',
    modes: ['solo', 'local2p', 'online', 'cup'],
    rank: 'match',
    sides: ['흰색', '검은색'],
    load: () => import('./chess/index.js'),
  },
  // new-game: 새 게임은 이 줄 위에 들어간다
];
