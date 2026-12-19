/**
 * The app's one loading skeleton: grey-teal shapes standing in for what is on
 * its way, with a soft light sweeping across them.
 *
 * <SkeletonGroup> runs one animation for everything inside it, so every shape
 * on a screen moves together, and pauses it for anyone who has asked the
 * system for less motion. <Bone> is a single shape. The presets below are
 * whole cards and pages drawn to the same size as the real thing, so nothing
 * jumps when the content arrives.
 */
import React, {createContext, useContext, useEffect, useRef} from 'react';
import PropTypes from 'prop-types';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {useTranslation} from 'react-i18next';

const C = {
  bone: '#E3ECEE',
  boneDeep: '#D3E2E5',
  card: '#FFFFFF',
  line: 'rgba(0,0,0,0.08)',
  rule: '#EDE8DE',
};

/** One sweep, left to right, then a short rest. */
const SWEEP_MS = 1100;
const REST_MS = 350;

const Sweep = createContext(null);

/**
 * One animation shared by every Bone inside. Announced once to screen
 * readers as loading, instead of every shape being read out.
 */
export const SkeletonGroup = ({children, style}) => {
  const {t} = useTranslation();
  // Inside another group (a list of skeleton cards), share its sweep.
  const parent = useContext(Sweep);
  const own = useRef(new Animated.Value(0)).current;
  const progress = parent || own;

  useEffect(() => {
    let loop = null;
    let gone = false;
    if (parent) {
      return undefined;
    }
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduce => {
        if (gone || reduce) {
          return;
        }
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(progress, {
              toValue: 1,
              duration: SWEEP_MS,
              easing: Easing.inOut(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.delay(REST_MS),
            Animated.timing(progress, {toValue: 0, duration: 0, useNativeDriver: true}),
          ]),
        );
        loop.start();
      });
    return () => {
      gone = true;
      loop?.stop();
    };
  }, [parent, progress]);

  if (parent) {
    return <View style={style}>{children}</View>;
  }

  return (
    <Sweep.Provider value={progress}>
      <View
        style={style}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('ALERT.LOADING')}>
        {children}
      </View>
    </Sweep.Provider>
  );
};

SkeletonGroup.propTypes = {
  children: PropTypes.node,
  style: PropTypes.any,
};

/** One shape. Rounded by default; `radius` for a square corner or a circle. */
export const Bone = ({width = '100%', height = 12, radius, deep, style}) => {
  const progress = useContext(Sweep);
  const {width: winW} = useWindowDimensions();
  const band = Math.max(120, winW * 0.45);

  return (
    <View
      style={[
        s.bone,
        {
          width,
          height,
          borderRadius: radius ?? Math.min(height / 2, 8),
          backgroundColor: deep ? C.boneDeep : C.bone,
        },
        style,
      ]}>
      {progress && (
        <Animated.View
          style={[
            s.band,
            {
              width: band,
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-band, winW],
                  }),
                },
              ],
            },
          ]}>
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.55)', 'rgba(255,255,255,0)']}
            start={{x: 0, y: 0.5}}
            end={{x: 1, y: 0.5}}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
    </View>
  );
};

Bone.propTypes = {
  width: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  height: PropTypes.number,
  radius: PropTypes.number,
  deep: PropTypes.bool,
  style: PropTypes.any,
};

/** Lines of text: full width, the last one short. */
export const BoneLines = ({count = 3, height = 12, gap = 9, last = '62%'}) => (
  <View style={{gap}}>
    {Array.from({length: count}, (_, i) => (
      <Bone key={i} height={height} width={i === count - 1 ? last : '100%'} />
    ))}
  </View>
);

BoneLines.propTypes = {
  count: PropTypes.number,
  height: PropTypes.number,
  gap: PropTypes.number,
  last: PropTypes.string,
};

/**
 * A shape for the older skeletons that were drawn with @rneui's Skeleton or
 * a plain grey box: same props (width, height, circle, style), the app's
 * look. Sizes may come in the style; its colour and opacity are ignored.
 */
export const Shape = ({width, height, circle, radius, style}) => {
  const {backgroundColor, opacity, ...rest} = StyleSheet.flatten(style) || {};
  const h = height ?? rest.height ?? 12;
  const w = width ?? rest.width ?? '100%';
  return (
    <Bone
      width={w}
      height={h}
      radius={circle ? (typeof h === 'number' ? h / 2 : 999) : radius ?? rest.borderRadius}
      style={rest}
    />
  );
};

Shape.propTypes = {
  width: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  height: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  circle: PropTypes.bool,
  radius: PropTypes.number,
  style: PropTypes.any,
};

// ─── Presets ──────────────────────────────────────────────────────────────────

/** The bus route card (RouteCard), at its own size: the type band, then the journey. */
export const RouteCardSkeleton = ({style}) => (
  <View style={[s.card, s.routeCard, style]}>
    <Bone height={26} radius={0} deep />
    <View style={s.routeInner}>
    <View style={s.routeTop}>
      <Bone width={63} height={63} radius={16} deep style={s.routeBus} />
      <View style={s.routeJourney}>
        <View style={s.routeTimes}>
          <Bone width={64} height={22} />
          <View style={s.routeTrack} />
          <Bone width={64} height={22} />
        </View>
        <View style={s.routeTimes}>
          <Bone width="38%" height={13} />
          <Bone width="34%" height={13} />
        </View>
      </View>
    </View>
    <View style={s.routeStats}>
      {[0, 1, 2].map(i => (
        <Bone key={i} height={46} radius={12} style={s.flex} />
      ))}
    </View>
    </View>
  </View>
);

