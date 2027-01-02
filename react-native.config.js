const path = require('path');

module.exports = {
  assets: ['./src/Assets/Fonts/'],
  dependencies: {
    // Kokan Budy's translator is Android only for now. translate-text has no
    // working iOS side (its iOS file is a template) and needs iOS 15.5 while
    // the app targets 15.1, so neither library is linked on iOS.
    '@react-native-ml-kit/translate-text': {platforms: {ios: null}},
    '@react-native-voice/voice': {platforms: {ios: null}},
    // datetimepicker 9 declares its Android package as `extends
    // BaseReactPackage`, which @react-native-community/cli 15.0 does not
    // recognise (it looks for `implements ReactPackage` or `extends
    // TurboReactPackage`), so autolinking left Android out and the picker
    // threw "RNCDatePicker could not be found". iOS links through its
    // podspec and is unaffected. Safe to drop once the CLI is 15.1 or later.
    '@react-native-community/datetimepicker': {
      platforms: {
        android: {
          sourceDir: path.join(
            __dirname,
            'node_modules/@react-native-community/datetimepicker/android',
          ),
          packageImportPath:
            'import com.reactcommunity.rndatetimepicker.RNDateTimePickerPackage;',
          packageInstance: 'new RNDateTimePickerPackage()',
          // Required by the Gradle plugin's model; the rest is New
          // Architecture only, and this app runs the old one.
          buildTypes: [],
          componentDescriptors: [],
        },
      },
    },
  },
};
