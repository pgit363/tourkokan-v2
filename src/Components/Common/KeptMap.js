/**
 * A map that, once shown, stays built while the screen shows its list.
 *
 * Building a Google map is the slow part of opening one: the map itself, its
 * tiles, its pins. A List / Map switch that unmounted the map built all of it
 * again on every switch back. Kept here, the map is hidden instead, and the
 * switch back is instant.
 *
 * Nothing is built until the map is first asked for, so a traveller who never
 * opens it pays nothing.
 *
 * Hidden, it is moved off the screen as well as made transparent: on Android
 * the map draws into a surface of its own, which does not always honour
 * opacity. It takes no touches and is hidden from screen readers.
 *
 * Fills its parent, which should be the map's and the list's shared space
 * (flex: 1); the list goes beside it in the same parent.
 */
import React, {useEffect, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import PropTypes from 'prop-types';

const KeptMap = ({visible, children}) => {
  const [built, setBuilt] = useState(visible);

  useEffect(() => {
    if (visible) {
      setBuilt(true);
    }
  }, [visible]);

  if (!visible && !built) {
    return null;
  }

  return (
    <View
      style={[StyleSheet.absoluteFill, !visible && s.hidden]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
      {children}
    </View>
  );
};

KeptMap.propTypes = {
  visible: PropTypes.bool.isRequired,
  children: PropTypes.node,
};

const s = StyleSheet.create({
  // Far off to the side, the map keeps its size: shown again, it is not
  // resized, so it neither redraws nor moves.
  hidden: {opacity: 0, transform: [{translateX: 100000}]},
});

export default KeptMap;
