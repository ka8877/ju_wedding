const weekday = new Intl.DateTimeFormat('ko-KR', { weekday: 'long', timeZone: 'Asia/Seoul' });

export function ceremonyWeekday(date: Date) {
  return weekday.format(date);
}

export function ceremonyTime(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return '';
  const [hours, minutes] = time.split(':');
  const hour = Number(hours);
  const period = hour < 12 ? '오전' : hour === 12 ? '낮' : '오후';
  return `${period} ${hour % 12 || 12}시 ${minutes}분`;
}

export function ceremonyDayTime(date: Date, time: string) {
  return [ceremonyWeekday(date), ceremonyTime(time)].filter(Boolean).join(' ');
}
