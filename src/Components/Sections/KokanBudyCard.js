/**
 * KokanBudyCard — the home screen's way into Kokan Budy, under the Get around
 * tiles: "Can't speak Marathi? Ask Kokan Budy". Opens on the translator (or the
 * ready phrases where there is no translator). Kokan Budy works with no
 * connection, so the card never asks to go online.
 */
import React from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import Svg, {Path, Text as SvgText} from 'react-native-svg';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import STRING from '../../Services/Constants/STRINGS';
import {useResponsive} from '../../Services/responsive';

// Kokan Budy's mark: a speech bubble holding अ and A, read as "translate".
// The letters are part of the drawing, not text to translate.
export const BudyGlyph = ({size = 30, color = '#14232B'}) => (
  <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
    <Path
      d="M5 4.5h18a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5h-8l-5.5 4.5v-4.5H5A2.5 2.5 0 0 1 2.5 17V7A2.5 2.5 0 0 1 5 4.5z"
      stroke={color}
      strokeWidth={2}
      strokeLinejoin="round"
    />
    <SvgText x="9.4" y="15.4" textAnchor="middle" fontSize="9.5" fontWeight="700" fill={color}>
      अ
    </SvgText>
    <SvgText x="18.6" y="15.4" textAnchor="middle" fontSize="9" fontWeight="700" fill={color}>
      A
    </SvgText>
  </Svg>
);

BudyGlyph.propTypes = {
  size: PropTypes.number,
  color: PropTypes.string,
};

const KokanBudyCard = ({navigation}) => {
  const {t} = useTranslation();
  const {isTablet} = useResponsive();
  // Always English, whatever the app's language: the card speaks to the
  // visitor who can't read Marathi, not to the Marathi reader holding the phone.
  const title = t('HOME.BUDY_TITLE', {lng: 'en'});
  const sub = t('HOME.BUDY_SUB', {lng: 'en'});
  return (
    <TouchableOpacity
      style={s.card}
      onPress={() => navigation.navigate(STRING.SCREEN.PHRASEBOOK)}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${title} ${sub}`}>
      <View style={s.icon}>
        <BudyGlyph size={30} />
      </View>
      <View style={s.text}>
        <Text style={[s.title, isTablet && s.titleTablet]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[s.sub, isTablet && s.subTablet]} numberOfLines={2}>
          {sub}
        </Text>
      </View>
      <Ionicons name="arrow-forward" size={22} color="#1B6B7B" />
    </TouchableOpacity>
  );
};

KokanBudyCard.propTypes = {
  navigation: PropTypes.object.isRequired,
};

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: 20,
    marginTop: 18,
    minHeight: 76,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9E2D3',
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#F4B73F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {flex: 1},
  title: {fontSize: 16, fontWeight: '800', color: '#1C1917'},
  sub: {fontSize: 13, color: '#5F5A52', marginTop: 2},
  titleTablet: {fontSize: 18},
  subTablet: {fontSize: 14},
});

export default KokanBudyCard;
