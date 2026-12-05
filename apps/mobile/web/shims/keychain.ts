/** Web preview stand-in for react-native-keychain. Not secure storage: preview only. */
export const ACCESSIBLE = { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AfterFirstUnlockThisDeviceOnly' };
export async function getGenericPassword({ service }: { service: string }) {
  const v = localStorage.getItem(`keychain:${service}`);
  return v ? { username: 'device', password: v, service } : false;
}
export async function setGenericPassword(_u: string, password: string, { service }: { service: string }) {
  localStorage.setItem(`keychain:${service}`, password);
  return { service };
}
