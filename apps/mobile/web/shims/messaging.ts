/** Web preview stand-in: Firebase exists only in the phone apps. */
const none = () => { throw new Error('Firebase is not available in the browser preview'); };
export const getMessaging = none; export const getToken = none; export const deleteToken = none;
export const onTokenRefresh = none; export const onNotificationOpenedApp = none; export const getInitialNotification = none;
