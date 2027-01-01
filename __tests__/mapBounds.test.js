/**
 * Keeping the maps on Sindhudurg (src/Services/mapBounds.js).
 */
import {
  DISTRICT_REGION,
  MIN_ZOOM,
  allInDistrict,
  boundsOf,
  cornersOf,
  framedPoints,
  inDistrict,
  minZoomFor,
  regionFor,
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

describe('opening a map on its places', () => {
  const malvan = {latitude: 16.0594, longitude: 73.4707};
  const sawantwadi = {latitude: '15.9050', longitude: '73.8213'};

  test('the box takes numbers and the strings the API sends, and skips the rest', () => {
    expect(
      boundsOf([malvan, sawantwadi, {latitude: null, longitude: 73}, {}]),
    ).toEqual({north: 16.0594, south: 15.905, east: 73.8213, west: 73.4707});
    expect(boundsOf([{latitude: 0, longitude: 0}])).toBeNull();
    expect(boundsOf([])).toBeNull();
    expect(boundsOf(undefined)).toBeNull();
  });

  test('the region is centred on the places and shows all of them', () => {
    const region = regionFor([malvan, sawantwadi]);
    expect(region.latitude).toBeCloseTo((16.0594 + 15.905) / 2, 5);
    expect(region.longitude).toBeCloseTo((73.4707 + 73.8213) / 2, 5);
    expect(region.latitudeDelta).toBeGreaterThan(16.0594 - 15.905);
    expect(region.longitudeDelta).toBeGreaterThan(73.8213 - 73.4707);
  });

  test('one place opens close to it, not at zoom 20', () => {
    const region = regionFor([malvan]);
    expect(region.latitude).toBe(16.0594);
    expect(region.latitudeDelta).toBeGreaterThan(0);
  });

  test('nothing to show opens on the district, or what the caller gives', () => {
    expect(regionFor([])).toBe(DISTRICT_REGION);
    const other = {latitude: 1, longitude: 2, latitudeDelta: 3, longitudeDelta: 4};
    expect(regionFor(null, other)).toBe(other);
    expect(inDistrict(DISTRICT_REGION.latitude, DISTRICT_REGION.longitude)).toBe(
      true,
    );
  });

  test('a fit needs only the two corners, or one point for one place', () => {
    const road = [malvan, {latitude: 16.2, longitude: 73.5}, sawantwadi];
    expect(cornersOf(road)).toEqual([
      {latitude: 16.2, longitude: 73.8213},
      {latitude: 15.905, longitude: 73.4707},
    ]);
    expect(cornersOf([malvan, malvan])).toEqual([malvan]);
    expect(cornersOf([])).toEqual([]);
  });
});

describe('framedPoints', () => {
  const malvan = {latitude: '16.0594', longitude: '73.4707'};
  const kudal = {latitude: '16.0064', longitude: '73.6856'};
  const mumbai = {latitude: '19.10038', longitude: '72.91504'};

  it('leaves out a listing far outside the district when places in it were found', () => {
    expect(framedPoints([mumbai, malvan, kudal])).toEqual([malvan, kudal]);
  });

  it('frames everything when nothing found is in the district', () => {
    expect(framedPoints([mumbai])).toEqual([mumbai]);
  });

  it('is empty for nothing', () => {
    expect(framedPoints([])).toEqual([]);
    expect(framedPoints(undefined)).toEqual([]);
  });
});
