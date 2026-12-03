/**
 * @typedef {'solo'|'local2p'|'online'} Mode
 * @typedef {object} GameContext
 * @property {object} engine
 * @property {object} ui
 * @property {object} sound
 * @property {object} juice
 * @property {Mode} mode
 * @property {HTMLElement} layer 터치 입력 층(조이스틱·버튼을 붙인다). play.js가 만들고 지운다
 * @property {object} [room]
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
    load: () => import('./arena/index.js'),
  },
  {
    id: 'obby',
    title: '점프 챌린지',
    tagline: '발판을 뛰어 골까지!',
    color: '#ffffff',
    modes: ['solo', 'online'],
    load: () => import('./obby/index.js'),
  },
  // new-game: 새 게임은 이 줄 위에 들어간다
];
