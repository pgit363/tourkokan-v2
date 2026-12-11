/**
 * The pieces of the plan screen's edit mode: a row per stop, and the sheets
 * it opens — what to do with a stop, its times, and a place to add.
 *
 * They only show and report. The draft and every rule about it live in
 * Services/tripEdit.js, and the plan screen applies what these report.
 *
 * Up and down arrows rather than drag, as on the arrange step before a plan
 * is made (TripArrangeScreen): the same habit in both places, and arrows
 * cannot break on this app's architecture.
 */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Customs/Text';
import {C} from '../Marketplace/theme';
import {formatClock} from '../../Services/CommonMethods';
import {categoryNames} from '../../Services/trip';
import {LAST_MINUTE, toClock} from '../../Services/tripEdit';

/** The place's name in the reader's language. */
export const placeName = (site, language) =>
  (language === 'mr' && site?.mr_name) || site?.name || '—';

/** Removing is the one action that loses something: the theme's rejected red. */
const DANGER = '#B23A2E';

const clock = (minutes, t) =>
  minutes == null ? '—' : formatClock(toClock(minutes), t);

// ── A stop, in edit mode ────────────────────────────────────────────────────

export const EditStopRow = ({
  stop,
  index,
  canUp,
  canDown,
  onUp,
  onDown,
  onTimes,
  onMore,
}) => {
  const {t, i18n} = useTranslation();
  const name = placeName(stop.site, i18n.language);
  const when = stop.stay
    ? t('TRIP.EDIT_CHECK_IN_AT', {time: clock(stop.arrive, t)})
    : `${clock(stop.arrive, t)} – ${clock(stop.depart, t)}`;

  return (
    <View style={s.row}>
      <View style={[s.badge, stop.stay && s.badgeStay]}>
        {stop.stay ? (
          <Ionicons name="bed-outline" size={15} color={C.white} />
        ) : (
          <GlobalText text={String(index + 1)} style={s.badgeTxt} />
        )}
      </View>

      <View style={s.rowBody}>
        <GlobalText text={name} style={s.rowName} numberOfLines={2} />
        <TouchableOpacity
          style={s.timeChip}
          onPress={onTimes}
          accessibilityRole="button"
          accessibilityLabel={t('TRIP.EDIT_TIMES_FOR', {place: name})}
          hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
          <Ionicons name="time-outline" size={13} color={C.oceanMid} />
          <GlobalText text={when} style={s.timeChipTxt} />
          <Ionicons name="pencil" size={11} color={C.oceanMid} />
        </TouchableOpacity>
      </View>

      {!stop.stay && (
        <View style={s.moves}>
          <TouchableOpacity
            style={[s.move, !canUp && s.moveOff]}
            disabled={!canUp}
            onPress={onUp}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.STEP3_UP', {place: name})}>
            <Ionicons
              name="chevron-up"
              size={18}
              color={canUp ? C.oceanMid : C.textLight}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.move, !canDown && s.moveOff]}
            disabled={!canDown}
            onPress={onDown}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.STEP3_DOWN', {place: name})}>
            <Ionicons
              name="chevron-down"
              size={18}
              color={canDown ? C.oceanMid : C.textLight}
            />
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity
        style={s.more}
        onPress={onMore}
        accessibilityRole="button"
        accessibilityLabel={t('TRIP.EDIT_MORE_FOR', {place: name})}
        hitSlop={{top: 8, bottom: 8, left: 4, right: 8}}>
        <Ionicons name="ellipsis-vertical" size={18} color={C.textMid} />
      </TouchableOpacity>
    </View>
  );
};

EditStopRow.propTypes = {
  stop: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired,
  canUp: PropTypes.bool,
  canDown: PropTypes.bool,
  onUp: PropTypes.func.isRequired,
  onDown: PropTypes.func.isRequired,
  onTimes: PropTypes.func.isRequired,
  onMore: PropTypes.func.isRequired,
};

