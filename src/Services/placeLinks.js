/**
 * Links to a place, for sharing.
 *
 *   https://tourkokan.com/destinations/{id}   the website's own page for the
 *                                             place. Android opens it in the
 *                                             app when the app is installed
 *                                             (an App Link, verified through
 *                                             /.well-known/assetlinks.json) and
 *                                             in the browser when it is not —
 *                                             which is why this is the link
 *                                             that is shared.
 *   tourkokan://place/{id}                    Custom scheme, for testing. Does
 *                                             nothing without the app, so it
 *                                             is never the shared link.
 *
 * Host-agnostic on the way in, like the referral links: a production build
 * still opens a test.tourkokan.com link someone pasted. Kept apart from
 * deepLinks.js so it can be read (and tested) without the app's storage and
 * network code.
 */

/** A site id: digits only, and not absurdly long. */
const ID = /^[1-9]\d{0,9}$/;

/** The place's id from a link, or null when the link is not to a place. */
export const parsePlace = url => {
  if (!url || typeof url !== 'string') {
    return null;
  }
  const m = url
    .trim()
    .match(
      /^(?:tourkokan:\/\/place\/|https?:\/\/[^/?#]+\/destinations\/)([^/?#]+)\/?(?:[?#].*)?$/i,
    );
  return m && ID.test(m[1]) ? Number(m[1]) : null;
};

/** The link to share for a place, on `host` (tourkokan.com in production). */
export const placeUrl = (host, id) =>
  ID.test(String(id)) ? `https://${host}/destinations/${id}` : null;
