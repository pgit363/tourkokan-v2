/**
 * SignInPrompt — what a guest sees in place of something only an account
 * can do, such as sharing a place.
 *
 * A screen of its own rather than the GuestGateModal: the guest asked for
 * this screen, so a popup over an empty form would only be in their way.
 * Signing in works as everywhere else in the app (ProfileView,
 * BecomeVendorScreen): the guest session is cleared and the sign-in screen
 * replaces the stack.
 */
import React from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from 'react-native-vector-icons/Ionicons';
import GlobalText from '../Customs/Text';
import {C} from '../Marketplace/theme';
import STRING from '../../Services/Constants/STRINGS';

export const signInFromGuest = async navigation => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem(STRING.STORAGE.IS_FIRST_TIME, 'false');
  navigation.reset({index: 0, routes: [{name: STRING.SCREEN.EMAIL}]});
};

const SignInPrompt = ({navigation, icon = 'location', title, body, action}) => (
  <View style={s.wrap}>
    <View style={s.iconWrap}>
      <Ionicons name={icon} size={30} color={C.oceanMid} />
    </View>
    <GlobalText text={title} style={s.title} />
    <GlobalText text={body} style={s.body} />
    <TouchableOpacity
      style={s.btn}
      accessibilityRole="button"
      activeOpacity={0.85}
      onPress={() => signInFromGuest(navigation)}>
      <GlobalText text={action} style={s.btnTxt} />
    </TouchableOpacity>
  </View>
);

const s = StyleSheet.create({
  wrap: {
    margin: 16,
    padding: 24,
    borderRadius: 20,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: 'center',
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(27,107,123,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: C.oceanDeep,
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: C.textMid,
    textAlign: 'center',
    marginTop: 8,
  },
  btn: {
    alignSelf: 'stretch',
    marginTop: 20,
    height: 48,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnTxt: {fontSize: 15, fontWeight: '700', color: C.white},
});

export default SignInPrompt;
