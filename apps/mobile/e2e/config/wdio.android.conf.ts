import { shared } from './wdio.shared.conf';

export const config = {
  ...shared,
  capabilities: [{
    platformName: 'Android',
    'appium:automationName': 'UiAutomator2',
    'appium:deviceName': process.env.ANDROID_DEVICE ?? 'emulator-5554',
    'appium:app': process.env.ANDROID_APP ?? '../android/app/build/outputs/apk/debug/app-debug.apk',
    'appium:appPackage': 'com.flatmate.app',
    'appium:autoGrantPermissions': true,
  }],
};
