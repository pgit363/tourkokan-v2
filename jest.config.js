// The stop alert's timetable tests read times of day on the phone's clock:
// pinned to India's (no summer time), so they pass on any machine.
process.env.TZ = 'Asia/Kolkata';

module.exports = {
  preset: 'react-native',
  // The preset's list, plus the Redux packages: under the react-native
  // condition they resolve to ES-module builds, which a test of a hook that
  // reads the store would otherwise fail to load.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|react-redux|@reduxjs/toolkit|redux|immer|reselect)/)',
  ],
};
