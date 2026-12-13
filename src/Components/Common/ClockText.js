/**
 * ClockText — a 12-hour time on one line: "12:20" with a small "AM" beside
 * it, or "—" when there is no time.
 *
 * It never wraps. On a narrow screen or under a large system font the digits
 * shrink to fit the room they are given. The suffix is a sibling of the
 * digits, not nested in them: Android's shrink-to-fit raises a nested smaller
 * run to its minimum size, which drew "AM" as large as the time.
 */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import PropTypes from 'prop-types';

const ClockText = ({clock, timeStyle, suffixStyle, align, style}) => (
  <View style={[s.row, align === 'right' && s.right, style]}>
    <Text
      style={[timeStyle, s.digits]}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}>
      {clock ? clock.time : '—'}
    </Text>
    {!!clock && (
      <Text style={suffixStyle} numberOfLines={1}>
        {clock.suffix}
      </Text>
    )}
  </View>
);

const styleProp = PropTypes.oneOfType([
  PropTypes.object,
  PropTypes.array,
  PropTypes.number,
]);

ClockText.propTypes = {
  /** {time: "12:20", suffix: "AM"} from clockParts; null for no time. */
  clock: PropTypes.shape({time: PropTypes.string, suffix: PropTypes.string}),
  timeStyle: styleProp,
  suffixStyle: styleProp,
  align: PropTypes.oneOf(['left', 'right']),
  style: styleProp,
};

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
    flexShrink: 1,
    minWidth: 0,
  },
  right: {justifyContent: 'flex-end'},
  digits: {flexShrink: 1},
});

export default ClockText;
