import React, {useState, useEffect} from 'react';
import {
  View,
  Image,
  ActivityIndicator,
  Keyboard,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useResponsive} from '../Services/responsive';
import AppIntroSlider from 'react-native-app-intro-slider';
import {KeyboardAwareScrollView} from 'react-native-keyboard-aware-scroll-view';
import {Dropdown} from 'react-native-element-dropdown';
import {CheckBox} from '@rneui/themed';
import Ionicons from 'react-native-vector-icons/Ionicons';
import TextButton from '../Components/Customs/Buttons/TextButton';
import PrivacyPolicy from '../Components/Common/PrivacyPolicy';
import * as LocationEnabler from 'react-native-android-location-enabler';
import {getFromStorage, saveToStorage} from '../Services/Api/CommonServices';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {onReferralCode} from '../Services/deepLinks';
import {showAlert} from '../Services/CommonMethods';
import COLOR from '../Services/Constants/COLORS';
import DIMENSIONS from '../Services/Constants/DIMENSIONS';
import STRING from '../Services/Constants/STRINGS';
import styles from './Styles';
import {createLogger} from '../Services/Logger';
import {useTranslation} from 'react-i18next';

const log = createLogger('OnboardingScreen');

const slides = [
  {
    key: 1,
    title: STRING.ALERT.SELECT_LANG,
    image: require('../Assets/Images/Intro/4-min.png'),
    backgroundColor: COLOR.white,
    type: 'language',
  },
  {
    key: 2,
    title: STRING.ALERT.ENTER_REFERRAL,
    image: require('../Assets/Images/Intro/5-min.png'),
    backgroundColor: COLOR.white,
    type: 'referral',
  },
  {
    key: 3,
    title: STRING.ALERT.ENABLE_LOC,
    image: require('../Assets/Images/Intro/7-min.png'),
    backgroundColor: COLOR.white,
    type: 'location',
  },
  {
    key: 4,
    title: STRING.ALERT.ACCEPT_TERMS,
    image: null,
    backgroundColor: COLOR.white,
    type: 'terms',
  },
];

const languagesList = [
  {label: 'English', value: 'en'},
  {label: 'मराठी', value: 'mr'},
];

