/**
 * Keeping the app's maps on Sindhudurg.
 *
 * Tourkokan is about one district, and a map that can be dragged to Mumbai
 * or zoomed out to all of India only loses the traveller. The maps that can
 * be moved (picking places, place search, the trip maps) are held to the
 * district: the centre of the map cannot leave it, and it cannot be zoomed
 * out much past the whole of it.
 *
 * The box is the district's outline (the same OpenStreetMap boundary the
 * server checks positions against), with a little room around it so a place
 * on the border is not pinned to the edge of the screen.
 *
 * `setMapBoundaries` limits the map's centre, not its corners, and only on
 * Google Maps (Android, and iOS when it has a Google key); on Apple Maps it
 * does nothing, and the zoom limit alone applies.
 */
import {useCallback, useState} from 'react';

const DISTRICT = {
  south: 15.60636,
  west: 73.311161,
  north: 16.664932,
  east: 74.208717,
};

/** Degrees of room around the district, about 15 km. */
const ROOM = 0.15;

/** Never further out than this, whatever the map's size. */
export const MIN_ZOOM = 8;

// The district with its room, as the map measures it: a degree of latitude
// is drawn about 4% taller than a degree of longitude at 16°N.
const LNG_SPAN = DISTRICT.east - DISTRICT.west + 2 * ROOM;
const LAT_SPAN =
  (DISTRICT.north - DISTRICT.south + 2 * ROOM) /
  Math.cos(((DISTRICT.north + DISTRICT.south) / 2) * (Math.PI / 180));

/**
 * The furthest out a map of this size (in dp) may zoom: the zoom at which
 * the whole district just fits it, so that zoomed right out the map shows
 * Sindhudurg and not half the coast. A phone's map lands near 8.5, a
 * tablet's near 10. (Google's world is 256 dp wide at zoom 0.)
 */
export const minZoomFor = (width, height) => {
  if (!(width > 0 && height > 0)) {
    return MIN_ZOOM;
  }
  const zoom = Math.log2(
    (Math.min(width / LNG_SPAN, height / LAT_SPAN) * 360) / 256,
  );
  return Math.max(MIN_ZOOM, Math.min(11, Math.round(zoom * 10) / 10));
};

/**
 * `[minZoom, onLayout]`: put `onLayout` on the view that holds the map and
 * `minZoom` on the MapView's `minZoomLevel`.
 */
export const useDistrictZoom = () => {
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const onLayout = useCallback(event => {
    const {width, height} = event.nativeEvent.layout;
    setZoom(minZoomFor(width, height));
  }, []);
  return [zoom, onLayout];
};

/**
 * The district as a map region, for a map that has nothing of its own to
 * show yet: it opens on Sindhudurg rather than on Goa or all of India.
 */
export const DISTRICT_REGION = {
  latitude: (DISTRICT.north + DISTRICT.south) / 2,
  longitude: (DISTRICT.east + DISTRICT.west) / 2,
  latitudeDelta: DISTRICT.north - DISTRICT.south + 2 * ROOM,
  longitudeDelta: DISTRICT.east - DISTRICT.west + 2 * ROOM,
};

/**
 * The box round `points` ({latitude, longitude}, numbers or the numeric
 * strings the API sends): `{north, south, east, west}`, or null when none of
 * them is a position. A point at (0,0) is a missing one, not the Atlantic.
 */
export const boundsOf = points => {
  let box = null;
  (points || []).forEach(p => {
    const lat = parseFloat(p?.latitude);
    const lng = parseFloat(p?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return;
    }
    if (lat === 0 && lng === 0) {
      return;
    }
    box = box
      ? {
          north: Math.max(box.north, lat),
          south: Math.min(box.south, lat),
          east: Math.max(box.east, lng),
          west: Math.min(box.west, lng),
        }
      : {north: lat, south: lat, east: lng, west: lng};
  });
  return box;
};

/** Never closer than this on opening (degrees, about 2 km). */
const MIN_DELTA = 0.02;

/**
 * A region that shows every one of `points`, for a map's `initialRegion`.
 *
 * A map that opens somewhere else and then flies to its pins once it is
 * ready loads its tiles twice, and cannot be used until the flight is over.
 * Opened here, it is already on them; the fit that follows only settles the
 * padding. A quarter of the span is added on each side so the pins at the
 * edge are not under it. With no points, `fallback` (the district).
 */
export const regionFor = (points, fallback = DISTRICT_REGION) => {
  const box = boundsOf(points);
  if (!box) {
    return fallback;
  }
  return {
    latitude: (box.north + box.south) / 2,
    longitude: (box.east + box.west) / 2,
    latitudeDelta: Math.max(MIN_DELTA, (box.north - box.south) * 1.5),
    longitudeDelta: Math.max(MIN_DELTA, (box.east - box.west) * 1.5),
  };
};

/**
 * What to hand `fitToCoordinates` to frame `points`: the two corners of
 * their box. The fit is the same as with every point, without sending a
 * road's hundreds of points over the bridge to find it. One point when they
 * are all the same place (the caller zooms to it instead), none when there
 * is nothing to frame.
 */
export const cornersOf = points => {
  const box = boundsOf(points);
  if (!box) {
    return [];
  }
  if (box.north === box.south && box.east === box.west) {
    return [{latitude: box.north, longitude: box.east}];
  }
  return [
    {latitude: box.north, longitude: box.east},
    {latitude: box.south, longitude: box.west},
  ];
};

/** Whether a point is in the district (with the room around it). */
export const inDistrict = (latitude, longitude) => {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= DISTRICT.south - ROOM &&
    lat <= DISTRICT.north + ROOM &&
    lng >= DISTRICT.west - ROOM &&
    lng <= DISTRICT.east + ROOM
  );
};

/** Whether every one of `points` ({latitude, longitude}) is in the district. */
export const allInDistrict = points =>
  (points || []).every(p => inDistrict(p?.latitude, p?.longitude));

/**
 * The points a map should frame: the ones in the district when there are
 * any, otherwise all of them. One listing in Mumbai among places in
 * Sindhudurg otherwise pulls the map out to sea between the two; its pin
 * still shows, and its card still moves the map to it.
 */
export const framedPoints = points => {
  const inside = (points || []).filter(p => inDistrict(p?.latitude, p?.longitude));
  return inside.length ? inside : points || [];
};

const bound = (map, northEast, southWest) => {
  try {
    map?.setMapBoundaries?.(northEast, southWest);
  } catch (e) {
    // Not every map provider has it; the map is then simply not held.
  }
};

/** Hold a map (a MapView ref's `current`) to the district. */
export const keepToDistrict = map =>
  bound(
    map,
    {latitude: DISTRICT.north + ROOM, longitude: DISTRICT.east + ROOM},
    {latitude: DISTRICT.south - ROOM, longitude: DISTRICT.west - ROOM},
  );

/**
 * Let a map go anywhere again: while navigating, the traveller may still be
 * on the road into the district, and the map has to follow them.
 */
export const letMapRoam = map =>
  bound(map, {latitude: 85, longitude: 180}, {latitude: -85, longitude: -180});
