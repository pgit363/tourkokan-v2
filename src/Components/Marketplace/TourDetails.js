/**
 * TourDetails — the body of a tour package's detail page.
 *
 * A tour is chosen on different things than a room: how long it is, when it leaves,
 * what happens each day, and what the price does and does not cover. The generic
 * key/value grid flattened all of that into one comma-joined line per field, so a tour
 * gets its own layout here. Every section is data-gated: a field the operator left
 * empty simply has no section.
 *
 * Labels come from the category's attribute_schema (productDetail returns it), so a
 * field added in the admin panel still shows, in the "More details" grid at the end.
 */
import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {SectionHead, Block, BlockText, BookingBox, FactsGrid} from '../Detail/DetailKit';
import {asLines, optionLabel} from './SchemaField';
import {tint} from '../../Services/categoryTheme';
import {C} from './theme';

/** The keys this layout places itself; anything else falls through to "More details". */
const PLACED = [
  'days', 'nights', 'start_point', 'pickup_points', 'departs', 'min_group_size',
  'group_size', 'includes', 'itinerary', 'inclusions', 'exclusions', 'languages',
  'difficulty', 'things_to_carry', 'cancellation_policy',
];

const isEmpty = v => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/** "1 Oct" in the reader's language. Dates arrive as "2026-10-01 00:00:00". */
const shortDate = (value, lang) => {
  if (!value) return null;
  const d = new Date(String(value).slice(0, 10) + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString(lang === 'mr' ? 'mr-IN' : 'en-IN', {day: 'numeric', month: 'short', year: 'numeric'});
};

export const tourDuration = (attrs, t) => {
  const days = Number(attrs?.days);
  if (!days) return null;
  const nights = attrs?.nights != null && attrs.nights !== '' ? Number(attrs.nights) : null;
  if (days === 1 && !nights) return t('MARKETPLACE.TOUR_DAY_TRIP');
  return nights != null
    ? t('MARKETPLACE.TOUR_DAYS_NIGHTS', {days, nights})
    : t('MARKETPLACE.TOUR_DAYS_ONLY', {days});
};

const Bullets = ({m, items, icon, color}) => (
  <View style={s.bullets}>
    {items.map((line, i) => (
      <View key={i} style={s.bulletRow}>
        <Ionicons name={icon} size={m.ms(15)} color={color} style={s.bulletIc} />
        <Text style={[s.bulletTxt, {fontSize: m.ms(13)}]}>{line}</Text>
      </View>
    ))}
  </View>
);

// `part` lets the screen place the key facts under the price, where a room shows its
// check-in box, and the rest after the description and price tiers.
const TourDetails = ({m, theme, product, schema = {}, attrs = {}, part = 'all'}) => {
  const {t, i18n} = useTranslation();
  const lang = i18n.language;
  const label = key =>
    (lang === 'mr' && schema[key]?.mr_label) || schema[key]?.label || key.replace(/_/g, ' ');
  // a choice ("Saturday", "Transport") in the reader's language
  const choice = (key, value) => optionLabel(schema[key], value, lang);
  const choices = key => [].concat(attrs[key] || []).map(v => choice(key, v)).join(', ');

  // ── the key facts, in the booking box ────────────────────────────────────────
  const facts = [];
  const duration = tourDuration(attrs, t);
  if (duration) facts.push({k: t('MARKETPLACE.TOUR_DURATION'), v: duration});

  const min = attrs.min_group_size;
  const max = attrs.group_size;
  if (!isEmpty(min) || !isEmpty(max)) {
    facts.push({
      k: t('MARKETPLACE.TOUR_GROUP'),
      v: !isEmpty(min) && !isEmpty(max)
        ? t('MARKETPLACE.TOUR_GROUP_RANGE', {min, max})
        : !isEmpty(max)
        ? t('MARKETPLACE.TOUR_GROUP_MAX', {max})
        : t('MARKETPLACE.TOUR_GROUP_MIN', {min}),
    });
  }
  if (!isEmpty(attrs.departs)) {
    facts.push({k: t('MARKETPLACE.TOUR_DEPARTS'), v: choices('departs')});
  }
  if (!isEmpty(attrs.difficulty)) {
    facts.push({k: t('MARKETPLACE.TOUR_DIFFICULTY'), v: choice('difficulty', attrs.difficulty)});
  }

  const from = shortDate(product?.available_from, lang);
  const to = shortDate(product?.available_to, lang);
  const season = from && to
    ? t('MARKETPLACE.TOUR_SEASON', {from, to})
    : from
    ? t('MARKETPLACE.TOUR_SEASON_FROM', {from})
    : to
    ? t('MARKETPLACE.TOUR_SEASON_TO', {to})
    : null;

  const itinerary = asLines(attrs.itinerary);
  const includes = [].concat(attrs.includes || []);
  const inclusions = asLines(attrs.inclusions);
  const exclusions = asLines(attrs.exclusions);
  const pickups = asLines(attrs.pickup_points);
  const carry = asLines(attrs.things_to_carry);
  const languages = [].concat(attrs.languages || []);

  // fields the admin added to the schema after this layout was written
  const extra = Object.keys(schema)
    .filter(k => !PLACED.includes(k) && !isEmpty(attrs[k]))
    .map(k => ({
      k: label(k),
      v: Array.isArray(attrs[k])
        ? choices(k)
        : typeof attrs[k] === 'boolean'
        ? t(attrs[k] ? 'MARKETPLACE.YES' : 'MARKETPLACE.NO')
        : choice(k, attrs[k]),
    }));

  const showFacts = part !== 'body';
  const showBody = part !== 'facts';

  if (!showBody) {
    return (
      <View>
        {facts.length > 0 && (
          <View style={s.gap12}>
            <BookingBox m={m} items={facts.slice(0, 4)} />
          </View>
        )}
        {!!season && (
          <View style={[s.season, {marginHorizontal: m.gutter, backgroundColor: tint(theme.accent, 0.08)}]}>
            <Ionicons name="calendar-outline" size={m.ms(14)} color={theme.accent} />
            <Text style={[s.seasonTxt, {color: theme.accent, fontSize: m.ms(12.5)}]}>{season}</Text>
          </View>
        )}
      </View>
    );
  }

  return (
    <View>
      {showFacts && facts.length > 0 && (
        <View style={s.gap12}>
          <BookingBox m={m} items={facts.slice(0, 4)} />
        </View>
      )}

      {showFacts && !!season && (
        <View style={[s.season, {marginHorizontal: m.gutter, backgroundColor: tint(theme.accent, 0.08)}]}>
          <Ionicons name="calendar-outline" size={m.ms(14)} color={theme.accent} />
          <Text style={[s.seasonTxt, {color: theme.accent, fontSize: m.ms(12.5)}]}>{season}</Text>
        </View>
      )}

      {itinerary.length > 0 && (
        <>
          <SectionHead m={m} theme={theme} title={label('itinerary') || t('MARKETPLACE.TOUR_ITINERARY')} />
          <View style={[s.timeline, {marginHorizontal: m.gutter}]}>
            {itinerary.map((line, i) => (
              <View key={i} style={s.tlRow}>
                <View style={s.tlRail}>
                  <View style={[s.tlDot, {backgroundColor: theme.accent}]}>
                    <Text style={s.tlNo}>{i + 1}</Text>
                  </View>
                  {i < itinerary.length - 1 && <View style={[s.tlLine, {backgroundColor: tint(theme.accent, 0.25)}]} />}
                </View>
                <Text style={[s.tlTxt, {fontSize: m.ms(13)}]}>{line}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {(includes.length > 0 || inclusions.length > 0) && (
        <>
          <SectionHead m={m} theme={theme} title={t('MARKETPLACE.TOUR_INCLUDED')} />
          <View style={{marginHorizontal: m.gutter}}>
            {includes.length > 0 && (
              <View style={s.chips}>
                {includes.map(x => (
                  <View key={x} style={[s.chip, {borderColor: tint(theme.accent, 0.35), backgroundColor: tint(theme.accent, 0.06)}]}>
                    <Text style={[s.chipTxt, {color: theme.accent}]}>✓ {choice('includes', x)}</Text>
                  </View>
                ))}
              </View>
            )}
            {inclusions.length > 0 && <Bullets m={m} items={inclusions} icon="checkmark-circle" color={C.forestMid || '#2E5C3A'} />}
          </View>
        </>
      )}

      {exclusions.length > 0 && (
        <>
          <SectionHead m={m} theme={theme} title={t('MARKETPLACE.TOUR_EXCLUDED')} />
          <View style={{marginHorizontal: m.gutter}}>
            <Bullets m={m} items={exclusions} icon="close-circle" color="#B23A2E" />
          </View>
        </>
      )}

      {(!isEmpty(attrs.start_point) || pickups.length > 0) && (
        <>
          <SectionHead m={m} theme={theme} title={t('MARKETPLACE.TOUR_PICKUP')} />
          <Block m={m}>
            {!isEmpty(attrs.start_point) && (
              <BlockText m={m}>{t('MARKETPLACE.TOUR_STARTS_FROM', {place: attrs.start_point})}</BlockText>
            )}
            {pickups.length > 0 && <Bullets m={m} items={pickups} icon="location-outline" color={theme.accent} />}
          </Block>
        </>
      )}

      {languages.length > 0 && (
        <>
          <SectionHead m={m} theme={theme} title={t('MARKETPLACE.TOUR_LANGUAGES')} />
          <View style={[s.chips, {marginHorizontal: m.gutter}]}>
            {languages.map(x => (
              <View key={x} style={[s.chip, {borderColor: C.line, backgroundColor: '#fff'}]}>
                <Text style={[s.chipTxt, {color: C.textMid}]}>{choice('languages', x)}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {carry.length > 0 && (
        <>
          <SectionHead m={m} theme={theme} title={t('MARKETPLACE.TOUR_CARRY')} />
          <View style={{marginHorizontal: m.gutter}}>
            <Bullets m={m} items={carry} icon="bag-handle-outline" color={theme.accent} />
          </View>
        </>
      )}

      {!isEmpty(attrs.cancellation_policy) && (
        <>
          <SectionHead m={m} theme={theme} title={t('MARKETPLACE.TOUR_CANCELLATION')} />
          <Block m={m}>
            <BlockText m={m}>{attrs.cancellation_policy}</BlockText>
          </Block>
        </>
      )}

      {extra.length > 0 && (
        <>
          <SectionHead m={m} theme={theme} title={t('MARKETPLACE.DETAILS')} />
          <FactsGrid m={m} theme={theme} items={extra} />
        </>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  gap12: {marginTop: 12},
  season: {flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10},
  seasonTxt: {fontWeight: '700'},
  timeline: {marginTop: 2},
  tlRow: {flexDirection: 'row', alignItems: 'stretch'},
  tlRail: {width: 30, alignItems: 'center'},
  tlDot: {width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1},
  tlNo: {color: '#fff', fontSize: 11, fontWeight: '800'},
  tlLine: {width: 2, flex: 1, marginVertical: 3},
  tlTxt: {flex: 1, color: C.textDark, lineHeight: 20, paddingBottom: 14, paddingLeft: 6},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8},
  chip: {paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1},
  chipTxt: {fontSize: 12, fontWeight: '700'},
  bullets: {gap: 7, marginTop: 2},
  bulletRow: {flexDirection: 'row', alignItems: 'flex-start'},
  bulletIc: {marginTop: 2, marginRight: 8},
  bulletTxt: {flex: 1, color: C.textDark, lineHeight: 19},
});

export default TourDetails;
