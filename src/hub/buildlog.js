const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export function validateEntry(e) {
  if (!e || typeof e !== 'object') return ['항목이 객체가 아님'];
  const errors = [];
  if (typeof e.at !== 'string' || !ISO.test(e.at) || Number.isNaN(Date.parse(e.at))) errors.push('at은 ISO 시각');
  if (typeof e.by !== 'string' || e.by.length < 1) errors.push('by는 1자 이상');
  else if (e.by.length > 10) errors.push('by는 10자 이하');
  if (typeof e.said !== 'string' || e.said.length < 1) errors.push('said는 1자 이상');
  else if (e.said.length > 80) errors.push('said는 80자 이하');
  if (typeof e.change !== 'string' || e.change.length < 1) errors.push('change는 1자 이상');
  else if (e.change.length > 120) errors.push('change는 120자 이하');
  if (!Number.isInteger(e.minutes) || e.minutes < 0 || e.minutes > 240) errors.push('minutes는 0~240 정수');
  return errors;
}

/** 최신순 */
export function sortNewestFirst(entries) {
  return [...entries].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** 별명 뒤에 붙는 조사: 받침이 있으면 "이", 없으면 "가" */
export function subjectParticle(name) {
  const code = name.charCodeAt(name.length - 1);
  const isHangul = code >= 0xac00 && code <= 0xd7a3;
  return isHangul && (code - 0xac00) % 28 !== 0 ? '이' : '가';
}
