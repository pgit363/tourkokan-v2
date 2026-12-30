/**
 * Which backend this build talks to, read from its API address (API_PATH in
 * the .env the bundle was built with). Home shows a small tag for anything
 * other than production, so a test or local build is never mistaken for the
 * real app — in screenshots, on a shared phone, or by whoever is testing.
 *
 *   'test'  — api-test.tourkokan.com (the qa build and Metro's default)
 *   'local' — a backend on the developer's machine or network
 *   'dev'   — any other address that is not production
 *   null    — production (api.tourkokan.com): no tag
 */
const PROD_HOSTS = ['api.tourkokan.com'];

const LOCAL_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.0\.2\.2|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|.+\.(local|localhost|test))$/i;

export const apiEnvironment = apiPath => {
  const m = String(apiPath || '').trim().match(/^[a-z]+:\/\/([^/:?#]+)/i);
  if (!m) {
    // No usable address at all: say so rather than pass for production.
    return 'dev';
  }
  const host = m[1].toLowerCase();
  if (PROD_HOSTS.includes(host)) {
    return null;
  }
  if (host.startsWith('api-test.') || host.startsWith('test.')) {
    return 'test';
  }
  return LOCAL_HOST.test(host) ? 'local' : 'dev';
};

export default apiEnvironment;
