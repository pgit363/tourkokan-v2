/**
 * Dates and places on the home screen's Upcoming events cards
 * (src/Services/eventDates.js).
 */
import {eventDateParts, eventPlace} from '../src/Services/eventDates';

describe('eventDateParts', () => {
  it('gives the first day and its short month', () => {
    const parts = eventDateParts({start_date: '2027-02-14'});
    expect(parts.day).toBe('14');
    expect(parts.month).toMatch(/feb/i);
    expect(parts.span).toBeNull();
  });

  it('reads the date as a calendar day, whatever the time part', () => {
    expect(eventDateParts({start_date: '2027-03-01T00:00:00.000000Z'}).day).toBe('1');
  });

  it('spans an event over several days in one month', () => {
    const parts = eventDateParts({start_date: '2027-02-14', end_date: '2027-02-16'});
    expect(parts.span).toMatch(/^14 – 16 feb/i);
  });

  it('names both months when the event crosses into the next', () => {
    const parts = eventDateParts({start_date: '2027-02-27', end_date: '2027-03-02'});
    expect(parts.span).toMatch(/27 feb.* – 2 mar/i);
  });

  it('has no span for a one-day event whose end date is its start', () => {
    expect(eventDateParts({start_date: '2027-02-14', end_date: '2027-02-14'}).span).toBeNull();
  });

  it('is null without a readable start date', () => {
    expect(eventDateParts({})).toBeNull();
    expect(eventDateParts({start_date: 'soon'})).toBeNull();
    expect(eventDateParts(null)).toBeNull();
  });
});

describe('eventPlace', () => {
  const event = {site: {name: 'Masure', mr_name: 'मसुरे'}, venue_name: 'Temple ground', taluka: 'Malvan'};

  it('uses the place, in Marathi when the app is', () => {
    expect(eventPlace(event, 'en')).toBe('Masure');
    expect(eventPlace(event, 'mr')).toBe('मसुरे');
  });

  it('falls back to the venue, then the taluka', () => {
    expect(eventPlace({venue_name: 'Temple ground', taluka: 'Malvan'})).toBe('Temple ground');
    expect(eventPlace({taluka: 'Malvan'})).toBe('Malvan');
    expect(eventPlace({})).toBe('');
  });
});
