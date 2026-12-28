package com.tamilquran.app

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class BrandSplashModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  @ReactMethod
  fun hide() {
    val activity = (reactApplicationContext.currentActivity as? MainActivity)
      ?: MainActivity.currentSplashActivity()
      ?: return
    activity.runOnUiThread {
      activity.hideBrandSplash()
    }
  }

  companion object {
    const val NAME = "BrandSplash"
  }
}

class BrandSplashPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
    return if (name == BrandSplashModule.NAME) {
      BrandSplashModule(reactContext)
    } else {
      null
    }
  }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
    return ReactModuleInfoProvider {
      mapOf(
        BrandSplashModule.NAME to ReactModuleInfo(
          BrandSplashModule.NAME,
          BrandSplashModule::class.java.name,
          false,
          false,
          false,
          false
        )
      )
    }
  }
}
