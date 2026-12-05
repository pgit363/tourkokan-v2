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
import React, {useEffect, useRef} from 'react';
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

export const WizardFooter = ({label, ready, busy, error, onBack, onPress}) => (
  <View style={wf.footer}>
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
    lineHeight: 27,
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