// ── A sheet from the bottom ─────────────────────────────────────────────────

/**
 * The last value that was not null. A sheet closes by its stop going null,
 * and without this its content vanished before the slide down had finished.
 */
const useLast = value => {
  const last = useRef(value);
  if (value != null) {
    last.current = value;
  }
  return last.current;
};

const Sheet = ({visible, title, onClose, children}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      // Under both system bars, so the sheet reaches the bottom edge: without
      // the navigation bar the plan's own buttons showed through beneath it.
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <View style={s.sheetWrap}>
        <Pressable
          style={s.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('TRIP.EDIT_CLOSE')}
        />
        <View style={[s.sheet, {paddingBottom: insets.bottom + 16}]}>
          <View style={s.grabber} />
          {!!title && (
            <GlobalText text={title} style={s.sheetTitle} numberOfLines={2} />
          )}
          {children}
        </View>
      </View>
    </Modal>
  );
};

Sheet.propTypes = {
  visible: PropTypes.bool,
  title: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  children: PropTypes.node,
};

const SheetOption = ({icon, label, hint, danger, disabled, onPress}) => (
  <TouchableOpacity
    style={[s.option, disabled && s.optionOff]}
    disabled={disabled}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityState={{disabled: !!disabled}}>
    <Ionicons name={icon} size={19} color={danger ? DANGER : C.oceanMid} />
    <View style={s.optionBody}>
      <GlobalText
        text={label}
        style={[s.optionTxt, danger && s.optionDanger]}
      />
      {!!hint && <GlobalText text={hint} style={s.optionHint} />}
    </View>
  </TouchableOpacity>
);

SheetOption.propTypes = {
  icon: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  hint: PropTypes.string,
  danger: PropTypes.bool,
  disabled: PropTypes.bool,
  onPress: PropTypes.func.isRequired,
};

/**
 * What can be done with one stop. `days` lists the other days with whether
 * this stop may move there; `canRemove` is false for a day's only place.
 */
export const StopActionsSheet = ({
  stop,
  days,
  canRemove,
  onTimes,
  onMove,
  onRemove,
  onClose,
}) => {
  const {t, i18n} = useTranslation();
  const shown = useLast(stop);
  return (
    <Sheet
      visible={!!stop}
      title={shown ? placeName(shown.site, i18n.language) : ''}
      onClose={onClose}>
      {!!shown && (
        <>
          <SheetOption
            icon="time-outline"
            label={t(
              shown.stay
                ? 'TRIP.EDIT_CHANGE_CHECK_IN'
                : 'TRIP.EDIT_CHANGE_TIMES',
            )}
            onPress={onTimes}
          />
          {!shown.stay &&
            days.map(d => (
              <SheetOption
                key={d.index}
                icon="calendar-outline"
                label={t('TRIP.EDIT_MOVE_TO_DAY', {n: d.day})}
                hint={d.allowed ? null : d.why}
                disabled={!d.allowed}
                onPress={() => onMove(d.index)}
              />
            ))}
          <SheetOption
            icon="trash-outline"
            label={t('TRIP.EDIT_REMOVE')}
            hint={canRemove ? null : t('TRIP.EDIT_LAST_PLACE')}
            danger
            disabled={!canRemove}
            onPress={onRemove}
          />
        </>
      )}
    </Sheet>
  );
};

