import './pick-ui.css';

/**
 * 둘이 한 폰을 시작하기 전에 두 자리에 누가 앉는지 고른다. 고른 결과는 랭킹 기록에 쓴다.
 * 기본값: 첫 자리는 지금 하는 사람, 둘째 자리는 손님(기록 안 남김). 잘못 고른 기록이 남는 것보다 안 남는 쪽이 낫다.
 */

/** sel: [id|null, id|null]. 같은 사람을 두 자리에 둘 수 없어서, 다른 자리에 있던 사람은 손님으로 바꾼다 */
export function pickToggle(sel, side, id) {
  const next = sel.slice();
  next[side] = id;
  if (id !== null && next[1 - side] === id) next[1 - side] = null;
  return next;
}

export function pickDefaults(list, me) {
  return [list.some((p) => p.id === me) ? me : null, null];
}

const HTML =
  '<p class="wg-big pk-title">누가 하나요?</p>' +
  '<div class="pk-cols">' +
  '<div class="pk-col"><p class="pk-side"></p><div class="pk-list" data-s="0"></div></div>' +
  '<div class="pk-col"><p class="pk-side"></p><div class="pk-list" data-s="1"></div></div>' +
  '</div>' +
  '<div class="wg-choices"><button class="wg-choice" data-act="go">시작!</button>' +
  '<button class="wg-choice ghost" data-act="hub">허브로</button></div>';

/** 두 자리 별명(손님이면 null)을 돌려준다. 허브로 나가거나 signal이 끊기면 null */
export function pickPlayers(ui, { list, me, sides, signal }) {
  return new Promise((resolve) => {
    const box = ui.show(HTML);
    let sel = pickDefaults(list, me);
    const cols = [0, 1].map((s) => box.querySelector(`.pk-list[data-s="${s}"]`));
    box.querySelectorAll('.pk-side').forEach((el, i) => {
      el.textContent = sides[i];
    });

    function draw() {
      cols.forEach((col, s) => {
        col.replaceChildren();
        for (const p of [...list, null]) {
          const b = document.createElement('button');
          b.className = 'pk-chip';
          b.dataset.side = String(s);
          b.dataset.id = p ? p.id : '';
          b.textContent = p ? `${p.emoji} ${p.name}` : '손님';
          if (p) b.style.setProperty('--pk-color', p.color);
          b.classList.toggle('on', (p?.id ?? null) === sel[s]);
          col.append(b);
        }
      });
    }

    const done = (value) => {
      signal?.removeEventListener('abort', onAbort);
      resolve(value);
    };
    const onAbort = () => done(null);
    signal?.addEventListener('abort', onAbort);

    box.addEventListener('click', (e) => {
      const chip = e.target?.closest?.('.pk-chip');
      if (chip) {
        sel = pickToggle(sel, Number(chip.dataset.side), chip.dataset.id || null);
        draw();
        return;
      }
      const act = e.target?.closest?.('[data-act]')?.dataset.act;
      if (act === 'go') done(sel.map((id) => list.find((p) => p.id === id) ?? null));
      else if (act === 'hub') done(null);
    });
    draw();
  });
}
