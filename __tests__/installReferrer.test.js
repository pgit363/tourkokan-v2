/**
 * A referral code that comes through the Play Store: the invite page sends
 * people to Play with the code, and the app reads it back after install.
 */
jest.mock('../src/Services/Api/CommonServices', () => ({getFromStorage: jest.fn(), saveToStorage: jest.fn()}));
jest.mock('../src/Services/Logger', () => ({createLogger: () => ({flow() {}, warn() {}, debug() {}})}));
jest.mock('react-native-device-info', () => ({getInstallReferrer: jest.fn()}));

const {parseInstallReferrer, eventLink, appLink} = require('../src/Services/deepLinks');

describe('parseInstallReferrer', () => {
  test('reads the code the invite page sends', () => {
    expect(parseInstallReferrer('code=Ab3dE5gH9k')).toBe('Ab3dE5gH9k');
    expect(parseInstallReferrer('utm_source=invite&code=Ab3dE5gH9k')).toBe('Ab3dE5gH9k');
    expect(parseInstallReferrer('code=Ab3dE5gH9k%20')).toBe('Ab3dE5gH9k');
  });

  test('an ordinary install has no code', () => {
    expect(parseInstallReferrer('utm_source=google-play&utm_medium=organic')).toBeNull();
    expect(parseInstallReferrer('')).toBeNull();
    expect(parseInstallReferrer(null)).toBeNull();
  });

  test('anything that is not a code is dropped', () => {
    expect(parseInstallReferrer('code=')).toBeNull();
    expect(parseInstallReferrer('code=<script>')).toBeNull();
    expect(parseInstallReferrer('code=%E0%A4')).toBeNull();
  });
});

describe('share links', () => {
  test('an event links to its page, or the list without a slug', () => {
    // The host comes from this build's .env (test or live site).
    expect(eventLink('ganesh-utsav-2026')).toMatch(/^https:\/\/[a-z.]*tourkokan\.com\/events\/ganesh-utsav-2026$/);
    expect(eventLink(null)).toMatch(/^https:\/\/[a-z.]*tourkokan\.com\/events$/);
  });
  test('the app links to the download page', () => {
    expect(appLink()).toMatch(/^https:\/\/[a-z.]*tourkokan\.com\/download$/);
  });
});
