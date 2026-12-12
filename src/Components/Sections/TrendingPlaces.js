/**
 * TrendingPlaces — "Trending in Sindhudurg" on the home screen: a chip for
 * each kind of place the landing response has (beaches, forts, temples,
 * waterfalls, dams, gardens) and a row of its places.
 *
 * The places come with the landing page (`trending`, keyed by category code),
 * so switching chips asks nothing. Most have no photo yet; those show the
 * category's own art, as every other list in the app does.
 */
import React, {useMemo, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {AWS_URL} from '@env';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import CachedImage from '../Customs/CachedImage';
import CategoryArt from '../Common/CategoryArt';
import STRING from '../../Services/Constants/STRINGS';
import {navigateTo} from '../../Services/CommonMethods';
import {useResponsive} from '../../Services/responsive';

/** The landing keys shown, in order, with their category code and labels. */
const KINDS = [
  {
    key: 'beaches',
    code: 'beach',
    chip: 'HOME.BEACHES',
    kind: 'HOME.KIND_BEACH',
  },
  {key: 'forts', code: 'fort', chip: 'HOME.FORTS', kind: 'HOME.KIND_FORT'},
  {
    key: 'temples',
    code: 'temple',
    chip: 'HOME.TEMPLES',
    kind: 'HOME.KIND_TEMPLE',
  },
  {
    key: 'waterfalls',
    code: 'waterfall',
    chip: 'HOME.WATERFALLS',
    kind: 'HOME.KIND_WATERFALL',
  },
  {key: 'dams', code: 'dams', chip: 'HOME.DAMS', kind: 'HOME.KIND_DAM'},
  {
    key: 'garden_parks',
    code: 'garden_park',
    chip: 'HOME.GARDENS',
    kind: 'HOME.KIND_GARDEN',
  },
];

const photoOf = item => {
  const path = item?.image || item?.gallery?.[0]?.path;
  return path ? `${AWS_URL}${path}` : null;
};

const PlaceCard = ({item, kind, width, onPress}) => {
  const {t} = useTranslation();
  const uri = photoOf(item);
  return (
    <TouchableOpacity
      style={[s.card, {width}]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button">
      <View style={s.art}>
        {uri ? (
          <CachedImage source={{uri}} style={s.fill} resizeMode="cover" />
        ) : (
          <CategoryArt categories={[{code: kind.code}]} style={s.fill} />
        )}
        <View style={s.kind}>
          <Text style={s.kindText}>{t(kind.kind)}</Text>
        </View>
      </View>
      <View style={s.body}>
        <Text style={s.name} numberOfLines={1}>
          {item.name}
        </Text>
        {!!item.tag_line && (
          <Text style={s.tag} numberOfLines={2}>
            {item.tag_line}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
};

PlaceCard.propTypes = {
  item: PropTypes.object.isRequired,
  kind: PropTypes.object.isRequired,
  width: PropTypes.number.isRequired,
  onPress: PropTypes.func.isRequired,
};

const TrendingPlaces = ({trending, place, navigation}) => {
  const {t} = useTranslation();
  const {isTablet} = useResponsive();
  const kinds = useMemo(
    () => KINDS.filter(k => (trending?.[k.key] || []).length > 0),
    [trending],
  );
  const [picked, setPicked] = useState(null);
  const active = kinds.find(k => k.key === picked) || kinds[0];

  if (!active) {
    return null;
  }

  const places = trending[active.key] || [];
  const cardWidth = isTablet ? 280 : 236;

  return (
    <View style={s.section}>
      <View style={s.head}>
        <Text style={s.title}>{t('HOME.TRENDING_IN', {place})}</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate(t('SCREEN.CATEGORIES'))}
          hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
          accessibilityRole="button">
          <Text style={s.link}>{t('HOME.SEE_ALL')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.chips}>
        {kinds.map(k => {
          const on = k.key === active.key;
          return (
            <TouchableOpacity
              key={k.key}
              style={[s.chip, on && s.chipOn]}
              onPress={() => setPicked(k.key)}
              accessibilityRole="tab"
              accessibilityState={{selected: on}}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{t(k.chip)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.cards}>
        {places.map(item => (
          <PlaceCard
            key={item.id}
            item={item}
            kind={active}
            width={cardWidth}
            onPress={() =>
              navigateTo(navigation, STRING.SCREEN.SITE_DETAIL, {city: item})
            }
          />
        ))}
      </ScrollView>
    </View>
  );
};

TrendingPlaces.propTypes = {
  trending: PropTypes.object,
  /** The town picked in the header, or Sindhudurg. */
  place: PropTypes.string.isRequired,
  navigation: PropTypes.object.isRequired,
};

const s = StyleSheet.create({
  section: {marginTop: 26},
  head: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {fontSize: 19, fontWeight: '800', color: '#1C1917'},
  link: {fontSize: 14, fontWeight: '600', color: '#1B6B7B'},
  chips: {paddingHorizontal: 20, gap: 8, marginBottom: 14},
  chip: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E7E2D8',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  chipOn: {backgroundColor: '#0D3D4A', borderColor: '#0D3D4A'},
  chipText: {fontSize: 14, fontWeight: '600', color: '#44403C'},
  chipTextOn: {color: '#FFFFFF'},
  cards: {paddingHorizontal: 20, gap: 12},
  card: {
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E2D8',
    overflow: 'hidden',
  },
  art: {height: 128},
  fill: {width: '100%', height: '100%'},
  kind: {
    position: 'absolute',
    left: 10,
    top: 10,
    height: 24,
    paddingHorizontal: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.92)',
    justifyContent: 'center',
  },
  kindText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#1C1917',
  },
  body: {paddingTop: 12, paddingHorizontal: 14, paddingBottom: 14, gap: 5},
  name: {fontSize: 16, fontWeight: '700', color: '#1C1917'},
  tag: {fontSize: 13, lineHeight: 18, color: '#57534E', minHeight: 36},
});

export default TrendingPlaces;
