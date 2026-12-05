import React, { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { applySavedLanguage } from './src/localization';
import { RootNavigator } from './src/navigation/RootNavigator';
import { store, useAppDispatch } from './src/store';
import { restoreSession } from './src/store/authSlice';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';

applySavedLanguage();

function Shell() {
  const { mode } = useTheme();
  const dispatch = useAppDispatch();
  useEffect(() => { dispatch(restoreSession()).catch(() => undefined); }, [dispatch]);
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
