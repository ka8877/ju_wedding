import { expect, it } from 'vitest';
import { ceremonyDayTime } from '../src/lib/ceremony-date';

const saturdayInSeoul = new Date('2027-02-20T00:00:00+09:00');

it.each([
  ['00:05', '토요일 오전 12시 05분'],
  ['09:00', '토요일 오전 9시 00분'],
  ['12:30', '토요일 낮 12시 30분'],
  ['15:04', '토요일 오후 3시 04분'],
  ['', '토요일'],
])('prints the Korean wedding day and saved time %s', (time, expected) => {
  expect(ceremonyDayTime(saturdayInSeoul, time)).toBe(expected);
});