RouteCardSkeleton.propTypes = {style: PropTypes.any};

/** A list of route cards. */
export const RouteListSkeleton = ({count = 5, cardStyle}) => (
  <SkeletonGroup>
    {Array.from({length: count}, (_, i) => (
      <RouteCardSkeleton key={i} style={cardStyle} />
    ))}
  </SkeletonGroup>
);

RouteListSkeleton.propTypes = {count: PropTypes.number, cardStyle: PropTypes.any};

/** A place page's photo, edge to edge. Its buttons are drawn by the page. */
export const PlaceHeroSkeleton = ({height}) => (
  <Bone height={height} radius={0} deep />
);

PlaceHeroSkeleton.propTypes = {height: PropTypes.number.isRequired};

/** A place page's sheet: kind, name, town, the action buttons, then text. */
export const PlaceBodySkeleton = () => (
  <View style={s.placeBody}>
    <View style={s.placeHead}>
      <Bone width={96} height={20} radius={10} />
      <Bone width="72%" height={26} />
      <Bone width="46%" height={14} />
    </View>
    <View style={s.placeActions}>
      {[0, 1, 2].map(i => (
        <Bone key={i} height={44} radius={13} style={s.flex} />
      ))}
    </View>
    <View style={s.placeSection}>
      <Bone width={120} height={16} />
      <BoneLines count={5} height={12} />
    </View>
    <View style={s.placeSection}>
      <Bone width={100} height={16} />
      <Bone height={150} radius={18} />
    </View>
  </View>
);

/**
 * A card with a picture beside its words: a saved trip, an event, a place or
 * a contact in a list. `round` for a person's or a contact's circle.
 */
export const MediaRowSkeleton = ({thumb = 96, thumbHeight, round, style}) => (
  <View style={[s.card, s.mediaRow, style]}>
    <Bone
      width={thumb}
      height={thumbHeight ?? thumb}
      radius={round ? thumb / 2 : 14}
      deep
    />
    <View style={s.mediaText}>
      <Bone width="78%" height={16} />
      <View style={s.mediaChips}>
        <Bone width={64} height={20} radius={10} />
        <Bone width={52} height={20} radius={10} />
      </View>
      <Bone width="56%" height={12} />
    </View>
  </View>
);

MediaRowSkeleton.propTypes = {
  thumb: PropTypes.number,
  thumbHeight: PropTypes.number,
  round: PropTypes.bool,
  style: PropTypes.any,
};

/** A list of MediaRowSkeleton cards, sweeping together. */
export const MediaListSkeleton = ({count = 4, style, cardStyle, ...row}) => (
  <SkeletonGroup style={style}>
    {Array.from({length: count}, (_, i) => (
      <MediaRowSkeleton key={i} style={cardStyle} {...row} />
    ))}
  </SkeletonGroup>
);

MediaListSkeleton.propTypes = {
  count: PropTypes.number,
  style: PropTypes.any,
  cardStyle: PropTypes.any,
};

/** Groups of choices: a short heading over a wrap of pills, per group. */
export const ChipsSkeleton = ({groups = 3, style}) => (
  <SkeletonGroup style={[s.chipGroups, style]}>
    {Array.from({length: groups}, (_, g) => (
      <View key={g} style={s.chipGroup}>
        <Bone width={g % 2 ? 140 : 180} height={18} />
        <View style={s.chipWrap}>
          {[92, 70, 110, 84, 64].map((w, i) => (
            <Bone key={i} width={w} height={36} radius={18} />
          ))}
        </View>
      </View>
    ))}
  </SkeletonGroup>
);

ChipsSkeleton.propTypes = {groups: PropTypes.number, style: PropTypes.any};

const s = StyleSheet.create({
  flex: {flex: 1},
  bone: {overflow: 'hidden'},
  band: {position: 'absolute', top: 0, bottom: 0, left: 0},

  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: C.line,
    padding: 12,
  },
  routeCard: {padding: 0, overflow: 'hidden'},
  routeInner: {padding: 12},
  routeTop: {flexDirection: 'row', alignItems: 'center', gap: 10},
  routeBus: {margin: 8.5},
  routeJourney: {flex: 1, minWidth: 0, gap: 9},
  routeTimes: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  routeTrack: {flex: 1, height: 3, borderRadius: 2, backgroundColor: C.bone},
  routeStats: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.rule,
  },

  mediaRow: {flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12},
  mediaText: {flex: 1, minWidth: 0, gap: 9},
  mediaChips: {flexDirection: 'row', gap: 6},
  chipGroups: {gap: 26},
  chipGroup: {gap: 12},
  chipWrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},

  placeBody: {paddingHorizontal: 20, paddingTop: 18, paddingBottom: 24, gap: 22},
  placeHead: {gap: 10},
  placeActions: {flexDirection: 'row', gap: 8},
  placeSection: {gap: 12},
});
