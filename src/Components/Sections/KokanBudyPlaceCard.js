/**
 * KokanBudyPlaceCard — on a town or attraction page, under About: "Going to
 * Devgad?" with three ready questions that already name the place. A question
 * opens Kokan Budy's fill-in card with the place filled; the card itself opens
 * the ready phrases for getting there.
 *
 * Always English, like the home card: it speaks to the visitor who can't read
 * Marathi, not to the Marathi reader holding the phone. The place's name is the
 * one the API sends, so on a Marathi app the town shows in Marathi.
 */
import React, {useEffect, useState} from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import STRING from '../../Services/Constants/STRINGS';
import {useResponsive} from '../../Services/responsive';
import {phraseById, renderPhrase} from '../../Services/phrasebook/phrases';
import {getDialect} from '../../Services/phrasebook/history';
import {BudyGlyph} from './KokanBudyCard';

// Getting there: by bus, by rickshaw, and how far it is.
export const PLACE_QUESTIONS = ['bus_which', 'auto_go', 'dir_far'];

const KokanBudyPlaceCard = ({navigation, place, gutter = 16}) => {
  const {t} = useTranslation();
  const {isTablet} = useResponsive();
  const [dialect, setDialect] = useState('mr');
  useEffect(() => {
    getDialect().then(d => d && setDialect(d)).catch(() => {});
  }, []);

  const name = place?.en || place?.mr || '';
  if (!name) {return null;}
  const en = key => t(key, {lng: 'en', place: name});
  const questions = PLACE_QUESTIONS.map(phraseById).filter(Boolean);

  return (
    <View style={[s.card, {marginHorizontal: gutter}]}>
      <TouchableOpacity
        style={s.head}
        onPress={() => navigation.navigate(STRING.SCREEN.PHRASEBOOK, {cat: 'directions', place})}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`${en('PHRASEBOOK.PLACE_CARD_TITLE')} ${en('PHRASEBOOK.PLACE_CARD_SUB')}`}>
        <View style={s.icon}>
          <BudyGlyph size={28} />
        </View>
        <View style={s.text}>
          <Text style={[s.title, isTablet && s.titleTablet]} numberOfLines={2}>
            {en('PHRASEBOOK.PLACE_CARD_TITLE')}
          </Text>
          <Text style={[s.sub, isTablet && s.subTablet]} numberOfLines={2}>
            {en('PHRASEBOOK.PLACE_CARD_SUB')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#14232B" />
      </TouchableOpacity>
      <View style={s.chips}>
        {questions.map(p => {
          const line = renderPhrase(p, dialect, {place}).en;
          return (
            <TouchableOpacity
              key={p.id}
              style={s.chip}
              onPress={() =>
                navigation.navigate(STRING.SCREEN.PHRASE_CHECK, {phraseId: p.id, dialect, place})
              }
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={line}>
              <Text style={[s.chipText, isTablet && s.chipTextTablet]}>{line}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

KokanBudyPlaceCard.propTypes = {
  navigation: PropTypes.object.isRequired,
  place: PropTypes.shape({en: PropTypes.string, mr: PropTypes.string}),
  gutter: PropTypes.number,
};

const s = StyleSheet.create({
  card: {
    marginTop: 14,
    padding: 14,
    gap: 12,
    borderRadius: 16,
    backgroundColor: '#FDF1D6',
    borderWidth: 1,
    borderColor: '#EBD9AE',
  },
  head: {flexDirection: 'row', alignItems: 'center', gap: 12},
  icon: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#F4B73F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {flex: 1, gap: 2},
  title: {fontSize: 16, fontWeight: '700', color: '#14232B'},
  titleTablet: {fontSize: 18},
  sub: {fontSize: 12.5, color: '#5B6670', lineHeight: 17},
  subTablet: {fontSize: 14, lineHeight: 19},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBD9AE',
  },
  chipText: {fontSize: 13.5, fontWeight: '500', color: '#14232B'},
  chipTextTablet: {fontSize: 15},
});

export default KokanBudyPlaceCard;
