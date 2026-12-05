import React from 'react';
import { AppText } from '../components/AppText';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { useTranslation } from '../localization';
import { useAppDispatch, useAppSelector } from '../store';
import { changeHost, restoreSession } from '../store/authSlice';

/** Host unreachable at start-up. Phase 5 replaces this with the offline SQLite copy. */
export function OfflineScreen() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const hostUrl = useAppSelector((s) => s.auth.hostUrl);
  return (
    <Screen testID="screen-offline" center>
      <AppText variant="title">{t('host.unreachable')}</AppText>
      <AppText tone="secondary">{t('host.unreachableHint', { host: hostUrl ?? '' })}</AppText>
      <Button testID="btn-retry" title={t('common.retry')} onPress={() => { dispatch(restoreSession()).catch(() => undefined); }} />
      <Button kind="ghost" title={t('host.change')} onPress={() => dispatch(changeHost())} />
    </Screen>
  );
}
