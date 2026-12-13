/**
 * ArrowScroller — a horizontal list with round ◀ ▶ buttons over its edges.
 * Each button shows only while there are cards hidden on its side, so a row
 * that fits has none; a tap moves by as many cards as fit on screen. The row
 * still scrolls by swipe.
 */
import React, {useCallback, useRef, useState} from 'react';
import {FlatList, StyleSheet, TouchableOpacity, View} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';

const EDGE = 4;

const ArrowScroller = ({itemWidth, gap = 12, arrowTop, arrowSize = 40, ...listProps}) => {
  const {t} = useTranslation();
  const list = useRef(null);
  const x = useRef(0);
  const width = useRef(0);
  const content = useRef(0);
  const [edges, setEdges] = useState({left: false, right: false});

  // Only re-render when a button appears or goes, not on every scrolled pixel.
  const update = useCallback(() => {
    const left = x.current > EDGE;
    const right = x.current + width.current < content.current - EDGE;
    setEdges(prev =>
      prev.left === left && prev.right === right ? prev : {left, right},
    );
  }, []);

  const settle = useCallback(
    e => {
      x.current = e.nativeEvent.contentOffset.x;
      update();
    },
    [update],
  );

  const go = dir => {
    const step = itemWidth + gap;
    const page = Math.max(1, Math.floor(width.current / step)) * step;
    const max = Math.max(0, content.current - width.current);
    list.current?.scrollToOffset({
      offset: Math.min(max, Math.max(0, x.current + dir * page)),
      animated: true,
    });
  };

  const arrow = side => (
    <TouchableOpacity
      key={side}
      style={[
        s.arrow,
        {
          top: arrowTop,
          width: arrowSize,
          height: arrowSize,
          borderRadius: arrowSize / 2,
        },
        side === 'left' ? s.left : s.right,
      ]}
      onPress={() => go(side === 'left' ? -1 : 1)}
      activeOpacity={0.8}
      hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
      accessibilityRole="button"
      accessibilityLabel={t(side === 'left' ? 'HOME.SCROLL_BACK' : 'HOME.SCROLL_MORE')}>
      {/* The hairline, on its own view — see s.arrow. */}
      <View pointerEvents="none" style={[s.edge, {borderRadius: arrowSize / 2}]} />
      <Ionicons
        name={side === 'left' ? 'chevron-back' : 'chevron-forward'}
        size={Math.round(arrowSize * 0.5)}
        color="#0D3D4A"
      />
    </TouchableOpacity>
  );

  return (
    <View>
      <FlatList
        ref={list}
        horizontal
        showsHorizontalScrollIndicator={false}
        // 16: Android drops any scroll event that follows another within the
        // throttle and sends no trailing one, so a slower rate could miss the
        // offset the row comes to rest at. The two end handlers settle it.
        scrollEventThrottle={16}
        {...listProps}
        onLayout={e => {
          width.current = e.nativeEvent.layout.width;
          update();
        }}
        onContentSizeChange={w => {
          content.current = w;
          update();
        }}
        onScroll={settle}
        onScrollEndDrag={settle}
        onMomentumScrollEnd={settle}
      />
      {edges.left && arrow('left')}
      {edges.right && arrow('right')}
    </View>
  );
};

ArrowScroller.propTypes = {
  /** One card's width and the gap after it: a tap moves by whole cards. */
  itemWidth: PropTypes.number.isRequired,
  gap: PropTypes.number,
  /** Where the buttons sit from the top of the row. */
  arrowTop: PropTypes.number.isRequired,
  arrowSize: PropTypes.number,
};

const s = StyleSheet.create({
  // An opaque circle with its shadow and no border of its own: on Android a
  // border on the view that carries `elevation` puts a square halo behind a
  // round button (see CustomTabBar's fab). The hairline is s.edge instead.
  arrow: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0D3D4A',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 5,
  },
  edge: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderColor: 'rgba(13,61,74,0.08)',
  },
  left: {left: 8},
  right: {right: 8},
});

export default ArrowScroller;
