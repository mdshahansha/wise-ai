import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from '../localization';
import { HostScreen } from '../screens/HostScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { OfflineScreen } from '../screens/OfflineScreen';
import { AddExpenseScreen } from '../screens/AddExpenseScreen';
import { ExpensesScreen } from '../screens/ExpensesScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { GroupScreen } from '../screens/GroupScreen';
import { GroupsScreen } from '../screens/GroupsScreen';
import { PaymentScreen } from '../screens/PaymentScreen';
import { PaymentsScreen } from '../screens/PaymentsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { RentomojoScreen } from '../screens/RentomojoScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { useAppSelector } from '../store';
import { useTheme } from '../theme/ThemeProvider';
import { CommandTabBar } from '../components/CommandTabBar';
import { LedgerCore } from '../components/LedgerCore';

export type TabParamList = { Home: undefined; Expenses: undefined; Add: undefined; Payments: undefined; Profile: undefined };
const Tab = createBottomTabNavigator<TabParamList>();

export type StackParamList = { Main: undefined; Rentomojo: undefined; Reports: undefined; Notifications: undefined; Payment: { id: string; groupId?: string }; Groups: undefined; Group: { id: string } };
const navRef = createNavigationContainerRef<StackParamList>();
let waitingPayment: { id: string; groupId?: string } | null = null;
/** Open a payment from a device alert. If the app is still starting, it opens as soon as the tabs are up. */
export function openPayment(id: string, groupId?: string) {
  if (navRef.isReady() && navRef.getRootState()?.routeNames?.includes('Payment')) navRef.navigate('Payment', { id, groupId });
  else waitingPayment = { id, groupId };
}
const Stack = createNativeStackNavigator<StackParamList>();

/** Tabs plus screens opened from them (Rentomojo from Profile). */
function SignedIn() {
  const { t } = useTranslation();
  React.useEffect(() => { const w = waitingPayment; waitingPayment = null; if (w) setTimeout(() => openPayment(w.id, w.groupId), 0); }, []);
  return (
    <Stack.Navigator>
      <Stack.Screen name="Main" component={Tabs} options={{ headerShown: false }} />
      <Stack.Screen name="Reports" component={ReportsScreen} options={{ title: t('reports.title'), headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="Groups" component={GroupsScreen} options={{ title: t('groups.title'), headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="Group" component={GroupScreen} options={{ title: t('groups.title'), headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="Payment" component={PaymentScreen} options={{ title: t('alerts.payment'), headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: t('inbox.title'), headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="Rentomojo" component={RentomojoScreen} options={{ title: t('rm.title'), headerBackButtonDisplayMode: 'minimal' }} />
    </Stack.Navigator>
  );
}

const renderTabBar = (props: BottomTabBarProps) => <CommandTabBar {...props} />;

function Tabs() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={renderTabBar} screenOptions={{ tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textSecondary, headerShown: false }}>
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
  const { colors, mode, skin } = useTheme();
  const status = useAppSelector((s) => s.auth.status);
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const body = status === 'booting'
    ? <View testID="screen-boot" style={[styles.boot, { backgroundColor: colors.bg }]}>{skin === 'doomsday' ? <LedgerCore members={[]} size={240} assemble /> : <ActivityIndicator color={colors.primary} />}</View>
    : status === 'needsHost' ? <HostScreen />
    : status === 'signedOut' ? <LoginScreen />
    : status === 'offline' ? <OfflineScreen />
    : <SignedIn />;
  return (
    <NavigationContainer ref={navRef} theme={{ ...base, colors: { ...base.colors, background: colors.bg, card: colors.bgSecondary, text: colors.text, border: colors.divider, primary: colors.primary } }}>
      {body}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({ boot: { flex: 1, justifyContent: 'center', alignItems: 'center' } });
