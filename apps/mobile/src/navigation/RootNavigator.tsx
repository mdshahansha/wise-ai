import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from '../localization';
import { HostScreen } from '../screens/HostScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { OfflineScreen } from '../screens/OfflineScreen';
import { AddExpenseScreen } from '../screens/AddExpenseScreen';
import { ExpensesScreen } from '../screens/ExpensesScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { PaymentsScreen } from '../screens/PaymentsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { useAppSelector } from '../store';
import { useTheme } from '../theme/ThemeProvider';

export type TabParamList = { Home: undefined; Expenses: undefined; Add: undefined; Payments: undefined; Profile: undefined };
const Tab = createBottomTabNavigator<TabParamList>();

function Tabs() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <Tab.Navigator screenOptions={{ tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textSecondary, headerShown: false }}>
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: t('tabs.home'), tabBarButtonTestID: 'tab-home' }} />
      <Tab.Screen name="Expenses" component={ExpensesScreen} options={{ title: t('tabs.expenses'), tabBarButtonTestID: 'tab-expenses' }} />
      <Tab.Screen name="Add" component={AddExpenseScreen} options={{ title: t('tabs.add'), tabBarButtonTestID: 'tab-add' }} />
      <Tab.Screen name="Payments" component={PaymentsScreen} options={{ title: t('tabs.payments'), tabBarButtonTestID: 'tab-payments' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: t('tabs.profile'), tabBarButtonTestID: 'tab-profile' }} />
    </Tab.Navigator>
  );
}

/** Auth gate: host setup, then sign-in, then the app tabs. */
export function RootNavigator() {
  const { colors, mode } = useTheme();
  const status = useAppSelector((s) => s.auth.status);
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const body = status === 'booting'
    ? <View testID="screen-boot" style={[styles.boot, { backgroundColor: colors.bg }]}><ActivityIndicator color={colors.primary} /></View>
    : status === 'needsHost' ? <HostScreen />
    : status === 'signedOut' ? <LoginScreen />
    : status === 'offline' ? <OfflineScreen />
    : <Tabs />;
  return (
    <NavigationContainer theme={{ ...base, colors: { ...base.colors, background: colors.bg, card: colors.bgSecondary, text: colors.text, border: colors.divider, primary: colors.primary } }}>
      {body}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({ boot: { flex: 1, justifyContent: 'center' } });
