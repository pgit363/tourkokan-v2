/**
 * Links to a place, for sharing (src/Services/placeLinks.js).
 */
import {parsePlace, placeUrl} from '../src/Services/placeLinks';

describe('parsePlace', () => {
  test('the shared link, on any of our hosts', () => {
    expect(parsePlace('https://tourkokan.com/destinations/51')).toBe(51);
    expect(parsePlace('https://test.tourkokan.com/destinations/7436/')).toBe(
      7436,
    );
    expect(
      parsePlace('https://tourkokan.com/destinations/51?utm_source=whatsapp'),
    ).toBe(51);
    expect(parsePlace('  https://tourkokan.com/destinations/51#map ')).toBe(51);
  });

  test('the custom scheme', () => {
    expect(parsePlace('tourkokan://place/128')).toBe(128);
  });

  test('other links are not places', () => {
    expect(parsePlace('https://tourkokan.com/invite/ABC123')).toBeNull();
    expect(parsePlace('https://tourkokan.com/destinations')).toBeNull();
    expect(
      parsePlace('https://tourkokan.com/destinations/51/photos'),
    ).toBeNull();
    expect(parsePlace('tourkokan://invite/ABC123')).toBeNull();
    expect(parsePlace(null)).toBeNull();
    expect(parsePlace(42)).toBeNull();
  });

  test('only a plain id is taken', () => {
    expect(parsePlace('https://tourkokan.com/destinations/abc')).toBeNull();
    expect(parsePlace('https://tourkokan.com/destinations/0')).toBeNull();
    expect(parsePlace('https://tourkokan.com/destinations/-5')).toBeNull();
    expect(
      parsePlace('https://tourkokan.com/destinations/12345678901234'),
    ).toBeNull();
    expect(parsePlace('https://tourkokan.com/destinations/5%20')).toBeNull();
  });
});

describe('placeUrl', () => {
  test("the website's page for the place, on the build's host", () => {
    expect(placeUrl('tourkokan.com', 51)).toBe(
      'https://tourkokan.com/destinations/51',
    );
    expect(placeUrl('test.tourkokan.com', '7436')).toBe(
      'https://test.tourkokan.com/destinations/7436',
    );
  });

  test('what it makes, it reads back', () => {
    expect(parsePlace(placeUrl('tourkokan.com', 128))).toBe(128);
  });

  test('no link for something that is not a place', () => {
    expect(placeUrl('tourkokan.com', undefined)).toBeNull();
    expect(placeUrl('tourkokan.com', -1)).toBeNull(); // a traveller's own pasted pin
  });
});