const OnboardingScreen = ({onComplete}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  // One shared control width for every intro slide (dropdown, referral field,
  // location button, terms card) — live and capped on tablets.
  const {width: rWidth} = useResponsive();
  const fieldW = Math.min(rWidth - 40, 520);
  const sliderRef = React.useRef(null);

  const [language, setLanguage] = useState('en');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [textValues, setTextValues] = useState({1: '', 2: '', 3: '', 4: '', 5: ''});
  const [latitude, setCurrentLatitude] = useState(null);
  const [longitude, setCurrentLongitude] = useState(null);
  const [isPrivacyChecked, setIsPrivacyChecked] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [locationStatus, setLocationStatus] = useState('Share Location');
  const [buttonColor, setButtonColor] = useState(ACCENT);
  const [isButtonDisabled, setIsButtonDisabled] = useState(false);
  const [referral, setReferral] = useState('');
  // Whether the traveller typed in the field. An untouched empty field must
  // not overwrite a code a referral link parked meanwhile.
  const [referralTouched, setReferralTouched] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // A referral link saves its code before (or while) the intro shows: start
  // the field with it, and take one that arrives later too.
  useEffect(() => {
    let alive = true;
    getFromStorage(STRING.STORAGE.REFERRAL_CODE)
      .then(code => {
        if (alive && typeof code === 'string' && code.trim()) {
          setReferral(prev => prev || code.trim());
        }
      })
      .catch(e => log.warn('[onboarding] could not read referral code', e));
    const off = onReferralCode(code => setReferral(code));
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e =>
      setKeyboardHeight(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () =>
      setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Location is optional. It used to be required, which never mattered while
  // onboarding stored a fixed point instead of reading the GPS; now that it
  // asks the phone, someone who declines the permission or has no fix indoors
  // must still be able to finish onboarding and use the app.
  const checkValidation = async index => {
    if (!textValues[4] && index >= 4) {
      showAlert('', STRING.ALERT.TNC, 'warning');
      setCurrentIndex(3);
      if (sliderRef.current) sliderRef.current.goToSlide(3);
      return;
    } else {
      if (textValues[4]) {
        onComplete();
      }
    }
  };

  const handleNextButton = () => {
    if (currentIndex === 3) {
      if (!textValues[4]) {
        showAlert('', STRING.ALERT.TNC, 'warning');
        return;
      }
    }
    if (currentIndex < slides.length - 1) {
      setCurrentIndex(currentIndex + 1);
      if (sliderRef.current) sliderRef.current.goToSlide(currentIndex + 1);
    }
  };

  const handleBackButton = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
      sliderRef.current.goToSlide(currentIndex - 1);
    }
  };

  const onSlideChange = index => {
    setCurrentIndex(index);
    checkValidation(index);
  };

  const enableLocationService = async () => {
    try {
      setIsLoading(true);
      setIsButtonDisabled(true);
      // react-native-android-location-enabler is Android-only — it has no iOS
      // native module, so calling it on iOS throws ("Something went wrong").
      // iOS has no "enable location services" system prompt anyway, so capture
      // the location directly (same success path Android reaches after the
      // enable prompt).
      if (Platform.OS === 'ios') {
        getOneTimeLocation();
        return;
      }
      const isLocationEnabled = await LocationEnabler.isLocationEnabled();
      if (isLocationEnabled) {
        getOneTimeLocation();
      } else {
        LocationEnabler.promptForEnableLocationIfNeeded()
          .then(() => {
            showAlert('Success', STRING.ALERT.LOCATION_ENABLED, 'success');
            getOneTimeLocation();
          })
          .catch(error => {
            log.error(STRING.ALERT.LOC_ERROR, error);
            showAlert('Error', STRING.ALERT.LOC_FAILED, 'error');
            setIsLoading(false);
            setIsButtonDisabled(false);
          });
      }
    } catch (error) {
      showAlert('Error', STRING.ALERT.WENT_WRONG, 'error');
      setIsLoading(false);
      setIsButtonDisabled(false);
    }
  };

  /**
   * Ask the phone where it is.
   *
   * This used to set a fixed point (17.985222, 48.6658998 — the Yemen–Saudi
   * border) without asking the phone at all, so every install stored the same
   * wrong location and sent it at sign-in. It now asks for the permission on
   * Android and reads a real fix. A coarse, recent one is plenty: this only
   * seeds the traveller's profile address, and waiting for a precise fix
   * indoors is how onboarding stalls.
   */
  const getOneTimeLocation = async () => {
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          throw new Error('location permission not granted');
        }
      }

      const position = await new Promise((resolve, reject) =>
        Geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 20000,
          maximumAge: 60000,
        }),
      );

      setCurrentLatitude(position.coords.latitude);
      setCurrentLongitude(position.coords.longitude);
      setLocationStatus(STRING.ALERT.LOC_ENABLE);
      setButtonColor('#28a745');
      setIsLoading(false);
      setIsButtonDisabled(true);
    } catch (error) {
      setLocationStatus(STRING.ALERT.ENABLE_LOC);
      setButtonColor(COLOR.red);
      setIsLoading(false);
      setIsButtonDisabled(false);
      log.warn('Location not captured during onboarding:', error?.message);
    }
  };

  const privacyClicked = () => {
    setIsPrivacyChecked(!isPrivacyChecked);
    setTextValues({...textValues, 4: !textValues[4]});
  };

  const onDone = async () => {
    await checkValidation(4);
    await saveToStorage(STRING.STORAGE.IS_FIRST_TIME, 'true');
    await saveToStorage(STRING.STORAGE.LANGUAGE, language);
    const code = referral.trim();
    if (code) {
      await saveToStorage(STRING.STORAGE.REFERRAL_CODE, code);
    } else if (referralTouched) {
      // They cleared a code on purpose.
      await AsyncStorage.removeItem(STRING.STORAGE.REFERRAL_CODE);
    }
    await saveToStorage(STRING.STORAGE.CURRENT_LATITUDE, JSON.stringify(latitude));
    await saveToStorage(STRING.STORAGE.CURRENT_LONGITUDE, JSON.stringify(longitude));
    await saveToStorage(STRING.STORAGE.TERMS_ACCEPTED, JSON.stringify(textValues[4] || false));
  };

  const renderItem = ({item}) => (
    <KeyboardAwareScrollView
      contentContainerStyle={{flexGrow: 1}}
      keyboardShouldPersistTaps="handled"
      enableOnAndroid={true}
      extraHeight={150}>
      <View style={[styles.slide]}>
        {item.image && <Image source={item.image} style={styles.image} />}
        <View style={styles.bottomFields}>
          {item.type === 'language' ? (
            <Dropdown
              style={[kb.langField, {width: fieldW}]}
              containerStyle={kb.langList}
              itemContainerStyle={kb.langItem}
              selectedTextStyle={kb.langSelected}
              placeholderStyle={kb.langPlaceholder}
              itemTextStyle={kb.langItemText}
              activeColor={ACCENT_PALE}
              iconColor={ACCENT}
              data={languagesList}
              labelField="label"
              valueField="value"
              placeholder={t('CHIPS.SELECT_LANGUAGE')}
              value={language}
              onChange={i => setLanguage(i.value)}
            />
          ) : item.type === 'referral' ? (
            // Rendered as a screen-level overlay (referralBar) so the same field
            // can float above the keyboard without duplicating the input.
            <View style={{height: 52}} />
          ) : item.type === 'location' ? (
            <View>
              <TextButton
                title={
                  isLoading ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    locationStatus
                  )
                }
                buttonView={[styles.locButtonView, {backgroundColor: buttonColor, width: fieldW}]}
                isDisabled={isButtonDisabled}
                raised={true}
                onPress={enableLocationService}
              />
            </View>
          ) : item.type === 'terms' ? (
            <View style={[styles.termsSlide, {paddingTop: insets.top}]}>
              <PrivacyPolicy
                containerStyle={[
                  styles.termsPolicyCard,
                  {
                    width: fieldW,
                    height:
                      DIMENSIONS.screenHeight -
                      (insets.top + insets.bottom + 185),
                  },
                ]}
              />
              <CheckBox
                title={STRING.ACCEPT_TNC}
                onPress={() => privacyClicked()}
                checked={isPrivacyChecked}
                checkedColor={ACCENT}
                containerStyle={[styles.termsCheckboxContainer, {width: fieldW}]}
                textStyle={styles.termsCheckboxText}
              />
            </View>
          ) : null}
        </View>
      </View>
    </KeyboardAwareScrollView>
  );

  const keyboardOpen = keyboardHeight > 0;

  const renderDoneButton = () =>
    keyboardOpen ? <View style={kb.placeholder} /> : (
      <View style={[styles.buttonCircle, kb.accentFill]}>
        <Ionicons name="checkmark" color={COLOR.white} size={30} />
      </View>
    );

  const renderNextButton = () =>
    keyboardOpen ? <View style={kb.placeholder} /> : (
      <View style={[styles.buttonCircle, kb.accentFill]}>
        <Ionicons
          name="arrow-forward"
          color={COLOR.white}
          size={30}
          onPress={handleNextButton}
        />
      </View>
    );

  const renderNewButton = () => (
    <View style={[styles.backCircle, kb.accentFill]}>
      <Ionicons
        name="arrow-back"
        color={COLOR.white}
        size={30}
        onPress={handleBackButton}
      />
    </View>
  );

  return (
    <View style={{flex: 1, paddingBottom: insets.bottom}}>
      <AppIntroSlider
        ref={sliderRef}
        nextButtonTextColor={'#000'}
        renderItem={renderItem}
        data={slides}
        onDone={onDone}
        activeDotColor={ACCENT}
        dotStyle={{
          width: 10,
          height: 10,
          borderRadius: 7.5,
          backgroundColor: '#C0C0C0',
        }}
        activeDotStyle={{
          width: 15,
          height: 15,
          borderRadius: 10,
          backgroundColor: ACCENT,
        }}
        renderDoneButton={renderDoneButton}
        renderNextButton={renderNextButton}
        onSlideChange={onSlideChange}
      />
      {currentIndex > 0 && !keyboardOpen && renderNewButton()}

      {/* The referral field lives here (not inside the slide) so the very same
          input can sit in the slide when the keyboard is closed, then become a
          solid compose bar docked to the keyboard when it's open. Keys keep the
          field mounted across that switch so focus isn't lost. */}
      {slides[currentIndex]?.type === 'referral' && (
        <View
          style={[
            keyboardOpen ? kb.composeBar : kb.closedBar,
            keyboardOpen
              ? {bottom: keyboardHeight + insets.bottom}
              : {bottom: Math.max(204 - DIMENSIONS.headerHeight, insets.bottom + 24)},
          ]}>
          {keyboardOpen && currentIndex > 0 && (
            <TouchableOpacity
              key="back"
              style={kb.backGhost}
              onPress={() => { Keyboard.dismiss(); handleBackButton(); }}
              activeOpacity={0.6}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
              <Ionicons name="chevron-back" color={ACCENT} size={28} />
            </TouchableOpacity>
          )}
          <View key="input" style={keyboardOpen ? kb.fieldWrapOpen : {width: fieldW}}>
            <TextInput
              style={keyboardOpen ? kb.composeInput : kb.closedInput}
              placeholder={t('ALERT.ENTER_REFERRAL')}
              placeholderTextColor="#9A9A9A"
              value={referral}
              onChangeText={v => {
                setReferralTouched(true);
                setReferral(v);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="next"
              onSubmitEditing={() => {
                Keyboard.dismiss();
                handleNextButton();
              }}
              maxLength={20}
            />
          </View>
          {keyboardOpen && (
            <TouchableOpacity
              key="next"
              style={kb.nextCircle}
              onPress={() => { Keyboard.dismiss(); handleNextButton(); }}
              activeOpacity={0.8}>
              <Ionicons name="arrow-forward" color={COLOR.white} size={24} />
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
};

// The app's teal, as the login page and Home use it; the intro was still in
// the old blue.
const ACCENT = '#1B6B7B';
const ACCENT_DEEP = '#0D3D4A';
const ACCENT_PALE = '#E6F1F3';

const kb = StyleSheet.create({
  accentFill: {backgroundColor: ACCENT},
  // The language field: the same pill as the referral field on the next slide.
  langField: {
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: ACCENT,
    backgroundColor: COLOR.white,
    paddingHorizontal: 18,
  },
  langList: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ACCENT_PALE,
    overflow: 'hidden',
  },
  langItem: {paddingHorizontal: 6},
  langItemText: {fontSize: 16, color: ACCENT_DEEP},
  langSelected: {fontSize: 16, fontWeight: '600', color: ACCENT_DEEP},
  langPlaceholder: {fontSize: 16, color: '#78716C'},
  placeholder: {width: 44, height: 44},
  // Closed state: plain centered input sitting below the collage.
  closedBar: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  // Open state: solid bar docked to the top of the keyboard (inline compose).
  composeBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLOR.white,
    borderTopWidth: 1,
    borderTopColor: '#E7E5E4',
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: {width: 0, height: -2},
  },
  backGhost: {
    width: 36,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldWrapOpen: {
    flex: 1,
  },
  // Open state: full-width rounded compose pill, left-aligned like a chat input.
  composeInput: {
    width: '100%',
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F1F1F1',
    paddingHorizontal: 18,
    paddingVertical: 0,
    fontSize: 16,
    color: COLOR.black,
  },
  // Closed state: centered bordered pill sitting below the collage.
  closedInput: {
    width: '100%',
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: ACCENT,
    backgroundColor: COLOR.white,
    paddingHorizontal: 16,
    paddingVertical: 0,
    fontSize: 16,
    color: COLOR.black,
    textAlign: 'center',
  },
  nextCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default OnboardingScreen;
