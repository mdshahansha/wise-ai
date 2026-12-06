import React, { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { applySavedLanguage } from './src/localization';
import { RootNavigator } from './src/navigation/RootNavigator';
import { store, useAppDispatch, useAppSelector } from './src/store';
import { restoreSession } from './src/store/authSlice';
import { startSyncEngine } from './src/offline/syncEngine';
import { checkReminders } from './src/notifications/notifier';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';

applySavedLanguage();

function Shell() {
  const { mode } = useTheme();
  const dispatch = useAppDispatch();
  const signedIn = useAppSelector((s) => s.auth.status === 'signedIn');
  useEffect(() => { dispatch(restoreSession()).catch(() => undefined); }, [dispatch]);
  // Sync runs only while signed in; signing out stops it.
  useEffect(() => (signedIn ? startSyncEngine() : undefined), [signedIn]);
  // After each sync that brought new data, look for things to remind this member about.
  const me = useAppSelector((s) => s.auth.me);
  const revision = useAppSelector((s) => s.sync.revision);
  useEffect(() => { if (signedIn && me) checkReminders(me).catch(() => undefined); }, [signedIn, me, revision]);
  return (
    <>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} />
      <RootNavigator />
    </>
  );
}

export default function App() {
  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <ThemeProvider>
          <Shell />
        </ThemeProvider>
      </SafeAreaProvider>
    </Provider>
  );
}
