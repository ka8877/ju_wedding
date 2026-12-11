const weekday = new Intl.DateTimeFormat('ko-KR', { weekday: 'long', timeZone: 'Asia/Seoul' });

export function ceremonyDayTime(date: Date, time: string) {
  const day = weekday.format(date);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return day;
  const [hours, minutes] = time.split(':');
  const hour = Number(hours);
  const period = hour < 12 ? '오전' : hour === 12 ? '낮' : '오후';
  return `${day} ${period} ${hour % 12 || 12}시 ${minutes}분`;
}
