export const ARENA = {
  halfW: 12, halfD: 8, radius: 0.6, speed: 6, hp: 100,
  bulletSpeed: 18, bulletDamage: 10, fireCooldown: 0.25, knockback: 4,
  roundsToWin: 2, countdown: 3, roundOverTime: 2, assistDeg: 25, skillCooldown: 6,
};

const STEP = 1 / 60;
const MAX_STEPS = 60;
const EPS = 1e-9;
const DASH_SPEED = 25;
const DASH_TIME = 0.2;
const SHIELD_TIME = 1.5;
const HEAL_AMOUNT = 30;
const KNOCK_DECAY = 8;
const SPAWN = [{ x: -8, z: 0, fx: 1, fz: 0 }, { x: 8, z: 0, fx: -1, fz: 0 }];

function makePlayer(i, skill) {
  return {
    ...SPAWN[i], hp: ARENA.hp, fireCd: 0, skillCd: 0, skill,
    shieldT: 0, invulT: 0, kvx: 0, kvz: 0, dashT: 0,
  };
}

export function createArenaState(opts = {}) {
  const skills = opts.skills || ['dash', 'dash'];
  return {
    t: 0, phase: 'countdown', phaseTime: ARENA.countdown, round: 1,
    score: [0, 0], winner: null,
    players: [makePlayer(0, skills[0]), makePlayer(1, skills[1])],
    bullets: [], walls: (opts.walls || []).map((w) => ({ ...w })), events: [],
  };
}

function startRound(s) {
  s.round += 1;
  s.phase = 'countdown';
  s.phaseTime = ARENA.countdown;
  s.bullets = [];
  s.players.forEach((p, i) => Object.assign(p, makePlayer(i, p.skill)));
}

function pushOutOfWall(p, w) {
  const r = ARENA.radius;
  const cx = Math.max(w.x - w.hw, Math.min(w.x + w.hw, p.x));
  const cz = Math.max(w.z - w.hd, Math.min(w.z + w.hd, p.z));
  const dx = p.x - cx, dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r;
    return;
  }
  // 중심이 사각형 안: 가장 가까운 변 밖으로 내보낸다
  const opts = [
    [p.x - (w.x - w.hw), -1, 0], [w.x + w.hw - p.x, 1, 0],
    [p.z - (w.z - w.hd), 0, -1], [w.z + w.hd - p.z, 0, 1],
  ].sort((a, b) => a[0] - b[0]);
  const [pen, nx, nz] = opts[0];
  p.x += nx * (pen + r); p.z += nz * (pen + r);
}

function movePlayer(s, p, dx, dz) {
  p.x += dx; p.z += dz;
  const mx = ARENA.halfW - ARENA.radius, mz = ARENA.halfD - ARENA.radius;
  p.x = Math.max(-mx, Math.min(mx, p.x));
  p.z = Math.max(-mz, Math.min(mz, p.z));
  for (const w of s.walls) pushOutOfWall(p, w);
  p.x = Math.max(-mx, Math.min(mx, p.x));
  p.z = Math.max(-mz, Math.min(mz, p.z));
}

function separatePlayers(s) {
  const [a, b] = s.players;
  let dx = b.x - a.x, dz = b.z - a.z;
  const d = Math.hypot(dx, dz), min = ARENA.radius * 2;
  if (d >= min) return;
  if (d < 1e-9) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
  const push = (min - d) / 2;
  movePlayer(s, a, -dx * push, -dz * push);
  movePlayer(s, b, dx * push, dz * push);
}

function fireBullet(s, i, ev) {
  const p = s.players[i], o = s.players[1 - i];
  let dx = p.fx, dz = p.fz;
  const ox = o.x - p.x, oz = o.z - p.z, od = Math.hypot(ox, oz);
  if (od > EPS) {
    const cos = (p.fx * ox + p.fz * oz) / od;
    if (cos >= Math.cos((ARENA.assistDeg * Math.PI) / 180)) { dx = ox / od; dz = oz / od; }
  }
  const off = ARENA.radius + 0.1;
  const x = p.x + p.fx * off, z = p.z + p.fz * off;
  s.bullets.push({ x, z, vx: dx * ARENA.bulletSpeed, vz: dz * ARENA.bulletSpeed, owner: i });
  p.fireCd = ARENA.fireCooldown;
  ev.push({ type: 'fire', who: i, x, z });
}

function useSkill(s, i, ev) {
  const p = s.players[i];
  if (p.skill === 'dash') { p.dashT = DASH_TIME; p.invulT = DASH_TIME; }
  else if (p.skill === 'shield') p.shieldT = SHIELD_TIME;
  else if (p.skill === 'heal') p.hp = Math.min(ARENA.hp, p.hp + HEAL_AMOUNT);
  p.skillCd = ARENA.skillCooldown;
  ev.push({ type: 'skill', who: i, x: p.x, z: p.z });
}

