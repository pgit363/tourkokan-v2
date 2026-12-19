/**
 * Keeping the maps on Sindhudurg (src/Services/mapBounds.js).
 */
import {
  MIN_ZOOM,
  allInDistrict,
  inDistrict,
  minZoomFor,
} from '../src/Services/mapBounds';

describe('inDistrict', () => {
  test('places in Sindhudurg, and just over its border, are in', () => {
    expect(inDistrict(16.0594, 73.4707)).toBe(true); // Malvan
    expect(inDistrict('15.6809601', '74.1257912')).toBe(true); // Mangeli, as the API sends it
    expect(inDistrict(15.5, 73.8)).toBe(true); // a little into Goa: the room around
  });

  test('Mumbai, Belagavi and nonsense are out', () => {
    expect(inDistrict(18.97, 72.82)).toBe(false);
    // The box is the district's outline plus room, so its far corner takes
    // in Kolhapur city; Belagavi is well clear of it.
    expect(inDistrict(15.85, 74.5)).toBe(false);
    expect(inDistrict(null, undefined)).toBe(false);
    expect(inDistrict('x', 73.5)).toBe(false);
  });

  test('a list is in only when every point is', () => {
    const malvan = {latitude: 16.0594, longitude: 73.4707};
    expect(
      allInDistrict([malvan, {latitude: '16.0064', longitude: '73.6856'}]),
    ).toBe(true);
    expect(allInDistrict([malvan, {latitude: 18.97, longitude: 72.82}])).toBe(
      false,
    );
  });
});

describe('minZoomFor', () => {
  test('a bigger map may not zoom out as far: the district fills it', () => {
    const phone = minZoomFor(448, 350);
    const tablet = minZoomFor(800, 900);

    expect(phone).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(phone).toBeLessThan(9);
    expect(tablet).toBeGreaterThan(phone);
    expect(tablet).toBeLessThan(10.5);
  });

  test('the whole district fits at that zoom', () => {
    // At zoom z a map `w` dp wide shows w * 360 / (256 * 2^z) degrees.
    const zoom = minZoomFor(448, 350);
    const degreesWide = (448 * 360) / (256 * 2 ** zoom);
    expect(degreesWide).toBeGreaterThanOrEqual(0.9); // Sindhudurg, west to east
  });

  test('before the map is laid out, the fixed floor', () => {
    expect(minZoomFor(0, 0)).toBe(MIN_ZOOM);
    expect(minZoomFor(undefined, 300)).toBe(MIN_ZOOM);
  });
});
