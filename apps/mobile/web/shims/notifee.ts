/** Web preview stand-in for @notifee/react-native: uses the browser Notification API when allowed. */
export const AndroidImportance = { DEFAULT: 3 };
export const AuthorizationStatus = { DENIED: 0, AUTHORIZED: 1, PROVISIONAL: 2 };
export default {
  requestPermission: async () => ({
    authorizationStatus: typeof Notification !== 'undefined' && (await Notification.requestPermission()) === 'granted' ? 1 : 0,
  }),
  createChannel: async (c: { id: string }) => c.id,
  displayNotification: async (n: { title?: string; body?: string }) => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const shown = new Notification(n.title ?? '', { body: n.body });
      shown.onclick = () => window.focus();
    }
    return 'web';
  },
};
