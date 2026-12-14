import React, {useCallback, useEffect} from 'react';
import {useState} from 'react';
import {
  View,
  TouchableOpacity,
  BackHandler,
  Image,
  ImageBackground,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import TextField from '../../Components/Customs/TextField';
import {SignInFields} from '../../Services/Constants/FIELDS';
import TextButton from '../../Components/Customs/Buttons/TextButton';
import styles from './Styles';
import {comnPost} from '../../Services/Api/CommonServices';
import {connect} from 'react-redux';
import {saveAccess_token, setLoader} from '../../Reducers/CommonActions';
import Loader from '../../Components/Customs/Loader';
import AsyncStorage from '@react-native-async-storage/async-storage';
import COLOR from '../../Services/Constants/COLORS';
import {navigateTo, afterModalDismissed, resetToHome} from '../../Services/CommonMethods';
import GlobalText from '../../Components/Customs/Text';
import Popup from '../../Components/Common/Popup';
import AppLogo from '../../Assets/Images/Logos/tourkokan-logo.png';
import Feather from 'react-native-vector-icons/Feather';
import {CommonActions, useFocusEffect} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {carryGuestTrip} from '../../Services/trip';
import {returnTarget, withReturn} from '../../Services/tripAccount';

const PasswordLogin = ({navigation, route, ...props}) => {
  const {t} = useTranslation();

  const [email, setEmail] = useState(route?.params?.email);
  const [password, setPassword] = useState('');
  const [isAlert, setIsAlert] = useState(false);
  const [alertMessage, setAlertMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [isButtonDisabled, setIsButtonDisabled] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    // openDB()
    // createUserTable();
    return () => {
      setIsAlert(false);
      setAlertMessage('');
    };
  }, []);

  // Only while focused, so it does not also run on the screens pushed on top
  // of this one. Carries the trip's return target back to the email screen.
  useFocusEffect(
    useCallback(() => {
      const backHandler = BackHandler.addEventListener(
        t('EVENT.HARDWARE_BACK_PRESS'),
        () => navigateTo(navigation, t('SCREEN.EMAIL'), withReturn(route)),
      );
      return () => backHandler.remove();
    }, [navigation, route, t]),
  );

  const setValue = (val, isVal, index) => {
    switch (index) {
      case 0:
        setEmail(val);
        break;
      case 1:
        setPassword(val);
        setIsButtonDisabled(false);
        break;
    }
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

  const login = () => {
    props.setLoader(true);
    const data = {
      email,
      password,
    };
    // createUser()
    comnPost('auth/login', data)
      .then(async res => {
        if (res?.data?.success) {
          // setIsAlert(true);
          // setAlertMessage(res?.data?.message);
          // Read before it is overwritten: the trip a guest built belongs to
          // this token. Claimed once the new token is stored, as the account
          // just signed into; it never blocks the sign-in.
          const guestToken = await AsyncStorage.getItem(
            t('STORAGE.ACCESS_TOKEN'),
          );
          await AsyncStorage.setItem(
            t('STORAGE.ACCESS_TOKEN'),
            res?.data?.data?.access_token,
          );
          await carryGuestTrip(guestToken, navigation);
          AsyncStorage.setItem(
            t('STORAGE.USER_ID'),
            JSON.stringify(res?.data?.data?.user.id),
          );
          props.saveAccess_token(res?.data?.data?.access_token);
          props.setLoader(false);
          // setIsSuccess(true)
          AsyncStorage.setItem(
            t('STORAGE.IS_FIRST_TIME'),
            JSON.stringify(true),
          );
          // This path never cleared the guest flag, so a guest who signed in
          // here went on being treated as one. Awaited: the trip review
          // reads it the moment it is shown again.
          await AsyncStorage.setItem(
            'IS_GUEST',
            JSON.stringify(!!res?.data?.data?.isGuest),
          );
          // Back to the trip when sign-in was started from it; Home otherwise.
          resetToHome(navigation, t('SCREEN.HOME'), returnTarget(route));
        } else {
          setIsAlert(true);
          setAlertMessage(
            res?.data?.message?.email
              ? res?.data?.message?.email
              : res?.data?.message?.password
              ? res?.data?.message?.password
              : res?.data?.message,
          );
          props.setLoader(false);
          setIsSuccess(false);
        }
      })
      .catch(err => {
        setIsAlert(true);
        setIsSuccess(false);
        setAlertMessage(t('ALERT.WENT_WRONG'));
        props.setLoader(false);
      });
  };

  return (
    <SafeAreaView edges={['bottom']} style={{alignItems: 'center', flex: 1}}>
      <ImageBackground
        style={styles.loginImage}
        source={require('../../Assets/Images/Intro/login_background.png')}
      />
      {/* <Header
        name={""}
        startIcon={<View></View>}
        style={styles.loginHeader}
      /> */}

      <View style={styles.appName}>
        <Image source={AppLogo} style={styles.appLogo} />
      </View>

      <Loader />
      <View style={{justifyContent: 'center', padding: 10, marginTop: 70}}>
        <GlobalText text={t('LOG_IN')} style={styles.loginText} />
        {SignInFields.map((field, index) => {
          return (
            <TextField
              name={field.name}
              label={field.name}
              placeholder={field.placeholder}
              fieldType={field.type}
              length={field.length}
              required={field.required}
              disabled={index == 0}
              value={getValue(index)}
              setChild={(v, i) => setValue(v, i, index)}
              style={styles.containerStyle}
              inputContainerStyle={styles.inputContainerStyle}
              isSecure={field.isSecure}
              rightIcon={
                field.type == `${t('TYPE.PASSWORD')}` && (
                  <Feather
                    name={field.isSecure ? 'eye' : 'eye-off'}
                    size={24}
                    color={COLOR.themeBlue}
                    onPress={() => {
                      field.isSecure = !showPassword;
                      setShowPassword(!showPassword);
                    }}
                    style={styles.eyeIcon}
                  />
                )
              }
            />
          );
        })}
      </View>
      <TextButton
        title={t('BUTTON.LOGIN')}
        buttonView={styles.buttonView}
        containerStyle={styles.buttonContainer}
        buttonStyle={styles.buttonStyle}
        titleStyle={styles.buttonTitle}
        isDisabled={false}
        raised={true}
        onPress={() => login()}
      />
      <View style={styles.haveAcc}>
        <GlobalText text={t('DONT_HAVE_ACC')} />
        <TouchableOpacity onPress={() => signUpScreen()}>
          <GlobalText text={t('SIGN_UP')} />
        </TouchableOpacity>
      </View>

      <Popup message={alertMessage} onPress={closePopup} visible={isAlert} />
    </SafeAreaView>
  );
};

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
    setLoader: data => {
      dispatch(setLoader(data));
    },
  };
};

export default connect(mapStateToProps, mapDispatchToProps)(PasswordLogin);
