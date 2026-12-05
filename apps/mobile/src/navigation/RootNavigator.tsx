import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import React from 'react';
import { useTranslation } from '../localization';
import { PlaceholderScreen } from '../screens/PlaceholderScreen';
import { useTheme } from '../theme/ThemeProvider';

export type TabParamList = { Home: undefined; Expenses: undefined; Add: undefined; Payments: undefined; Profile: undefined };
const Tab = createBottomTabNavigator<TabParamList>();

const TABS: { name: keyof TabParamList; key: string }[] = [
  { name: 'Home', key: 'tabs.home' }, { name: 'Expenses', key: 'tabs.expenses' }, { name: 'Add', key: 'tabs.add' },
  { name: 'Payments', key: 'tabs.payments' }, { name: 'Profile', key: 'tabs.profile' },
];

/** Bottom tabs: Home, Expenses, Add, Payments, Profile. Screens fill in from Phase 2. */
export function RootNavigator() {
  const { colors, mode } = useTheme();
  const { t } = useTranslation();
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <NavigationContainer theme={{ ...base, colors: { ...base.colors, background: colors.bg, card: colors.bgSecondary, text: colors.text, border: colors.divider, primary: colors.primary } }}>
      <Tab.Navigator screenOptions={{ tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textSecondary, headerShown: false }}>
        {TABS.map(({ name, key }) => (
          <Tab.Screen key={name} name={name} options={{ title: t(key), tabBarButtonTestID: `tab-${name.toLowerCase()}` }}>
            {() => <PlaceholderScreen titleKey={key} testID={`screen-${name.toLowerCase()}`} />}
          </Tab.Screen>
        ))}
      </Tab.Navigator>
    </NavigationContainer>
  );
}
