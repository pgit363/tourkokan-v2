/**
 * WelcomeTransition — the Tourkokan screen between signing in and Home.
 *
 * Up from the moment sign-in is under way (the Google sheet has closed, or the
 * code or password was accepted) until Home has drawn its content, so the
 * login screen is never seen again once the traveller has signed in. The logo
 * sits on a cream plate with the sun rising behind it in rings, and the line
 * under it moves on from "Signing you in" to "Getting your Konkan ready".
 *
 * Drawn over the navigator as a plain view, not a <Modal>: iOS drops a
 * navigation issued while a modal is dismissing, which is how sign-in once got
 * stuck on the login screen. It takes the taps and the back button while it is
 * up, so nothing behind it can be pressed twice. Home lifts it (welcomeHidden);
 * if Home never does — no network, a failed load — it lifts itself after
 * MAX_MS, rather than hold the traveller on it.
 */
import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {useDispatch, useSelector} from 'react-redux';
import {useTranslation} from 'react-i18next';
import {welcomeHidden} from '../../Reducers/welcomeSlice';

const MAX_MS = 12000;
const READY_AFTER_MS = 2200;

const C = {
  top: '#0D3D4A',
  mid: '#11403C',
  bottom: '#1A3320',
  plate: '#FAF7F0',
  sun: '#F2B84B',
  white: '#FFFFFF',
  soft: 'rgba(255,255,255,0.72)',
};

const LOGO = require('../../Assets/Images/Logos/tourkokan-logo.png');

/** A value that runs 0 → 1 over `ms` and starts again, from `delay`. */
const useLoop = (ms, delay, running) => {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!running) {
      value.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(value, {
          toValue: 1,
          duration: ms,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(value, {toValue: 0, duration: 0, useNativeDriver: true}),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [value, ms, delay, running]);
  return value;
};

const Ring = ({progress}) => (
  <Animated.View
    style={[
      s.ring,
      {
        opacity: progress.interpolate({inputRange: [0, 1], outputRange: [0.6, 0]}),
        transform: [
          {scale: progress.interpolate({inputRange: [0, 1], outputRange: [1, 1.6]})},
        ],
      },
    ]}
  />
);

const Dot = ({progress}) => (
  <Animated.View
    style={[
      s.dot,
      {
        opacity: progress.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0.3, 1, 0.3],
        }),
      },
    ]}
  />
);

const WelcomeTransition = () => {
  const {t} = useTranslation();
  const dispatch = useDispatch();
  const visible = useSelector(state => state.welcome.visible);
  const [mounted, setMounted] = useState(visible);
  const [ready, setReady] = useState(false);
  const [still, setStill] = useState(false);
  const fade = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  // Fewer moving parts for a reader who asked the phone for less motion.
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setStill)
      .catch(() => {});
  }, []);

  // In fast, out a little slower; it stays mounted until it has faded.
  useEffect(() => {
    if (visible) {
      setMounted(true);
      setReady(false);
    }
    const anim = Animated.timing(fade, {
      toValue: visible ? 1 : 0,
      duration: visible ? 180 : 280,
      useNativeDriver: true,
    });
    anim.start(({finished}) => {
      if (finished && !visible) {
        setMounted(false);
      }
    });
    return () => anim.stop();
  }, [visible, fade]);

  // The second line, and the safety exit.
  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    const later = setTimeout(() => setReady(true), READY_AFTER_MS);
    const giveUp = setTimeout(() => dispatch(welcomeHidden()), MAX_MS);
    // Back does nothing while it is up: behind it is the login screen, whose
    // Back closes the app.
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => {
      clearTimeout(later);
      clearTimeout(giveUp);
      back.remove();
    };
  }, [visible, dispatch]);

  const running = mounted && !still;

  useEffect(() => {
    if (!running) {
      breathe.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: 1300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [running, breathe]);

  const ringA = useLoop(2400, 0, running);
  const ringB = useLoop(2400, 1200, running);
  const dot1 = useLoop(1200, 0, running);
  const dot2 = useLoop(1200, 200, running);
  const dot3 = useLoop(1200, 400, running);

  if (!mounted) {
    return null;
  }

  const message = t(ready ? 'AUTH_TRANSITION.GETTING_READY' : 'AUTH_TRANSITION.SIGNING_IN');

  return (
    <Animated.View
      style={[s.root, {opacity: fade}]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={message}
      accessibilityLiveRegion="polite">
      <LinearGradient
        colors={[C.top, C.mid, C.bottom]}
        start={{x: 0.2, y: 0}}
        end={{x: 0.8, y: 1}}
        style={StyleSheet.absoluteFill}
      />
      <View style={s.center}>
        <View style={s.stage}>
          {!still && <Ring progress={ringA} />}
          {!still && <Ring progress={ringB} />}
          <Animated.View
            style={[
              s.plate,
              {
                transform: [
                  {scale: breathe.interpolate({inputRange: [0, 1], outputRange: [1, 1.04]})},
                ],
              },
            ]}>
            <Image source={LOGO} style={s.logo} resizeMode="contain" />
          </Animated.View>
        </View>
        <Text style={s.message}>{message}</Text>
        <View style={s.dots}>
          <Dot progress={dot1} />
          <Dot progress={dot2} />
          <Dot progress={dot3} />
        </View>
      </View>
    </Animated.View>
  );
};

const PLATE = 172;

const s = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
  },
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32},
  stage: {
    width: PLATE * 1.7,
    height: PLATE * 1.7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: PLATE,
    height: PLATE,
    borderRadius: PLATE / 2,
    borderWidth: 3,
    borderColor: C.sun,
  },
  plate: {
    width: PLATE,
    height: PLATE,
    borderRadius: PLATE / 2,
    backgroundColor: C.plate,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {width: PLATE * 0.74, height: PLATE * 0.8},
  message: {
    marginTop: 8,
    fontSize: 18,
    fontWeight: '700',
    color: C.white,
    textAlign: 'center',
  },
  dots: {flexDirection: 'row', gap: 8, marginTop: 16},
  dot: {width: 8, height: 8, borderRadius: 4, backgroundColor: C.sun},
});

export default WelcomeTransition;
