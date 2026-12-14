/**
 * SharePlaceCTA — the Home card for the "Share your place" campaign: a bold
 * green card asking everyone for the public places only locals know — a wadi,
 * a viewpoint, a bus stop — what sharing one earns, and a real button.
 *
 * The points are the server's (`community/options`), asked once for a
 * signed-in account and read from the store after that. Until they are
 * known the card says "earn points" without a number, rather than print one
 * an admin may since have changed. Guests see the card too: the share screen
 * asks them to sign in.
 */
import React, {useEffect, useRef} from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {isGuestUser} from '../Common/GuestGateModal';
import {useCommunityOptions} from '../../Services/community';
import {pointsFor} from '../../Services/communityPlace';

const C = {
  forest: '#2E5C3A',
  forestDeep: '#16301F',
  sand: '#F2C46B',
  white: '#FFFFFF',
  soft: 'rgba(255,255,255,0.78)',
  faint: 'rgba(255,255,255,0.07)',
};

const SharePlaceCTA = ({navigation}) => {
  const {t} = useTranslation();
  const {options, load} = useCommunityOptions();
  const points = pointsFor(options, 'place_contributed');
  const asked = useRef(false);

  // Once per mount of Home, and only while the store has none: signing in
  // from a guest session remounts Home, so the new account asks again.
  useEffect(() => {
    if (asked.current || options) {
      return;
    }
    asked.current = true;
    isGuestUser()
      .then(guest => {
        if (!guest) {
          load(null, navigation);
        }
      })
      .catch(() => {});
  }, [load, options, navigation]);

  const open = () => navigation.navigate(STRING.SCREEN.SHARE_PLACE);

  return (
    <View style={s.wrap}>
      <TouchableOpacity activeOpacity={0.9} onPress={open} accessibilityRole="button">
        <LinearGradient
          colors={[C.forest, C.forestDeep]}
          start={{x: 0, y: 0}}
          end={{x: 1, y: 1}}
          style={s.card}>
          {/* A big faint pin behind the words: the card is about a place. */}
          <Ionicons name="location" size={190} color={C.faint} style={s.watermark} />

          <View style={s.top}>
            <Text style={s.kicker}>{t('COMMUNITY.CTA_KICKER')}</Text>
            {!!points && (
              <View style={s.points}>
                <Ionicons name="star" size={12} color={C.forestDeep} />
                <Text style={s.pointsText}>{t('COMMUNITY.CTA_TAG', {count: points})}</Text>
              </View>
            )}
          </View>

          <Text style={s.title}>{t('COMMUNITY.CTA_TITLE')}</Text>
          <Text style={s.desc}>
            {points
              ? t('COMMUNITY.CTA_DESC', {count: points})
              : t('COMMUNITY.CTA_DESC_NO_POINTS')}
          </Text>

          <View style={s.button}>
            <Ionicons name="add-circle" size={18} color={C.forest} />
            <Text style={s.buttonText}>{t('COMMUNITY.CTA_ACTION')}</Text>
            <Ionicons name="arrow-forward" size={16} color={C.forest} />
          </View>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
};

const s = StyleSheet.create({
  wrap: {paddingHorizontal: 20, marginTop: 18},
  card: {
    borderRadius: 24,
    overflow: 'hidden',
    paddingTop: 18,
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 8,
  },
  watermark: {position: 'absolute', right: -36, bottom: -40},
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: C.sand,
  },
  points: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    backgroundColor: C.sand,
  },
  pointsText: {fontSize: 12, fontWeight: '800', color: C.forestDeep},
  title: {fontSize: 20, lineHeight: 26, fontWeight: '800', color: C.white},
  desc: {fontSize: 14, lineHeight: 20, color: C.soft, maxWidth: 520},
  button: {
    marginTop: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 23,
    backgroundColor: C.white,
  },
  buttonText: {fontSize: 15, fontWeight: '700', color: C.forest},
});

export default SharePlaceCTA;
