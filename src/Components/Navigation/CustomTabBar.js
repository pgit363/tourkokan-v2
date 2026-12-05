import React, {useState, useEffect} from 'react';
import {
  View,
  TouchableOpacity,
  Text,
  StyleSheet,
  Image,
  Keyboard,
  Platform,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useResponsive} from '../../Services/responsive';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';

const C = {
  oceanDeep: '#0D3D4A',
  oceanMid: '#1B6B7B',
  oceanFoam: '#B8E4EA',
  white: '#FFFFFF',
  cream: '#FAF7F0',
  textLight: '#78716C',
};

// Phone baseline sizes (scaled up on tablets via useResponsive).
const PILL_H = 64;
const FAB_SIZE = 64;
// How far FAB floats above the top of the pill
const FAB_LIFT = 8;
// Cap the pill width on large screens so the 5 tabs don't spread edge-to-edge.
const MAX_PILL_W = 560;

// Index 2 = Plan Trip AI (center FAB) — order: Home, Gallery, Plan Trip, Categories, Events.
// Each icon receives a resolved pixel `size` so the bar scales with the device.
// Labels are translation keys, resolved with t() at render so Marathi users
// see Marathi tab names.
const TAB_META = [
  {
    icon: size => (
      <Image
        source={require('../../Assets/Icons/tab/icons8-home-page-100.png')}
        style={{width: size, height: size}}
        resizeMode="contain"
      />
    ),
    labelKey: 'TAB.HOME',
  },
  {
    icon: size => (
      <Image
        source={require('../../Assets/Icons/tab/gallery.png')}
        style={{width: size, height: size}}
        resizeMode="contain"
      />
    ),
    labelKey: 'TAB.GALLERY',
  },
  {
    isFab: true,
    icon: size => (
      <Image
        source={require('../../Assets/Icons/tab/ai-badge.png')}
        style={{width: size, height: size}}
        resizeMode="contain"
      />
    ),
    labelKey: 'TAB.AI_TRIP',
    // Center FAB launches the TourKokan AI trip planner. TripWhere is a parent
    // stack screen, so navigate() bubbles up out of the tab navigator to reach it.
    target: STRING.SCREEN.TRIP_WHERE,
  },
  {
    icon: size => (
      <Image
        source={require('../../Assets/Icons/tab/catgory.png')}
        style={{width: size, height: size}}
        resizeMode="contain"
      />
    ),
    labelKey: 'TAB.CATEGORY',
  },
  {
    icon: size => (
      <Image
        source={require('../../Assets/Icons/tab/events.png')}
        style={{width: size, height: size}}
        resizeMode="contain"
      />
    ),
    labelKey: 'TAB.EVENTS',
  },
];

