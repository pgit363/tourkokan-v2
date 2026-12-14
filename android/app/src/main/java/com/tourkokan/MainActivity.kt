package com.tourkokan

import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import org.devio.rn.splashscreen.SplashScreen

class MainActivity : ReactActivity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    SplashScreen.show(this)
    // null, not savedInstanceState: react-native-screens cannot restore its
    // fragments, and throws if asked to ("Screen fragments should never be
    // restored"). So returning to the app after Android had killed it in the
    // background crashed it. React Navigation rebuilds the screens itself.
    // https://github.com/software-mansion/react-native-screens#android
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "tourkokan"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