StopActionsSheet.propTypes = {
  stop: PropTypes.object,
  days: PropTypes.array.isRequired,
  canRemove: PropTypes.bool,
  onTimes: PropTypes.func.isRequired,
  onMove: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

// ── Times ───────────────────────────────────────────────────────────────────

const dateAt = minutes => {
  const d = new Date();
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d;
};
const minutesOf = date => date.getHours() * 60 + date.getMinutes();

/**
 * One time, picked with the phone's own clock. Android opens its dialog;
 * iOS shows the wheel under the field.
 */
const TimeField = ({label, value, onChange}) => {
  const {t} = useTranslation();
  const [wheel, setWheel] = useState(false);

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: dateAt(value),
        mode: 'time',
        is24Hour: false,
        onChange: (event, date) => {
          if (event.type === 'set' && date) {
            onChange(minutesOf(date));
          }
        },
      });
    } else {
      setWheel(w => !w);
    }
  };

  return (
    <View>
      <TouchableOpacity
        style={s.field}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${clock(value, t)}`}>
        <GlobalText text={label} style={s.fieldLabel} />
        <GlobalText text={clock(value, t)} style={s.fieldValue} />
        <Ionicons name="chevron-forward" size={15} color={C.textLight} />
      </TouchableOpacity>
      {wheel && Platform.OS === 'ios' && (
        <DateTimePicker
          value={dateAt(value)}
          mode="time"
          display="spinner"
          onChange={(_, date) => date && onChange(minutesOf(date))}
        />
      )}
    </View>
  );
};

TimeField.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.number.isRequired,
  onChange: PropTypes.func.isRequired,
};

/**
 * Set a stop's arrival and leaving times. Moving the arrival carries the
 * leaving time with it, so the visit stays as long as it was. `earliest` is
 * when the stop before is left; arriving before it is not offered.
 */
export const TimesSheet = ({
  stop,
  earliest,
  earliestPlace,
  onSave,
  onClose,
}) => {
  const {t, i18n} = useTranslation();
  const shown = useLast(stop);
  const start = stop?.arrive ?? earliest ?? 9 * 60;
  const [arrive, setArrive] = useState(start);
  const [depart, setDepart] = useState(
    stop?.depart ?? start + (stop?.visit ?? 60),
  );

  useEffect(() => {
    if (stop) {
      const a = stop.arrive ?? earliest ?? 9 * 60;
      setArrive(a);
      setDepart(stop.depart ?? a + (stop.visit ?? 60));
    }
  }, [stop, earliest]);

  const changeArrive = next => {
    setDepart(d => d + (next - arrive));
    setArrive(next);
  };

  let problem = null;
  if (earliest != null && arrive < earliest) {
    problem = t('TRIP.EDIT_TOO_EARLY', {
      place: placeName(earliestPlace, i18n.language),
      time: clock(earliest, t),
    });
  } else if (stop && !stop.stay && depart < arrive) {
    problem = t('TRIP.EDIT_LEAVE_BEFORE_ARRIVE');
  } else if ((stop?.stay ? arrive : depart) > LAST_MINUTE) {
    problem = t('TRIP.EDIT_PAST_MIDNIGHT_ONE');
  }

  return (
    <Sheet
      visible={!!stop}
      title={
        shown
          ? t('TRIP.EDIT_TIMES_FOR', {
              place: placeName(shown.site, i18n.language),
            })
          : ''
      }
      onClose={onClose}>
      {!!shown && (
        <>
          <TimeField
            label={t(shown.stay ? 'TRIP.EDIT_CHECK_IN' : 'TRIP.EDIT_ARRIVE')}
            value={arrive}
            onChange={changeArrive}
          />
          {!shown.stay && (
            <TimeField
              label={t('TRIP.EDIT_LEAVE')}
              value={depart}
              onChange={setDepart}
            />
          )}
          <GlobalText
            text={problem || t('TRIP.EDIT_TIMES_HINT')}
            style={[s.sheetHint, !!problem && s.sheetProblem]}
          />
          <View style={s.sheetButtons}>
            <TouchableOpacity
              style={s.ghostBtn}
              onPress={onClose}
              accessibilityRole="button">
              <GlobalText text={t('TRIP.EDIT_CANCEL')} style={s.ghostTxt} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.solidBtn, !!problem && s.solidOff]}
              disabled={!!problem}
              onPress={() => onSave(arrive, shown.stay ? null : depart)}
              accessibilityRole="button">
              <GlobalText text={t('TRIP.EDIT_SET_TIMES')} style={s.solidTxt} />
            </TouchableOpacity>
          </View>
        </>
      )}
    </Sheet>
  );
};

TimesSheet.propTypes = {
  stop: PropTypes.object,
  earliest: PropTypes.number,
  earliestPlace: PropTypes.object,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

// ── Adding a place ──────────────────────────────────────────────────────────

/**
 * Places around the trip's towns, searchable by name. One already in the plan
 * says which day it is on instead of offering to add it again.
 */
export const AddPlaceSheet = ({
  visible,
  day,
  full,
  places,
  loading,
  failed,
  onSearch,
  inPlan,
  onPick,
  onClose,
}) => {
  const {t, i18n} = useTranslation();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');

  // Typing settles before asking; opening asks at once.
  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    const wait = setTimeout(() => onSearch(query), query ? 350 : 0);
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, query]);

  useEffect(() => {
    if (!visible) {
      setQuery('');
    }
  }, [visible]);

  const empty = useMemo(() => {
    if (loading) {
      return null;
    }
    if (failed) {
      return t('TRIP.EDIT_ADD_FAILED');
    }
    return query.trim()
      ? t('TRIP.EDIT_ADD_NONE_FOR', {q: query.trim()})
      : t('TRIP.EDIT_ADD_NONE');
  }, [loading, failed, query, t]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <View style={[s.addScreen, {paddingTop: insets.top + 8}]}>
        {/* Dark icons on the cream page; the plan's light ones return when
            this closes, since a closed Modal unmounts its children. */}
        <SystemBars style="dark" />
        <View style={s.addHead}>
          <TouchableOpacity
            style={s.addClose}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.EDIT_CANCEL')}>
            <Ionicons name="close" size={20} color={C.oceanDeep} />
          </TouchableOpacity>
          <GlobalText
            text={t('TRIP.EDIT_ADD_TITLE', {n: day})}
            style={s.addTitle}
          />
        </View>

        <View style={s.search}>
          <Ionicons name="search" size={17} color={C.textLight} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('TRIP.EDIT_ADD_SEARCH')}
            placeholderTextColor={C.textLight}
            style={s.searchInput}
            autoCorrect={false}
            returnKeyType="search"
          />
          {loading && <ActivityIndicator size="small" color={C.oceanMid} />}
        </View>

        {full && (
          <GlobalText
            text={t('TRIP.EDIT_DAY_FULL', {n: day})}
            style={s.fullNote}
          />
        )}

        <FlatList
          data={places}
          keyExtractor={p => String(p.id)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            s.addList,
            {paddingBottom: insets.bottom + 24},
          ]}
          ListEmptyComponent={
            empty ? <GlobalText text={empty} style={s.addEmpty} /> : null
          }
          renderItem={({item}) => {
            const onDay = inPlan.get(item.id);
            const cats = categoryNames(item).slice(0, 2).join(' · ');
            const disabled = full || onDay != null;
            return (
              <TouchableOpacity
                style={s.addRow}
                disabled={disabled}
                onPress={() => onPick(item)}
                accessibilityRole="button"
                accessibilityState={{disabled}}>
                <View style={s.addRowBody}>
                  <GlobalText
                    text={placeName(item, i18n.language)}
                    style={s.addRowName}
                    numberOfLines={2}
                  />
                  {!!cats && <GlobalText text={cats} style={s.addRowCats} />}
                </View>
                {onDay != null ? (
                  <View style={s.onDay}>
                    <GlobalText
                      text={t('TRIP.EDIT_ON_DAY', {n: onDay})}
                      style={s.onDayTxt}
                    />
                  </View>
                ) : (
                  <View style={[s.addBtn, full && s.solidOff]}>
                    <Ionicons name="add" size={16} color={C.white} />
                    <GlobalText text={t('TRIP.EDIT_ADD')} style={s.addBtnTxt} />
                  </View>
                )}
              </TouchableOpacity>
            );
          }}
        />
      </View>
    </Modal>
  );
};

AddPlaceSheet.propTypes = {
  visible: PropTypes.bool,
  day: PropTypes.number,
  full: PropTypes.bool,
  places: PropTypes.array.isRequired,
  loading: PropTypes.bool,
  failed: PropTypes.bool,
  onSearch: PropTypes.func.isRequired,
  inPlan: PropTypes.instanceOf(Map).isRequired,
  onPick: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 6,
    marginBottom: 8,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeStay: {backgroundColor: C.forestMid},
  badgeTxt: {fontSize: 13, fontWeight: '800', color: C.white},
  rowBody: {flex: 1, minWidth: 0, gap: 5},
  rowName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: C.textDark,
    textAlign: 'left',
  },
  timeChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(27,107,123,0.08)',
  },
  timeChipTxt: {fontSize: 12.5, fontWeight: '700', color: C.oceanMid},
  moves: {gap: 2},
  move: {
    width: 34,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(27,107,123,0.08)',
  },
  moveOff: {backgroundColor: 'transparent'},
  more: {width: 30, height: 40, alignItems: 'center', justifyContent: 'center'},

  sheetWrap: {flex: 1, justifyContent: 'flex-end'},
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.line,
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 16.5,
    lineHeight: 23,
    fontWeight: '800',
    color: C.textDark,
    textAlign: 'left',
    marginBottom: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
  },
  optionOff: {opacity: 0.45},
  optionBody: {flex: 1},
  optionTxt: {
    fontSize: 15,
    fontWeight: '600',
    color: C.textDark,
    textAlign: 'left',
  },
  optionDanger: {color: DANGER},
  optionHint: {
    fontSize: 12,
    color: C.textLight,
    marginTop: 2,
    textAlign: 'left',
  },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  fieldLabel: {flex: 1, fontSize: 15, color: C.textMid, textAlign: 'left'},
  fieldValue: {fontSize: 16, fontWeight: '800', color: C.oceanDeep},
  sheetHint: {
    fontSize: 12.5,
    lineHeight: 18,
    color: C.textLight,
    marginTop: 12,
    textAlign: 'left',
  },
  sheetProblem: {color: DANGER, fontWeight: '600'},
  sheetButtons: {flexDirection: 'row', gap: 10, marginTop: 16},
  ghostBtn: {
    flex: 1,
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostTxt: {fontSize: 15, fontWeight: '700', color: C.textMid},
  solidBtn: {
    flex: 1,
    height: 48,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  solidOff: {opacity: 0.4},
  solidTxt: {fontSize: 15, fontWeight: '700', color: C.white},

  addScreen: {flex: 1, backgroundColor: C.cream},
  addHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  addClose: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13,61,74,0.08)',
  },
  addTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: C.oceanDeep,
    textAlign: 'left',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 14,
    height: 46,
    borderRadius: 999,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  searchInput: {flex: 1, fontSize: 15, color: C.textDark, paddingVertical: 0},
  fullNote: {
    marginHorizontal: 16,
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.sandPale,
    fontSize: 13,
    lineHeight: 19,
    color: '#6B5614',
    textAlign: 'left',
  },
  addList: {padding: 16},
  addEmpty: {
    fontSize: 14,
    color: C.textLight,
    textAlign: 'center',
    marginTop: 30,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
    padding: 12,
    marginBottom: 8,
  },
  addRowBody: {flex: 1, minWidth: 0},
  addRowName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: C.textDark,
    textAlign: 'left',
  },
  addRowCats: {
    fontSize: 12,
    color: C.textLight,
    marginTop: 2,
    textAlign: 'left',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
  },
  addBtnTxt: {fontSize: 13, fontWeight: '700', color: C.white},
  onDay: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  onDayTxt: {fontSize: 12, fontWeight: '700', color: C.textLight},
});