function wallHit(s, x, z) {
  return s.walls.some((w) => Math.abs(x - w.x) <= w.hw && Math.abs(z - w.z) <= w.hd);
}

function koRound(s, loser, ev) {
  const winner = 1 - loser;
  ev.push({ type: 'ko', who: loser }, { type: 'round', who: winner });
  s.score[winner] += 1;
  if (s.score[winner] >= ARENA.roundsToWin) {
    ev.push({ type: 'match', who: winner });
    s.winner = winner; s.phase = 'matchOver'; s.phaseTime = 0;
  } else {
    s.phase = 'roundOver'; s.phaseTime = ARENA.roundOverTime;
  }
}

function stepBullets(s, h, ev) {
  const keep = [];
  let ko = -1;
  for (const b of s.bullets) {
    if (ko >= 0) { keep.push(b); continue; }
    b.x += b.vx * h; b.z += b.vz * h;
    if (Math.abs(b.x) > ARENA.halfW || Math.abs(b.z) > ARENA.halfD || wallHit(s, b.x, b.z)) continue;
    const v = s.players[1 - b.owner];
    if (v.invulT > 0 || Math.hypot(b.x - v.x, b.z - v.z) > ARENA.radius) { keep.push(b); continue; }
    if (v.shieldT > 0) continue;
    v.hp = Math.max(0, v.hp - ARENA.bulletDamage);
    const sp = Math.hypot(b.vx, b.vz);
    v.kvx = (b.vx / sp) * ARENA.knockback; v.kvz = (b.vz / sp) * ARENA.knockback;
    ev.push({ type: 'hit', who: 1 - b.owner, x: v.x, z: v.z });
    if (v.hp <= 0) ko = 1 - b.owner;
  }
  s.bullets = keep;
  return ko;
}

function stepFight(s, inputs, h) {
  const ev = s.events;
  s.players.forEach((p) => {
    p.fireCd = Math.max(0, p.fireCd - h); p.skillCd = Math.max(0, p.skillCd - h);
    p.shieldT = Math.max(0, p.shieldT - h); p.invulT = Math.max(0, p.invulT - h);
  });
  const mv = inputs.map((inp, i) => {
    const p = s.players[i];
    let mx = inp.mx || 0, mz = inp.mz || 0;
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    if (m > EPS) { p.fx = mx / Math.min(m, 1); p.fz = mz / Math.min(m, 1); }
    return { mx, mz };
  });
  inputs.forEach((inp, i) => {
    const p = s.players[i];
    if (inp.skill && p.skillCd <= 0) useSkill(s, i, ev);
    if (inp.fire && p.fireCd <= 0) fireBullet(s, i, ev);
  });
  const ko = stepBullets(s, h, ev);
  s.players.forEach((p, i) => {
    let dx = p.kvx * h, dz = p.kvz * h;
    const k = Math.exp(-KNOCK_DECAY * h);
    p.kvx *= k; p.kvz *= k;
    if (p.dashT > 0) {
      const td = Math.min(h, p.dashT);
      dx += p.fx * DASH_SPEED * td; dz += p.fz * DASH_SPEED * td;
      p.dashT = p.dashT - td < EPS ? 0 : p.dashT - td;
    } else {
      dx += mv[i].mx * ARENA.speed * h; dz += mv[i].mz * ARENA.speed * h;
    }
    movePlayer(s, p, dx, dz);
  });
  separatePlayers(s);
  if (ko >= 0) koRound(s, ko, ev);
}

function step(s, inputs, h) {
  s.t += h;
  if (s.phase === 'fight') { stepFight(s, inputs, h); return; }
  if (s.phase === 'matchOver') return;
  s.phaseTime -= h;
  if (s.phaseTime > EPS) return;
  if (s.phase === 'countdown') { s.phase = 'fight'; s.phaseTime = 0; }
  else startRound(s);
}

export function stepArena(s, inputs, dt) {
  s.events = [];
  let rem = dt;
  for (let n = 0; n < MAX_STEPS && rem > EPS; n++) {
    const h = Math.min(STEP, rem);
    step(s, inputs, h);
    rem -= h;
  }
  return s;
}

export function botInput(s, me) {
  const p = s.players[me], o = s.players[1 - me];
  const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) || 1;
  const tx = dx / d, tz = dz / d;
  const side = Math.sin(s.t * 1.5 + me * 2) >= 0 ? 1 : -1;
  let mx, mz;
  if (d < 5.5) { mx = -tx; mz = -tz; }
  else if (d > 6.5) { mx = tx; mz = tz; }
  else { mx = tx * 0.5 - tz * 0.15 * side; mz = tz * 0.5 + tx * 0.15 * side; }
  const cos = (p.fx * tx + p.fz * tz);
  const fire = cos >= Math.cos((ARENA.assistDeg * Math.PI) / 180);
  return { mx, mz, fire, skill: p.hp < 40 && p.skillCd <= 0 };
}
