import React, {useCallback, useEffect, useRef} from 'react';
import {useState} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  BackHandler,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {SystemBars} from 'react-native-edge-to-edge';
import TextField from '../../Components/Customs/TextField';
import {EmailField} from '../../Services/Constants/FIELDS';
import TextButton from '../../Components/Customs/Buttons/TextButton';
import styles from './Styles';
import {
  comnPost,
  getFromStorage,
  saveToStorage,
} from '../../Services/Api/CommonServices';
import {connect} from 'react-redux';
import {
  saveAccess_token,
  setLoader,
  setMode,
} from '../../Reducers/CommonActions';
import Loader from '../../Components/Customs/Loader';
import {welcomeHidden, welcomeShown} from '../../Reducers/welcomeSlice';
import AsyncStorage from '@react-native-async-storage/async-storage';
import COLOR from '../../Services/Constants/COLORS';
import {
  navigateTo,
  afterModalDismissed,
  backPage,
  resetToHome,
  isPlaceholderLocation,
  showAlert,
} from '../../Services/CommonMethods';
import GlobalText from '../../Components/Customs/Text';
// import SQLite from 'react-native-sqlite-storage';
import Popup from '../../Components/Common/Popup';
import Feather from 'react-native-vector-icons/Feather';
import {CommonActions, useFocusEffect} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {color} from 'react-native-reanimated';
import {
  GoogleSignin,
  GoogleSigninButton,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import AntDesign from 'react-native-vector-icons/AntDesign';
import DIMENSIONS from '../../Services/Constants/DIMENSIONS';
import {GOOGLE_WEB_CLIENT_ID, GOOGLE_WEB_CLIENT_ID_IOS} from '@env';
import STRING from '../../Services/Constants/STRINGS';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {carryGuestTrip} from '../../Services/trip';
import {startGuestSession} from '../../Services/Api/guestSession';
import {syncTimetable} from '../../Services/Timetable/offlineTimetable';
import {returnTarget, withReturn} from '../../Services/tripAccount';
import {createLogger} from '../../Services/Logger';

const log = createLogger('Email');

const Email = ({navigation, route, ...props}) => {
  const {t, i18n} = useTranslation();
  const insets = useSafeAreaInsets();
  // The window, not the screen at start-up: a tablet can turn or split.
  const {width: winW, height: winH} = useWindowDimensions();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [isAlert, setIsAlert] = useState(false);
  const [alertMessage, setAlertMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [isOtp, setIsOtp] = useState(route.params?.isOtp || false);
  const [isPassword, setIsPassword] = useState(false);
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isButtonDisabled, setIsButtonDisabled] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const googleSigningIn = useRef(false);
  /**
   * Set when sign-in was started from somewhere to go back to — the trip
   * review, for a guest who tapped "Sign in to make my plan". Signing in
   * then lands there instead of on Home, and Back returns there too.
   */
  const returnTo = returnTarget(route);

  GoogleSignin.configure({
    scopes: ['profile', 'email'],
    // Android and iOS Google Sign-In live in DIFFERENT Google projects here:
    // the plist's iOS client is project 941471956439, the Android clients are
    // in 203571229982. Google requires the audience (this webClientId) and the
    // signing-in client to be in the SAME project, so sending the Android ID on
    // iOS fails with:
    //   invalid_audience: The audience client and the client need to be in the
    //   same project.
    webClientId: Platform.select({
      ios: GOOGLE_WEB_CLIENT_ID_IOS,
      android: GOOGLE_WEB_CLIENT_ID,
    }),
  });

  const signInWithGoogle = async () => {
    if (googleSigningIn.current) return;
    googleSigningIn.current = true;
    try {
      await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog: true});

      let lat = await getFromStorage(t('STORAGE.CURRENT_LATITUDE'));
      let long = await getFromStorage(t('STORAGE.CURRENT_LONGITUDE'));
      // An install that onboarded before the GPS fix holds the old fixed
      // point. Drop it rather than send it, and forget it so it is not tried
      // again; the profile's "Set my location" gets the real one.
      if (isPlaceholderLocation(lat, long)) {
        lat = null;
        long = null;
        await AsyncStorage.multiRemove([
          t('STORAGE.CURRENT_LATITUDE'),
          t('STORAGE.CURRENT_LONGITUDE'),
        ]);
      }
      let referral_code = await getFromStorage(t('STORAGE.REFERRAL_CODE'));

      // Nothing over the screen while Google's sheet is up: iOS cannot present
      // two things from one view controller, and the shared spinner (a <Modal>)
      // made the account picker appear and then immediately close. Once the
      // sheet is gone the welcome screen goes up, and stays until Home is drawn
      // (resetToHome keeps it; Home takes it down).
      const userInfo = await GoogleSignin.signIn();
      // Closing Google's account picker is not an error: this version of the
      // library returns {type: 'cancelled'} instead of throwing, which showed
      // "idToken missing from Google sign-in response".
      if (userInfo?.type === 'cancelled') return;
      props.showWelcome();

      const idToken = userInfo?.data?.idToken ?? userInfo?.idToken;
      if (!idToken) {
        throw new Error('idToken missing from Google sign-in response');
      }

      const payload = {
        token: idToken,
        userName: userInfo?.data?.user?.name ?? userInfo?.user?.name,
        userPhoto: userInfo?.data?.user?.photo ?? userInfo?.user?.photo,
        userEmail: userInfo?.data?.user?.email ?? userInfo?.user?.email,
        referral_code: referral_code,
        latitude: lat === null ? '' : lat.toString(),
        longitude: long === null ? '' : long.toString(),
        language: t('LANG'),
      };

      log.debug(payload);
      
      const res = await comnPost('v2/auth/googleAuth', payload);
      const resData = res?.data ?? res?.response?.data;
      // Sent once, then forgotten: a code kept on the phone was sent with
      // every sign-in, and a wrong one (refused by servers before the fix)
      // blocked every attempt until the app's data was cleared. A referral
      // only counts for a new account, so there is nothing to retry with.
      if (referral_code) {
        await AsyncStorage.removeItem(t('STORAGE.REFERRAL_CODE'));
      }
      // The backend answers HTTP 200 with success:false on EVERY failure path, so
      // the status alone says nothing — the body is what matters.
      log.debug('[google] googleAuth', {
        status: res?.status ?? res?.response?.status ?? 'none',
        success: resData?.success,
        message: resData?.message,
      });

      if (resData?.success) {
        // Read before it is overwritten: this is the token the trip they
        // built while browsing belongs to, and the only proof that cart was
        // theirs. The guest gate told them nothing they picked would be lost.
        const guestToken = await AsyncStorage.getItem(t('STORAGE.ACCESS_TOKEN'));

        await AsyncStorage.setItem(t('STORAGE.ACCESS_TOKEN'), resData.data.access_token);

        // After the new token is stored, so the claim authenticates as the
        // account they just signed into. Never allowed to block the login:
        // arriving with no trip is a disappointment, arriving nowhere is a
        // broken app.
        await carryGuestTrip(guestToken, navigation);
        AsyncStorage.setItem(t('STORAGE.USER_ID'), JSON.stringify(resData.data.user.id));
        AsyncStorage.setItem(t('STORAGE.USER_EMAIL'), resData.data.user.email || '');
        AsyncStorage.setItem(t('STORAGE.USER_NAME'), resData.data.user.name || '');
        AsyncStorage.setItem(t('STORAGE.IS_FIRST_TIME'), JSON.stringify(true));
        const isGuestValGoogle = !!resData.data.isGuest;
        // Awaited: the trip review reads it the moment it is shown again.
        await AsyncStorage.setItem('IS_GUEST', JSON.stringify(isGuestValGoogle));
        saveToStorage(STRING.STORAGE.MODE, JSON.stringify(true));
        // Mirror the working guest-login flow: set app mode + prefetch landing
        // data before navigating, otherwise Home doesn't switch in.
        props.setMode(true);
        try {
          const landingRes = await comnPost('v2/landingpage', {});
          if (landingRes?.data?.data) {
            await saveToStorage(t('STORAGE.LANDING_RESPONSE'), JSON.stringify(landingRes.data.data));
          }
        } catch (e) { log.warn('[caught]', e); }
        props.setLoader(false);
        resetToHome(navigation, t('SCREEN.HOME'), returnTo);
        if (resData.data.referral === 'not_found') {
          showAlert('', t('ALERT.REFERRAL_NOT_FOUND'), 'info');
        }
      } else {
        props.hideWelcome();
        setIsAlert(true);
        const raw = resData?.message;
        setAlertMessage((typeof raw === 'object' ? Object.values(raw).flat().join('\n') : raw) || t('ALERT.WENT_WRONG'));
        props.setLoader(false);
      }
    } catch (error) {
      props.hideWelcome();
      props.setLoader(false);
      if (
        error?.code === statusCodes.SIGN_IN_CANCELLED ||
        error?.code === statusCodes.IN_PROGRESS ||
        error?.code === 'ASYNC_OP_IN_PROGRESS' ||
        error?.code === 12502
      ) {
        return;
      }
      setIsAlert(true);
      setAlertMessage(error?.message || t('ALERT.WENT_WRONG'));
    } finally {
      googleSigningIn.current = false;
    }
  };

  useEffect(() => {
    getAsyncValues();
    return () => {
      setIsAlert(false);
      setAlertMessage('');
    };
  }, [props.mode]);

  // Only while focused: registered for the life of the screen, it also ran
  // on the code and password screens pushed on top of this one — and with
  // no token there, Back on them closed the app. Opened from the trip, Back
  // goes back to the trip.
  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener(
        t('EVENT.HARDWARE_BACK_PRESS'),
        () => (returnTo ? backPage(navigation) : ToNavigate()),
      );
      return () => backHandler.remove();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [returnTo, navigation]),
  );

  const getAsyncValues = async () => {
    let language = await getFromStorage(t('STORAGE.LANGUAGE'));
    let mode = await getFromStorage(STRING.STORAGE.MODE);
    i18n.changeLanguage(language);
    props.setMode(mode);
  };

  const createUserTable = () => {
    db.transaction(tx => {
      tx.executeSql(
        'CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT)',
      );
    });
  };

  const createUser = () => {
    db.transaction(tx => {
      tx.executeSql(
        'INSERT INTO users (name, email) VALUES (?, ?)',
        ['John Doe', 'john@example.com'],
        (tx, results) => {
          if (results.rowsAffected > 0) {
            log.debug('Record inserted successfully.');
          } else {
            log.debug('Failed to insert record.');
          }
        },
      );
    });
  };

  const getUserData = () => {
    db.transaction(tx => {
      tx.executeSql('SELECT * FROM users', [], (tx, results) => {
        const len = results.rows.length;
        for (let i = 0; i < len; i++) {
          const {id, name, email} = results.rows.item(i);
          log.debug(`User ${id}: ${name} (${email})`);
        }
      });
    });
  };

  const setValue = (val, isVal, index) => {
    switch (index) {
      case 0:
        setEmail(val.trim());
        break;
    }
    setIsButtonDisabled(false);
  };

  const getValue = i => {
    switch (i) {
      case 0:
        return email;
      case 1:
        return password;
    }
  };

  const closePopup = () => {
    if (isSuccess) {
      AsyncStorage.setItem(t('STORAGE.IS_FIRST_TIME'), JSON.stringify(true));
      resetToHome(navigation, t('SCREEN.HOME'));
    }
    setIsAlert(false);
  };

  const signUpScreen = () => {
    navigateTo(navigation, t('SCREEN.SIGN_UP'), withReturn(route));
  };

  const loginWithPassScreen = () => {
    navigateTo(navigation, t('SCREEN.EMAIL_SIGN_IN'), withReturn(route));
  };

  const ToNavigate = async () => {
    if (
      (await getFromStorage(t('STORAGE.ACCESS_TOKEN'))) == null ||
      (await getFromStorage(t('STORAGE.ACCESS_TOKEN'))) == ''
    ) {
      BackHandler.exitApp();
    } else {
      // Reached the login screen with a valid token — replace rather than push,
      // so Home never ends up stacked on top of the login page again.
      resetToHome(navigation, t('SCREEN.HOME'));
    }
  };

  const validateEmail = email => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const generateOtp = () => {
    props.setLoader(true);
    if (!validateEmail(email)) {
      setIsAlert(true);
      setAlertMessage(t('ALERT.INVALID_EMAIL'));
      props.setLoader(false);
      return;
    }
    const data = {email};
    comnPost('v2/auth/sendOtp', data)
      .then(res => {
        if (res.data?.success) {
          props.setLoader(false);
          navigateTo(
            navigation,
            t('SCREEN.VERIFY_OTP'),
            withReturn(route, {email}),
          );
        } else {
          setIsAlert(true);
          setIsSuccess(false);
          setAlertMessage(
            res.data?.message.email
              ? res.data?.message.email
              : res.data?.message
              ? res.data?.message
              : t('NETWORK'),
          );
          props.setLoader(false);
        }
      })
      .catch(err => {
        setIsAlert(true);
        setIsSuccess(false);
        setAlertMessage(t('ALERT.WENT_WRONG'));
        props.setLoader(false);
      });
  };

  const selectPassword = () => {
    navigateTo(navigation, t('SCREEN.PASSWORD_LOGIN'), withReturn(route, {email}));
  };

  const guestLogin = async () => {
    props.setLoader(true);
    const ok = await startGuestSession();
    props.setLoader(false);
    if (ok) {
      syncTimetable();
      resetToHome(navigation, t('SCREEN.HOME'));
    } else {
      setIsAlert(true);
      setAlertMessage(t('ALERT.WENT_WRONG'));
    }
  };

  return (
    <View style={{flex: 1, backgroundColor: '#0D3D4A'}}>
      <SystemBars style="light" />

      <Loader />

      {/* The beach fills the screen; a dark fade under the choices keeps
          them readable on any part of the photo. */}
      <Image
        source={require('../../Assets/Images/beach_bg.jpg')}
        style={{position: 'absolute', top: 0, left: 0, width: winW, height: winH}}
        resizeMode="cover"
      />
      <LinearGradient
        colors={['rgba(8,42,52,0)', 'rgba(8,42,52,0.82)', '#082A34']}
        locations={[0, 0.42, 1]}
        style={ls.fade}
      />

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          ls.scroll,
          {paddingTop: insets.top + 36, paddingBottom: insets.bottom + 24},
        ]}>
        <View style={ls.brand}>
          <Image
            source={require('../../Assets/Images/Logos/tourkokan-logo.png')}
            style={ls.logo}
            resizeMode="contain"
          />
          <View style={ls.taglineRow}>
            <View style={ls.taglineRule} />
            <GlobalText text={t('DRAWER.TAGLINE')} style={ls.tagline} />
            <View style={ls.taglineRule} />
          </View>
        </View>

        <View style={[ls.bottom, WIDE && ls.wide]}>
          <View style={ls.accent} />
          <GlobalText text={t('LOGIN_SCREEN.HEADLINE')} style={ls.title} />
          <GlobalText text={t('LOGIN_SCREEN.LEAD')} style={ls.lead} />

          {/* What a guest gets against an account, so nobody has to wonder
              whether they are signed in or what they are missing. */}
          <View style={ls.table}>
            <View style={[ls.row, ls.headRow]}>
              <View style={ls.rowLabel} />
              <GlobalText text={t('LOGIN_SCREEN.COL_GUEST')} style={[ls.cell, ls.headText]} />
              <GlobalText
                text={t('LOGIN_SCREEN.COL_SIGNED_IN')}
                style={[ls.cell, ls.headText, ls.headSigned]}
              />
            </View>
            {[
              ['ROW_BROWSE', true],
              ['ROW_BUS', t('LOGIN_SCREEN.BUS_GUEST')],
              ['ROW_SAVE', false],
              ['ROW_TRIPS', false],
              ['ROW_REWARDS', false],
            ].map(([key, guest]) => (
              <View key={key} style={ls.row}>
                <GlobalText text={t(`LOGIN_SCREEN.${key}`)} style={ls.rowLabel} />
                {typeof guest === 'string' ? (
                  <GlobalText text={guest} style={[ls.cell, ls.partial]} />
                ) : guest ? (
                  <View style={ls.cell}>
                    <Ionicons name="checkmark" size={16} color="#9FE1CB" />
                  </View>
                ) : (
                  <View style={ls.cell}>
                    <View style={ls.dash} />
                  </View>
                )}
                <View style={ls.cell}>
                  <Ionicons name="checkmark-circle" size={17} color="#E9C98A" />
                </View>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={ls.googleBtn}
            accessibilityRole="button"
            onPress={() => signInWithGoogle()}
            activeOpacity={0.85}>
            <Image
              source={require('../../Assets/Icons/gmail-logo.png')}
              style={{width: 18, height: 18}}
            />
            <GlobalText text={t('LOGIN_SCREEN.CONTINUE_GOOGLE')} style={ls.googleText} />
          </TouchableOpacity>

          {/* Guest — or, opened from the trip, the way back to it. They are
              a guest already, and "Continue as guest" would make a brand-new
              guest and leave the trip they built behind. */}
          {returnTo ? (
            <TouchableOpacity
              style={ls.guestBtn}
              accessibilityRole="button"
              onPress={() => backPage(navigation)}
              activeOpacity={0.85}>
              <Ionicons name="arrow-back" size={17} color="#FFFFFF" />
              <GlobalText text={t('LOGIN_SCREEN.BACK_TO_TRIP')} style={ls.guestText} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={ls.guestBtn}
              accessibilityRole="button"
              onPress={() => guestLogin()}
              activeOpacity={0.85}>
              <GlobalText text={t('SITE_DETAIL.CONTINUE_GUEST')} style={ls.guestText} />
            </TouchableOpacity>
          )}

          {/* The sample trip lives here because this is where someone is
              deciding whether any of this is worth an account. It needs no
              login, no credits and no signal — it is bundled. */}
          <TouchableOpacity
            style={ls.sample}
            accessibilityRole="button"
            onPress={() => navigateTo(navigation, t('SCREEN.SAMPLE_TRIP'))}
            activeOpacity={0.8}>
            <Ionicons name="sparkles-outline" size={13} color="#E9C98A" />
            <GlobalText text={t('TRIP.SAMPLE_TITLE')} style={ls.sampleText} />
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Popup message={alertMessage} onPress={closePopup} visible={isAlert} />
    </View>
  );
};

// A tablet: the choices keep a phone's width, centred.
const WIDE = DIMENSIONS.screenWidth >= 600;

// The sign-in screen: the beach, then a guest vs signed-in table and two choices.
const GOLD = '#E9C98A';
const MIST = '#CFE0E3';
const GLASS = 'rgba(255,255,255,0.10)';
const HAIRLINE = 'rgba(255,255,255,0.14)';

const ls = StyleSheet.create({
  fade: {position: 'absolute', left: 0, right: 0, bottom: 0, height: '75%'},
  scroll: {flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: 24},
  brand: {alignItems: 'center', gap: 14},
  logo: {width: 118, height: 118},
  taglineRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  taglineRule: {width: 22, height: 1, backgroundColor: GOLD, opacity: 0.8},
  tagline: {
    fontSize: 11.5,
    letterSpacing: 2.4,
    color: '#FFF4DE',
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  bottom: {marginTop: 28},
  wide: {width: '100%', maxWidth: 440, alignSelf: 'center'},
  accent: {width: 28, height: 2, borderRadius: 1, backgroundColor: GOLD, marginBottom: 14},
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'serif',
    textAlign: 'left',
  },
  lead: {
    fontSize: 14,
    lineHeight: 21,
    color: MIST,
    textAlign: 'left',
    marginTop: 8,
    marginBottom: 20,
  },
  table: {
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: HAIRLINE,
    borderRadius: 20,
    paddingVertical: 4,
    marginBottom: 22,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: HAIRLINE,
  },
  headRow: {borderTopWidth: 0, paddingTop: 10, paddingBottom: 8},
  rowLabel: {flex: 1, fontSize: 14, color: '#FFFFFF', textAlign: 'left'},
  cell: {width: 72, alignItems: 'center', textAlign: 'center'},
  headText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: MIST,
    textTransform: 'uppercase',
  },
  headSigned: {color: GOLD},
  partial: {fontSize: 12, color: GOLD},
  dash: {width: 10, height: 1.5, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.35)'},
  googleBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 4},
  },
  googleText: {color: '#0D3D4A', fontSize: 15.5, fontWeight: '600', letterSpacing: 0.2},
  guestBtn: {
    marginTop: 12,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  guestText: {color: '#FFFFFF', fontSize: 15.5, fontWeight: '600', letterSpacing: 0.2},
  sample: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
  },
  sampleText: {fontSize: 13, color: MIST, letterSpacing: 0.2},
});

const mapStateToProps = state => {
  return {
    access_token: state.commonState.access_token,
  };
};

const mapDispatchToProps = dispatch => {
  return {
    saveAccess_token: data => {
      dispatch(saveAccess_token(data));
    },
    showWelcome: () => dispatch(welcomeShown()),
    hideWelcome: () => dispatch(welcomeHidden()),
    setLoader: data => {
      dispatch(setLoader(data));
    },
    setMode: data => {
      dispatch(setMode(data));
    },
  };
};

export default connect(mapStateToProps, mapDispatchToProps)(Email);
