import * as Keychain from 'react-native-keychain';

/**
 * Keychain / Keystore storage for the device identity. The host ties sessions to a device id;
 * keeping it here means a re-login reuses the same device row instead of creating a new one.
 */
const DEVICE_SERVICE = 'flatmate.device';

export async function getDeviceId(): Promise<string | null> {
  const c = await Keychain.getGenericPassword({ service: DEVICE_SERVICE });
  return c ? c.password : null;
}

export async function setDeviceId(id: string): Promise<void> {
  await Keychain.setGenericPassword('device', id, {
    service: DEVICE_SERVICE,
    accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}
