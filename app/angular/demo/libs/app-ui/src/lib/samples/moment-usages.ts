import moment, { Moment } from 'moment';
import momentTz from 'moment-timezone';

// ---------- types ----------
export interface DateRange {
  from: Moment;
  to: Moment;
}

export function toRange(from: string, to: string): DateRange {
  return { from: moment(from), to: moment(to) };
}

// ---------- format ----------
export const today = moment().format('YYYY-MM-DD');

export function label(value: string) {
  return moment(value).format('DD/MM/YYYY');
}

export function withTime(value: Date) {
  return moment(value).format('YYYY-MM-DD HH:mm:ss');
}

export function weekday(value: string) {
  return moment(value).format('dddd');
}

export function withLiteral(value: string) {
  return moment(value).format('[Today is] dddd');
}

// ---------- parse ----------
export function parseCustom(value: string) {
  return moment(value, 'DD/MM/YYYY');
}

export function parseStrict(value: string) {
  return moment(value, 'YYYY-MM-DD', true);
}

export function parseUnix(seconds: number) {
  return moment.unix(seconds);
}

export function isValidDate(value: string) {
  return moment(value).isValid();
}

// ---------- arithmetic ----------
export function nextWeek() {
  return moment().add(7, 'days');
}

export function lastMonth() {
  return moment().subtract(1, 'month');
}

export function monthStart(value: string) {
  return moment(value).startOf('month');
}

export function dayEnd(value: string) {
  return moment(value).endOf('day');
}

// ---------- compare ----------
export function isPast(value: string) {
  return moment(value).isBefore(moment());
}

export function isSameDay(a: string, b: string) {
  return moment(a).isSame(b, 'day');
}

export function inRange(value: string, from: string, to: string) {
  return moment(value).isBetween(from, to, 'day', '[]');
}

export function daysBetween(a: string, b: string) {
  return moment(b).diff(moment(a), 'days');
}

// ---------- mutation (moment objects are mutable) ----------
export function safeCopy(base: Moment) {
  return base.clone().add(1, 'day');
}

export function mutatesInput(base: Moment) {
  base.add(1, 'day'); // changes the caller's object
  return base;
}

// ---------- timezone (moment-timezone) ----------
export function inIndia(value: string) {
  return momentTz.tz(value, 'Asia/Kolkata').format('YYYY-MM-DD HH:mm');
}

export function toUtc(value: string) {
  return moment(value).utc().format();
}

// ---------- duration / relative / locale ----------
export function humanize(minutes: number) {
  return moment.duration(minutes, 'minutes').humanize();
}

export function relative(value: string) {
  return moment(value).fromNow();
}

export function inFrench(value: string) {
  return moment(value).locale('fr').format('LL');
}
