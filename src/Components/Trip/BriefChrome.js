/**
 * The furniture for step 1 — the trip brief, asked one question at a time.
 *
 * Kept apart from StepChrome on purpose. Steps 2–4 are lists and short forms
 * that the plain StepHeader/StepFooter/Chip still suit; step 1 is a guided
 * wizard — a card per question, a progress bar that fills, a live match count
 * in the header, and a Back/Continue footer. Nothing here is imported by the
 * other steps, so this richer frame cannot leak into the plainer lists.
 *
 * These are presentation only. Every answer still lives in TripWhereScreen's
 * state and saves through the same cart update — this file owns the layout,
 * not the data.
 */
import React, {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import PropTypes from 'prop-types';
import GlobalText from '../Customs/Text';
import {C} from '../Marketplace/theme';

// ── Wizard header ────────────────────────────────────────────────────────────

/**
 * A compact coast-gradient bar: where you are, how far along, and — once a
 * town is picked — how many places match, read straight off the quote.
 */
export const WizardHeader = ({step, total, counter, matchLabel}) => {
  const insets = useSafeAreaInsets();
  const safeTotal = Math.max(1, total);
  const prog = useRef(new Animated.Value((step + 1) / safeTotal)).current;

  useEffect(() => {
    const a = Animated.timing(prog, {
      toValue: (step + 1) / safeTotal,
      duration: 400,
      useNativeDriver: false,
    });
    a.start();

    return () => a.stop();
  }, [step, safeTotal, prog]);

  return (
    <LinearGradient
      colors={['#17576A', C.oceanDeep]}
      start={{x: 0.1, y: 0}}
      end={{x: 0.9, y: 1}}
      style={[wh.header, {paddingTop: insets.top + 12}]}>
      <View style={wh.glow} pointerEvents="none" />
      <View style={wh.row}>
        <GlobalText text={counter} style={wh.counter} />
        {matchLabel ? (
          <View style={wh.pill}>
            <Ionicons name="sparkles" size={12} color={C.oceanFoam} />
            <GlobalText text={matchLabel} style={wh.pillTxt} />
          </View>
        ) : null}
      </View>
      <View style={wh.track}>
        <Animated.View
          style={[
            wh.fill,
            {
              width: prog.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
      </View>
    </LinearGradient>
  );
};

WizardHeader.propTypes = {
  step: PropTypes.number.isRequired,
  total: PropTypes.number.isRequired,
  counter: PropTypes.string.isRequired,
  matchLabel: PropTypes.string,
};

// ── Question card ────────────────────────────────────────────────────────────

/** One question: an icon, the headline, a hint, and the controls. */
export const QuestionCard = ({icon, title, hint, optional, children}) => {
  const hasSub = !!hint || !!optional;

  return (
    <View style={qc.wrap}>
      <LinearGradient
        colors={['#2A8699', C.oceanMid]}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={qc.icon}>
        <Ionicons name={icon} size={24} color={C.white} />
      </LinearGradient>
      <GlobalText text={title} style={[qc.title, !hasSub && qc.titleSolo]} />
      {!!hint && <GlobalText text={hint} style={qc.hint} />}
      {optional ? (
        <View style={qc.optional}>
          <GlobalText text={optional} style={qc.optionalTxt} />
        </View>
      ) : null}
      <View>{children}</View>
    </View>
  );
};

QuestionCard.propTypes = {
  icon: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  hint: PropTypes.string,
  optional: PropTypes.string,
  children: PropTypes.node,
};

/** A quiet divider label inside a card (e.g. "How old is your youngest?"). */
export const CardDivider = ({label}) => (
  <GlobalText text={label.toUpperCase()} style={qc.divider} />
);

CardDivider.propTypes = {label: PropTypes.string.isRequired};

// ── Chip ─────────────────────────────────────────────────────────────────────

/** Selected chips fill in with a tick, so selection reads at a glance. */
export const PickChip = ({label, meta, on, onPress}) => (
  <TouchableOpacity
    style={[pc.chip, on && pc.chipOn]}
    accessibilityRole="button"
    accessibilityState={{selected: on}}
    onPress={onPress}>
    {on ? (
      <Ionicons name="checkmark" size={14} color={C.white} />
    ) : (
      <View style={pc.dot} />
    )}
    <GlobalText text={label} style={[pc.txt, on && pc.txtOn]} />
    {!!meta && (
      <View style={[pc.meta, on && pc.metaOn]}>
        <GlobalText text={meta} style={[pc.metaTxt, on && pc.metaTxtOn]} />
      </View>
    )}
  </TouchableOpacity>
);

PickChip.propTypes = {
  label: PropTypes.string.isRequired,
  meta: PropTypes.string,
  on: PropTypes.bool,
  onPress: PropTypes.func.isRequired,
};

// ── Stat row (days / adults / children) ──────────────────────────────────────

export const StatRow = ({icon, text, onDec, onInc, decOff, incOff, first}) => (
  <View style={[sr.row, !first && sr.rowDivided]}>
    <View style={sr.icon}>
      <Ionicons name={icon} size={18} color={C.sandMid} />
    </View>
    <GlobalText text={text} style={sr.text} />
    <View style={sr.stepper}>
      <TouchableOpacity
        style={[sr.btn, decOff && sr.btnOff]}
        accessibilityRole="button"
        accessibilityLabel="−"
        disabled={decOff}
        onPress={onDec}>
        <GlobalText text="−" style={[sr.btnTxt, decOff && sr.btnTxtOff]} />
      </TouchableOpacity>
      <TouchableOpacity
        style={[sr.btn, incOff && sr.btnOff]}
        accessibilityRole="button"
        accessibilityLabel="+"
        disabled={incOff}
        onPress={onInc}>
        <GlobalText text="+" style={[sr.btnTxt, incOff && sr.btnTxtOff]} />
      </TouchableOpacity>
    </View>
  </View>
);

StatRow.propTypes = {
  icon: PropTypes.string.isRequired,
  text: PropTypes.string.isRequired,
  onDec: PropTypes.func.isRequired,
  onInc: PropTypes.func.isRequired,
  decOff: PropTypes.bool,
  incOff: PropTypes.bool,
  first: PropTypes.bool,
};

// ── Choice tiles (stay) ──────────────────────────────────────────────────────

export const Tiles = ({options, value, onChange}) => (
  <View style={tl.row}>
    {options.map(option => {
      const on = option.value === value;

      return (
        <TouchableOpacity
          key={option.value}
          style={[tl.tile, on && tl.tileOn]}
          accessibilityRole="radio"
          accessibilityState={{selected: on}}
          onPress={() => onChange(option.value)}>
          {on && (
            <View style={tl.pick}>
              <Ionicons name="checkmark" size={12} color={C.white} />
            </View>
          )}
          <View style={[tl.icon, on && tl.iconOn]}>
            <Ionicons
              name={option.icon}
              size={18}
              color={on ? C.white : C.oceanMid}
            />
          </View>
          <GlobalText text={option.label} style={[tl.title, on && tl.titleOn]} />
          {!!option.hint && <GlobalText text={option.hint} style={tl.hint} />}
        </TouchableOpacity>
      );
    })}
  </View>
);

Tiles.propTypes = {
  options: PropTypes.array.isRequired,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

// ── Mode tiles — the promoted decision, stacked ──────────────────────────────

export const ModeTiles = ({value, onChange, options}) => (
  <View style={mt.list}>
    {options.map(option => {
      const on = option.value === value;

      return (
        <TouchableOpacity
          key={option.value}
          style={[mt.tile, on && mt.tileOn]}
          accessibilityRole="radio"
          accessibilityState={{selected: on}}
          onPress={() => onChange(option.value)}>
          <View style={[mt.icon, option.ai && mt.iconAi]}>
            <Ionicons
              name={option.icon}
              size={21}
              color={option.ai ? '#5A4410' : C.oceanMid}
            />
          </View>
          <View style={mt.body}>
            <GlobalText text={option.label} style={mt.title} />
            {!!option.hint && <GlobalText text={option.hint} style={mt.hint} />}
          </View>
          <View style={[mt.radio, on && mt.radioOn]}>
            {on && <Ionicons name="checkmark" size={13} color={C.white} />}
          </View>
        </TouchableOpacity>
      );
    })}
  </View>
);

ModeTiles.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.array.isRequired,
};

// ── Footer ───────────────────────────────────────────────────────────────────

// Adds the bottom inset itself: the app draws under the system bars, and on
// 3-button navigation the 48dp bar covered most of Back and Continue.
export const WizardFooter = ({label, ready, busy, error, onBack, onPress}) => {
  const insets = useSafeAreaInsets();

  return (
    <View style={[wf.footer, {paddingBottom: 20 + insets.bottom}]}>
      {!!error && (
        <View style={wf.err}>
          <Ionicons name="alert-circle-outline" size={15} color="#B23A2E" />
          <GlobalText text={error} style={wf.errTxt} />
        </View>
      )}
      <View style={wf.row}>
        <TouchableOpacity
          style={wf.back}
          accessibilityRole="button"
          onPress={onBack}>
          <Ionicons name="chevron-back" size={22} color={C.textMid} />
        </TouchableOpacity>
        <TouchableOpacity
          style={wf.contWrap}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityState={{disabled: !ready || busy}}
          disabled={!ready || busy}
          onPress={onPress}>
          <LinearGradient
            colors={ready ? ['#2A8699', C.oceanMid] : ['#CBD3D3', '#CBD3D3']}
            start={{x: 0, y: 0}}
            end={{x: 1, y: 1}}
            style={wf.cont}>
            {busy ? (
              <ActivityIndicator color={C.white} />
            ) : (
              <>
                <GlobalText text={label} style={wf.contTxt} />
                <Ionicons name="arrow-forward" size={18} color={C.white} />
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
};

WizardFooter.propTypes = {
  label: PropTypes.string.isRequired,
  ready: PropTypes.bool,
  busy: PropTypes.bool,
  error: PropTypes.string,
  onBack: PropTypes.func.isRequired,
  onPress: PropTypes.func.isRequired,
};

// ── A styled text input the brief reuses (note + arrival time) ───────────────

export const BriefInput = React.forwardRef((props, ref) => (
  <TextInput
    ref={ref}
    placeholderTextColor={C.textLight}
    {...props}
    style={[fld.input, props.multiline && fld.multiline, props.style]}
  />
));

BriefInput.displayName = 'BriefInput';
BriefInput.propTypes = {
  multiline: PropTypes.bool,
  style: PropTypes.any,
};

// ── Option grid — the big, tappable answers ──────────────────────────────────

/**
 * Answers as a grid of tiles rather than a row of pills. A question with three
 * towns used to leave most of the screen empty under a single line of chips;
 * tiles give every answer a target worth tapping and let the page fill.
 */
export const OptionTile = ({icon, label, meta, on, onPress}) => (
  <TouchableOpacity
    style={[og.tile, on && og.tileOn]}
    activeOpacity={0.85}
    accessibilityRole="button"
    accessibilityState={{selected: !!on}}
    onPress={onPress}>
    <View style={[og.check, on && og.checkOn]}>
      {on && <Ionicons name="checkmark" size={13} color={C.white} />}
    </View>
    <View style={[og.icon, on && og.iconOn]}>
      <Ionicons name={icon} size={21} color={on ? C.white : C.oceanMid} />
    </View>
    <View>
      <GlobalText text={label} style={[og.label, on && og.labelOn]} />
      {!!meta && <GlobalText text={meta} style={og.meta} />}
    </View>
  </TouchableOpacity>
);

OptionTile.propTypes = {
  icon: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  meta: PropTypes.string,
  on: PropTypes.bool,
  onPress: PropTypes.func.isRequired,
};

export const OptionGrid = ({items, columns}) => (
  <View style={og.grid}>
    {items.map(({key, ...item}) => (
      <View key={key} style={[og.cell, {width: `${100 / columns}%`}]}>
        <OptionTile {...item} />
      </View>
    ))}
  </View>
);

OptionGrid.propTypes = {
  items: PropTypes.array.isRequired,
  columns: PropTypes.number,
};

OptionGrid.defaultProps = {columns: 2};

// ── Intro and running summary ────────────────────────────────────────────────

/** First-step welcome: what this is, how long it takes, that nothing is final. */
export const StepIntro = ({title, body}) => (
  <LinearGradient
    colors={['#FFF6DD', '#FCE9BE']}
    start={{x: 0, y: 0}}
    end={{x: 1, y: 1}}
    style={si.card}>
    <View style={si.icon}>
      <Ionicons name="sparkles" size={18} color="#8A6A12" />
    </View>
    <View style={si.body}>
      <GlobalText text={title} style={si.title} />
      <GlobalText text={body} style={si.text} />
    </View>
  </LinearGradient>
);

StepIntro.propTypes = {
  title: PropTypes.string.isRequired,
  body: PropTypes.string.isRequired,
};

/**
 * What has been answered so far, under the current question. It fills the
 * space a short question leaves, and it means nobody has to page back to
 * remember what they chose two cards ago.
 */
export const TripSummary = ({title, rows}) => (
  <View style={ts.card}>
    <View style={ts.head}>
      <Ionicons name="map-outline" size={16} color={C.oceanMid} />
      <GlobalText text={title} style={ts.title} />
    </View>
    {rows.map(row => (
      <View key={row.key} style={ts.row}>
        <View style={ts.rowIcon}>
          <Ionicons name={row.icon} size={15} color={C.sandMid} />
        </View>
        <GlobalText text={row.text} style={ts.rowTxt} />
      </View>
    ))}
  </View>
);

TripSummary.propTypes = {
  title: PropTypes.string.isRequired,
  rows: PropTypes.array.isRequired,
};

// ── Arrival time, with AM / PM ───────────────────────────────────────────────

const pad2 = n => String(n).padStart(2, '0');

/** "13:40" -> {h: 13, m: 40}; anything else -> null. */
export const parseHm = value => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value || '');
  if (!match) {
    return null;
  }
  const h = Number(match[1]);
  const m = Number(match[2]);

  return h < 24 && m < 60 ? {h, m} : null;
};

/** The 12-hour clock face of a 24-hour "HH:MM", e.g. "1:40". */
export const clock12 = ({h, m}) => `${((h + 11) % 12) + 1}:${pad2(m)}`;

/**
 * A time the traveller reads in 12-hour form and the server receives as
 * 24-hour "HH:MM" — the backend validates `date_format:H:i`, so the AM/PM is
 * presentation only and never leaves this component.
 *
 * Built from plain buttons rather than the native picker: an hour grid, four
 * minute marks and an AM/PM switch. The community date picker in package.json
 * is too new for this React Native version's autolinking and is not in the
 * binary, so calling it crashed; an arrival time also does not need minute
 * precision. The AM/PM switch flips the half of the day without reopening the
 * grid, which is the mistake people actually make ("I meant 2 in the
 * afternoon").
 */
const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES = [0, 15, 30, 45];

export const TimeField = ({value, onChange, labels}) => {
  const [open, setOpen] = useState(false);
  const parsed = parseHm(value);
  const isPm = parsed ? parsed.h >= 12 : null;
  const hour12 = parsed ? ((parsed.h + 11) % 12) + 1 : null;

  const emit = (h, m) => onChange(`${pad2(h)}:${pad2(m)}`);

  /** 12-hour face + half of day -> 24-hour hour. 12 AM is 0, 12 PM is 12. */
  const to24 = (h12, pm) => (h12 % 12) + (pm ? 12 : 0);

  const setPeriod = pm => {
    if (!parsed) {
      // No time yet: start from a plausible arrival in that half of the day.
      emit(pm ? 14 : 9, 0);
      return;
    }
    emit(to24(hour12, pm), parsed.m);
  };

  // A first pick with no AM/PM chosen yet guesses the likelier half: arrivals
  // from 6 to 11 are mornings, the rest afternoons and evenings.
  const setHour = h12 =>
    emit(to24(h12, isPm ?? !(h12 >= 6 && h12 <= 11)), parsed ? parsed.m : 0);

  const setMinute = m => emit(parsed ? parsed.h : 9, m);

  return (
    <View>
      <View style={tf.row}>
        <TouchableOpacity
          style={[tf.field, (open || !!parsed) && tf.fieldOn]}
          accessibilityRole="button"
          accessibilityState={{expanded: open}}
          onPress={() => setOpen(o => !o)}>
          <Ionicons name="time-outline" size={19} color={C.oceanMid} />
          <GlobalText
            text={parsed ? clock12(parsed) : labels.pick}
            style={[tf.value, !parsed && tf.placeholder]}
          />
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={C.textLight}
          />
        </TouchableOpacity>

        <View style={tf.seg}>
          {[false, true].map(pm => {
            const on = isPm === pm;

            return (
              <TouchableOpacity
                key={pm ? 'pm' : 'am'}
                style={[tf.segBtn, on && tf.segOn]}
                accessibilityRole="radio"
                accessibilityState={{selected: on}}
                onPress={() => setPeriod(pm)}>
                <GlobalText
                  text={pm ? labels.pm : labels.am}
                  style={[tf.segTxt, on && tf.segTxtOn]}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        {parsed ? (
          <TouchableOpacity
            style={tf.clear}
            accessibilityRole="button"
            accessibilityLabel={labels.clear}
            onPress={() => {
              onChange('');
              setOpen(false);
            }}>
            <Ionicons name="close-circle" size={22} color={C.textLight} />
          </TouchableOpacity>
        ) : null}
      </View>

      {open && (
        <View style={tf.panel}>
          <GlobalText text={labels.hour.toUpperCase()} style={tf.panelLabel} />
          <View style={tf.grid}>
            {HOURS.map(h => {
              const on = hour12 === h;

              return (
                <TouchableOpacity
                  key={h}
                  style={[tf.cell, on && tf.cellOn]}
                  accessibilityRole="radio"
                  accessibilityState={{selected: on}}
                  onPress={() => setHour(h)}>
                  <GlobalText text={String(h)} style={[tf.cellTxt, on && tf.cellTxtOn]} />
                </TouchableOpacity>
              );
            })}
          </View>

          <GlobalText text={labels.minute.toUpperCase()} style={tf.panelLabel} />
          <View style={tf.grid}>
            {MINUTES.map(m => {
              const on = !!parsed && parsed.m === m;

              return (
                <TouchableOpacity
                  key={m}
                  style={[tf.cell, tf.cellWide, on && tf.cellOn]}
                  accessibilityRole="radio"
                  accessibilityState={{selected: on}}
                  onPress={() => setMinute(m)}>
                  <GlobalText text={`:${pad2(m)}`} style={[tf.cellTxt, on && tf.cellTxtOn]} />
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={tf.done}
            accessibilityRole="button"
            onPress={() => setOpen(false)}>
            <GlobalText text={labels.done} style={tf.doneTxt} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

TimeField.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  labels: PropTypes.shape({
    pick: PropTypes.string.isRequired,
    am: PropTypes.string.isRequired,
    pm: PropTypes.string.isRequired,
    clear: PropTypes.string.isRequired,
    hour: PropTypes.string.isRequired,
    minute: PropTypes.string.isRequired,
    done: PropTypes.string.isRequired,
  }).isRequired,
};

// ── Styles ───────────────────────────────────────────────────────────────────

const wh = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    right: -40,
    top: -54,
    width: 150,
    height: 150,
    borderRadius: 999,
    backgroundColor: 'rgba(255,211,107,0.1)',
  },
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  counter: {fontSize: 11, fontWeight: '800', color: C.oceanFoam, letterSpacing: 0.5, textAlign: 'left'},
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  pillTxt: {fontSize: 11, fontWeight: '800', color: C.white},
  track: {
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
    marginTop: 12,
    overflow: 'hidden',
  },
  fill: {height: '100%', borderRadius: 999, backgroundColor: C.white},
});

const qc = StyleSheet.create({
  wrap: {},
  icon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    color: C.textDark,
    letterSpacing: -0.4,
    // 1.35x: Marathi vowel signs sit above the letters, and at 27 their
    // tops were cut off.
    lineHeight: 31,
    textAlign: 'left',
    marginBottom: 7,
  },
  titleSolo: {marginBottom: 18},
  hint: {fontSize: 13.5, color: C.textLight, lineHeight: 20, textAlign: 'left', marginBottom: 18},
  optional: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(27,107,123,0.08)',
    marginBottom: 16,
    marginTop: -6,
  },
  optionalTxt: {fontSize: 10.5, fontWeight: '800', color: C.oceanMid, letterSpacing: 0.4},
  divider: {
    fontSize: 11,
    fontWeight: '800',
    color: C.textLight,
    letterSpacing: 0.5,
    marginTop: 22,
    marginBottom: 11,
    textAlign: 'left',
  },
});

const pc = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 11,
    paddingHorizontal: 15,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  chipOn: {borderColor: C.oceanMid, backgroundColor: C.oceanMid},
  dot: {width: 8, height: 8, borderRadius: 999, backgroundColor: C.oceanFoam},
  txt: {fontSize: 14, fontWeight: '600', color: C.textMid},
  txtOn: {color: C.white, fontWeight: '700'},
  meta: {paddingHorizontal: 7, paddingVertical: 1, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.05)'},
  metaOn: {backgroundColor: 'rgba(255,255,255,0.22)'},
  metaTxt: {fontSize: 11, fontWeight: '700', color: C.textLight},
  metaTxtOn: {color: C.white},
});

const sr = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 15},
  rowDivided: {borderTopWidth: 1, borderTopColor: C.line},
  icon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.sandPale,
  },
  text: {flex: 1, fontSize: 15.5, fontWeight: '800', color: C.textDark, textAlign: 'left'},
  stepper: {flexDirection: 'row', alignItems: 'center', gap: 8},
  btn: {
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOff: {opacity: 0.4},
  btnTxt: {fontSize: 21, fontWeight: '700', color: C.oceanMid},
  btnTxtOff: {color: C.textLight},
});

const tl = StyleSheet.create({
  row: {flexDirection: 'row', gap: 11},
  tile: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 16,
  },
  tileOn: {borderColor: C.oceanMid, backgroundColor: 'rgba(27,107,123,0.05)'},
  pick: {
    position: 'absolute',
    top: 13,
    right: 13,
    width: 22,
    height: 22,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(27,107,123,0.08)',
    marginBottom: 11,
  },
  iconOn: {backgroundColor: C.oceanMid},
  title: {fontSize: 15, fontWeight: '800', color: C.textDark, textAlign: 'left'},
  titleOn: {color: C.oceanMid},
  hint: {fontSize: 12, color: C.textLight, textAlign: 'left', lineHeight: 16.5, marginTop: 5},
});

const mt = StyleSheet.create({
  list: {gap: 12},
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 16,
  },
  tileOn: {borderColor: C.oceanMid, backgroundColor: 'rgba(27,107,123,0.05)'},
  icon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(27,107,123,0.08)',
  },
  iconAi: {backgroundColor: '#FFD36B'},
  body: {flex: 1, minWidth: 0},
  title: {fontSize: 15.5, fontWeight: '800', color: C.textDark, textAlign: 'left'},
  hint: {fontSize: 12.5, color: C.textLight, textAlign: 'left', lineHeight: 17, marginTop: 3},
  radio: {
    width: 24,
    height: 24,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {borderColor: C.oceanMid, backgroundColor: C.oceanMid},
});

const wf = StyleSheet.create({
  footer: {
    padding: 16,
    paddingTop: 14,
    paddingBottom: 20,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  err: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(178,58,46,0.08)',
    marginBottom: 11,
  },
  errTxt: {flex: 1, fontSize: 12.5, color: '#B23A2E', textAlign: 'left'},
  row: {flexDirection: 'row', alignItems: 'center', gap: 11},
  back: {
    width: 54,
    height: 54,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contWrap: {flex: 1},
  cont: {
    height: 54,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  contTxt: {fontSize: 16, fontWeight: '800', color: C.white},
});

const fld = StyleSheet.create({
  input: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
    color: C.textDark,
    fontSize: 14,
    fontWeight: '700',
  },
  multiline: {
    minHeight: 120,
    paddingVertical: 14,
    backgroundColor: C.white,
    fontWeight: '400',
    color: C.textMid,
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'left',
  },
});

const og = StyleSheet.create({
  grid: {flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6},
  cell: {padding: 6},
  tile: {
    minHeight: 112,
    justifyContent: 'space-between',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
    padding: 14,
    // Border only, no shadow: on Android `elevation` draws its own thin ring
    // just outside the border, and the two read as a double outline.
  },
  tileOn: {borderColor: C.oceanMid, backgroundColor: 'rgba(27,107,123,0.06)'},
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(27,107,123,0.08)',
    marginBottom: 12,
  },
  iconOn: {backgroundColor: C.oceanMid},
  label: {fontSize: 15, fontWeight: '800', color: C.textDark, textAlign: 'left'},
  labelOn: {color: C.oceanMid},
  meta: {fontSize: 12, color: C.textLight, textAlign: 'left', marginTop: 3},
  check: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {borderColor: C.oceanMid, backgroundColor: C.oceanMid},
});

const si = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 12,
    padding: 16,
    borderRadius: 18,
    marginBottom: 24,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  body: {flex: 1, minWidth: 0},
  title: {fontSize: 15.5, fontWeight: '800', color: '#5A4410', textAlign: 'left'},
  text: {fontSize: 12.5, color: '#6B5614', lineHeight: 18, marginTop: 3, textAlign: 'left'},
});

const ts = StyleSheet.create({
  card: {
    marginTop: 28,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(27,107,123,0.14)',
    backgroundColor: 'rgba(27,107,123,0.04)',
  },
  head: {flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 6},
  title: {fontSize: 11.5, fontWeight: '800', color: C.oceanMid, letterSpacing: 0.5, textAlign: 'left'},
  row: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7},
  rowIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.sandPale,
  },
  rowTxt: {flex: 1, fontSize: 13.5, fontWeight: '600', color: C.textMid, textAlign: 'left'},
});

const tf = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', gap: 10},
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 128,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  fieldOn: {borderColor: C.oceanMid},
  value: {fontSize: 17, fontWeight: '800', color: C.textDark},
  placeholder: {fontSize: 14, fontWeight: '600', color: C.textLight},
  seg: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 14,
    backgroundColor: 'rgba(27,107,123,0.08)',
  },
  segBtn: {paddingHorizontal: 14, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center'},
  segOn: {backgroundColor: C.oceanMid},
  segTxt: {fontSize: 14, fontWeight: '800', color: C.oceanMid},
  segTxtOn: {color: C.white},
  clear: {padding: 4},
  panel: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  panelLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.textLight,
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 4,
    textAlign: 'left',
  },
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10},
  cell: {
    width: 48,
    height: 42,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellWide: {width: 64},
  cellOn: {backgroundColor: C.oceanMid, borderColor: C.oceanMid},
  cellTxt: {fontSize: 15, fontWeight: '700', color: C.textMid},
  cellTxtOn: {color: C.white},
  done: {
    alignSelf: 'flex-end',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(27,107,123,0.1)',
  },
  doneTxt: {fontSize: 14, fontWeight: '800', color: C.oceanMid},
});
