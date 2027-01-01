/**
 * Dates and places for event cards (the home screen's Upcoming events).
 */

/**
 * A `YYYY-MM-DD…` date as a local calendar day. `new Date('2027-02-14')` is
 * midnight UTC, which is the day before in time zones west of it.
 */
const toLocalDay = value => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

const localeFor = lang => (lang === 'mr' ? 'mr-IN' : 'en-IN');

/**
 * The date block's parts for an event: its first day's number and short
 * month, and, for an event over several days, its whole span
 * ("14 – 16 Feb"). Null when the start date can't be read.
 */
export const eventDateParts = (event, lang = 'en') => {
  const start = toLocalDay(event?.start_date);
  if (!start) {
    return null;
  }
  const locale = localeFor(lang);
  const day = start.toLocaleDateString(locale, {day: 'numeric'});
  const month = start.toLocaleDateString(locale, {month: 'short'});
  const end = toLocalDay(event?.end_date);
  let span = null;
  if (end && end.getTime() > start.getTime()) {
    const endText = end.toLocaleDateString(locale, {day: 'numeric', month: 'short'});
    span = end.getMonth() === start.getMonth() && end.getFullYear() === start.getFullYear()
      ? `${day} – ${endText}`
      : `${start.toLocaleDateString(locale, {day: 'numeric', month: 'short'})} – ${endText}`;
  }
  return {day, month, span};
};

/** Where the event is: its place, venue or taluka, in the app's language. */
export const eventPlace = (event, lang = 'en') =>
  (lang === 'mr' && event?.site?.mr_name)
  || event?.site?.name
  || event?.venue_name
  || event?.taluka
  || '';
