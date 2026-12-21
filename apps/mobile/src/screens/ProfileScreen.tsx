import { useNavigation, type NavigationProp } from '@react-navigation/native';
import React, { useState } from 'react';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { DeviceAlerts } from '../components/DeviceAlerts';
import { PendingChanges } from '../components/PendingChanges';
import { Screen } from '../components/Screen';
import { Segmented } from '../components/Segmented';
import { LANGUAGES, restartApp, setLanguage, useTranslation, type Language } from '../localization';
import { useAppDispatch, useAppSelector } from '../store';
import { logout } from '../store/authSlice';
import { languageChanged } from '../store/settingsSlice';
import { requestReminderPermission } from '../notifications/notifier';
import { prefs } from '../storage/prefs';
import type { StackParamList } from '../navigation/RootNavigator';
import { useTheme, type SkinPreference, type ThemePreference } from '../theme/ThemeProvider';

export function ProfileScreen() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const me = useAppSelector((s) => s.auth.me);
  const { language, restartPending } = useAppSelector((s) => s.settings);
  const { preference, setPreference, skin, setSkin } = useTheme();
  const [busy, setBusy] = useState(false);
  const nav = useNavigation<NavigationProp<StackParamList>>();
  const [reminders, setReminders] = useState(prefs.reminders() ? 'on' : 'off');
  const [reminderNote, setReminderNote] = useState<string | null>(null);
  const pickReminders = async (v: 'on' | 'off') => {
    setReminderNote(null);
    if (v === 'on' && !(await requestReminderPermission().catch(() => false))) { setReminderNote(t('notify.denied')); return; }
    prefs.setReminders(v === 'on'); setReminders(v);
  };

  const pickLanguage = async (lang: Language) => {
    const restart = await setLanguage(lang);
    dispatch(languageChanged({ language: lang, restart }));
  };

  return (
    <Screen testID="screen-profile">
      <AppText variant="title">{me?.member.displayName}</AppText>
      <AppText tone="secondary">{me ? `${me.flat.name} · ${t(me.member.role === 'ADMIN' ? 'profile.admin' : 'profile.member')}` : ''}</AppText>

      <Button testID="btn-open-notifications" kind="secondary" title={t('inbox.title')} onPress={() => nav.navigate('Notifications')} />
      <Button testID="btn-open-groups" kind="secondary" title={t('groups.title')} onPress={() => nav.navigate('Groups')} />
      <Button testID="btn-open-reports" kind="secondary" title={t('reports.title')} onPress={() => nav.navigate('Reports')} />
      <Button testID="btn-open-rentomojo" kind="secondary" title={t('rm.title')} onPress={() => nav.navigate('Rentomojo')} />

      <Card>
        <AppText variant="heading">{t('settings.theme')}</AppText>
        <Segmented<ThemePreference> testID="theme" label={t('settings.theme')} value={preference} onChange={setPreference}
          options={[{ value: 'light', label: t('settings.light') }, { value: 'dark', label: t('settings.dark') }, { value: 'system', label: t('settings.system') }]} />
        <AppText variant="heading">{t('settings.look')}</AppText>
        <Segmented<SkinPreference> testID="skin" label={t('settings.look')} value={skin} onChange={setSkin}
          options={[{ value: 'supernova', label: t('settings.supernova') }, { value: 'doomsday', label: t('settings.doomsday') }]} />
      </Card>

      <Card>
        <AppText variant="heading">{t('settings.language')}</AppText>
        <Segmented<Language> testID="language" label={t('settings.language')} value={language}
          onChange={(l) => { pickLanguage(l).catch(() => undefined); }}
          options={(Object.keys(LANGUAGES) as Language[]).map((l) => ({ value: l, label: LANGUAGES[l].label }))} />
        {restartPending ? (
          <>
            <Banner tone="info" text={t('settings.restartNeeded')} />
            <Button testID="btn-restart" kind="secondary" title={t('settings.restartNow')} onPress={restartApp} />
          </>
        ) : null}
      </Card>

      <Card>
        <AppText variant="heading">{t('notify.setting')}</AppText>
        <AppText tone="secondary">{t('notify.settingHint')}</AppText>
        <Segmented<'on' | 'off'> testID="reminders" label={t('notify.setting')} value={reminders as 'on' | 'off'}
          onChange={(v) => { pickReminders(v).catch(() => undefined); }}
          options={[{ value: 'on', label: t('notify.on') }, { value: 'off', label: t('notify.off') }]} />
        {reminderNote ? <Banner tone="warning" text={reminderNote} /> : null}
      </Card>

      <DeviceAlerts />

      <PendingChanges />

      <Button testID="btn-logout" kind="danger" title={t('profile.logout')} loading={busy}
        onPress={() => { setBusy(true); dispatch(logout()).finally(() => setBusy(false)); }} />
    </Screen>
  );
}
