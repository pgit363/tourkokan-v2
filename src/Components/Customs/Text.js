import React from 'react';
import {Text, StyleSheet} from 'react-native';
import styles from './Styles';
import {useResponsive} from '../../Services/responsive';

/**
 * GlobalText — app-wide text wrapper.
 *
 * Tablet font scaling: fixed-px sizes (≤18) that were designed against phone
 * widths get a moderate bump via ms(). Width-derived sizes (DIMENSIONS.textSize
 * etc. are already > 18 on tablets) are left alone to avoid double-scaling.
 * Phones are untouched.
 *
 * Anything else given — `numberOfLines` today — goes on to the Text. It used
 * to be dropped, so every caller that asked for one line still wrapped: a
 * trip title meant to stop at two lines ran to four.
 */
const GlobalText = ({text, style, ...rest}) => {
  const {isTablet, ms} = useResponsive();

  let finalStyle = [styles.text, style];
  if (isTablet) {
    const flat = StyleSheet.flatten(finalStyle) || {};
    const size = flat.fontSize;
    if (size && size <= 18) {
      const bumped = {fontSize: ms(size)};
      // The line grows with the text. Only the font used to be scaled, so on a
      // tablet a 12.5 on an 18 line became ~16 on 18, and the top of every
      // line was cut off — Marathi first, whose vowel signs sit above it.
      if (typeof flat.lineHeight === 'number') {
        bumped.lineHeight = flat.lineHeight * (bumped.fontSize / size);
      }
      finalStyle = [styles.text, style, bumped];
    }
  }

  return (
    <Text style={finalStyle} {...rest}>
      {text}
    </Text>
  );
};

export default GlobalText;
