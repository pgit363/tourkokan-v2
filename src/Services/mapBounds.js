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
