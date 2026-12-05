import { shared } from './wdio.shared.conf';

export const config = {
  ...shared,
  capabilities: [{
    platformName: 'iOS',
    'appium:automationName': 'XCUITest',
    'appium:deviceName': process.env.IOS_DEVICE ?? 'iPhone 16',
    'appium:platformVersion': process.env.IOS_VERSION,
    'appium:app': process.env.IOS_APP ?? '../ios/build/Build/Products/Debug-iphonesimulator/FlatMate.app',
  }],
};