const CustomTabBar = ({state, navigation}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const {isTablet, ms} = useResponsive();
  const bottomPad = Math.max(insets.bottom, 10);
  const [keyboardShown, setKeyboardShown] = useState(false);

  // Responsive dimensions — phone values unchanged, scaled up on tablets.
  const pillH = isTablet ? ms(PILL_H) : PILL_H;
  const fabSize = isTablet ? ms(FAB_SIZE) : FAB_SIZE;
  const iconWrapSize = isTablet ? ms(44) : 44;
  const labelSize = isTablet ? ms(10) : 10;
  const fabImg = isTablet ? ms(42) : 42;
  const iconSize = focused =>
    isTablet ? (focused ? ms(30) : ms(26)) : focused ? 30 : 26;
  const ringSize = fabSize + 10;
  // The center slot now shows its label under the FAB, so the FAB has to sit
  // above that label rather than over it. Its bottom edge clears the label
  // line plus a small gap; on a phone that lifts it 20pt, on a tablet the
  // scaled sizes lift it proportionally. Never lower than the old FAB_LIFT.
  const labelLine = Math.ceil(labelSize * 1.5);
  const fabBottom =
    bottomPad +
    Math.max(
      FAB_LIFT,
      Math.round((pillH - iconWrapSize - labelLine) / 2) + labelLine + 2,
    );

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardShown) return null;

  return (
    <View
      style={[
        tb.outerContainer,
        {paddingBottom: bottomPad, height: Math.max(pillH + bottomPad, fabBottom + fabSize) + FAB_LIFT},
      ]}
      pointerEvents="box-none">

      {/* Floating pill */}
      <View
        style={[
          tb.pill,
          {height: pillH, borderRadius: pillH / 2},
          isTablet && {maxWidth: MAX_PILL_W, alignSelf: 'center'},
        ]}>
        {/* The hairline edge, on its own view — see tb.pill. */}
        <View
          pointerEvents="none"
          style={[tb.pillEdge, {borderRadius: pillH / 2}]}
        />
        {state.routes.map((route, index) => {
          const meta = TAB_META[index];
          const isFocused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          // Center FAB slot — the elevated icon floats above the pill, so here we
          // reserve its space and show the label in the bar, aligned with the others.
          if (meta?.isFab) {
            return (
              <View key={route.key} style={tb.fabSlot}>
                <View style={{width: iconWrapSize, height: iconWrapSize}} />
                <Text
                  style={[
                    tb.tabLabel,
                    {fontSize: labelSize},
                    isFocused && tb.tabLabelActive,
                  ]}>
                  {meta ? t(meta.labelKey) : null}
                </Text>
              </View>
            );
          }

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              activeOpacity={0.75}
              style={tb.tabItem}>
              <View style={[tb.iconWrap, {width: iconWrapSize, height: iconWrapSize}]}>
                {meta?.icon(iconSize(isFocused))}
              </View>
              <Text
                style={[
                  tb.tabLabel,
                  {fontSize: labelSize},
                  isFocused && tb.tabLabelActive,
                ]}>
                {meta ? t(meta.labelKey) : null}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Elevated FAB — absolutely centered, floats above pill */}
      {state.routes.map((route, index) => {
        const meta = TAB_META[index];
        if (!meta?.isFab) return null;
        const isFocused = state.index === index;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(meta.target || route.name);
          }
        };

        return (
          <TouchableOpacity
            key={route.key}
            onPress={onPress}
            activeOpacity={0.85}
            style={[
              tb.fab,
              {width: fabSize, height: fabSize, borderRadius: fabSize / 2},
              {bottom: fabBottom},
            ]}>
            {/* Teal foam ring, on its own view — see tb.fab. */}
            <View
              pointerEvents="none"
              style={[
                tb.fabEdge,
                {borderRadius: fabSize / 2},
                isFocused && tb.fabEdgeActive,
              ]}
            />
            {/* Trip planner badge */}
            {meta.icon(fabImg)}
            {/* Active ring */}
            {isFocused && (
              <View
                style={[
                  tb.fabActiveRing,
                  {width: ringSize, height: ringSize, borderRadius: ringSize / 2},
                ]}
              />
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const tb = StyleSheet.create({
  outerContainer: {
    position: 'absolute',
    bottom: 0,
    left: 16,
    right: 16,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  // Pill
  //
  // The shadow is iOS only. On Android, `elevation` on this pill drew a
  // hard-edged grey rectangle under it, running to the bottom of the screen,
  // which read as a second, square outline around the dock — changing the
  // corner radius did not help. So on Android the pill floats on its edge
  // alone, drawn a little stronger there to hold it apart from white cards.
  //
  // The edge is a child view rather than a border here: a border on the same
  // view as a shadow is what put the square halo behind the round FAB (see
  // tb.fab). The background is opaque so nothing behind shows through.
  pill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.white,
    paddingHorizontal: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#0D3D4A',
        shadowOffset: {width: 0, height: 10},
        shadowOpacity: 0.16,
        shadowRadius: 24,
      },
      android: {},
    }),
  },
  pillEdge: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderColor: Platform.select({
      ios: 'rgba(27,107,123,0.12)',
      android: 'rgba(27,107,123,0.2)',
    }),
  },

  // Empty center slot (keeps pill items evenly distributed)
  fabSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Regular tab items
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontWeight: '500',
    color: C.textLight,
    marginTop: 0,
  },
  tabLabelActive: {
    color: C.oceanMid,
    fontWeight: '700',
  },

  // Floating FAB (center)
  //
  // It keeps its shadow on Android — on a circle `elevation` draws a soft,
  // round shadow — but not a border: a border on the same view as the shadow
  // put a square halo behind the round button. The ring is fabEdge instead.
  fab: {
    position: 'absolute',
    // bottom is passed inline (bottomPad + FAB_LIFT) so it tracks safe area insets
    alignSelf: 'center',
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
    // Shadow
    shadowColor: C.oceanDeep,
    shadowOffset: {width: 0, height: 6},
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 22,
  },
  // The FAB's teal foam ring — a child view, for the reason given at tb.fab.
  fabEdge: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 3,
    borderColor: 'rgba(27,107,123,0.25)',
  },
  fabEdgeActive: {
    borderColor: C.oceanMid,
  },
  fabActiveRing: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: 'rgba(27,107,123,0.25)',
  },
});

export default CustomTabBar;
