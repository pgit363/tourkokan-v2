import React from 'react';
import {Text, TouchableOpacity, View, StyleSheet} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {scaleFontSizes} from '../../Services/responsive';

/**
 * Floating "Ask Kokan Budy" button that opens Kokan Budy (the phrasebook).
 * cat: category to open on; place: {en, mr} filled into phrase blanks.
 * bottom: extra space above the screen's bottom edge (e.g. a banner).
 */
const AskInMarathiButton = ({cat, place, bottom = 0}) => {
  const navigation = useNavigation();
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <TouchableOpacity
      style={[s.fab, {bottom: insets.bottom + 20 + bottom}]}
      onPress={() => navigation.navigate(STRING.SCREEN.PHRASEBOOK, {cat, place})}
      accessibilityRole="button"
      accessibilityLabel={t('PHRASEBOOK.ASK_IN_MARATHI')}
      activeOpacity={0.85}>
      <Ionicons name="chatbubble-ellipses-outline" size={22} color="#14232B" />
      <View>
        <Text style={s.label}>{t('PHRASEBOOK.ASK_IN_MARATHI')}</Text>
        <Text style={s.sub}>{t('PHRASEBOOK.ASK_IN_MARATHI_MR')}</Text>
      </View>
    </TouchableOpacity>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  fab: {
    position: 'absolute',
    right: 16,
    minHeight: 56,
    paddingLeft: 16,
    paddingRight: 20,
    borderRadius: 28,
    backgroundColor: '#F4B73F',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    elevation: 6,
    shadowColor: '#0D3D4A',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 6},
  },
  label: {fontSize: 15, fontWeight: '700', color: '#14232B'},
  sub: {fontSize: 12, fontWeight: '700', color: '#3A3220'},
}));

export default AskInMarathiButton;
