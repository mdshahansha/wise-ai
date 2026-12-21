import React, { useState } from 'react';
import { errorKey, useApi, useClient } from '../hooks/useApi';
import { useTranslation } from '../localization';
import { requestReminderPermission } from '../notifications/notifier';
import { dropPushToken, PushUnavailable, turnOnPush } from '../notifications/push';
import { useAppSelector } from '../store';
import type { PushStatusDto } from '../types/api';
import { AppText } from './AppText';
import { Banner } from './Banner';
import { Button } from './Button';
import { Card } from './Card';
import { Segmented } from './Segmented';

/** Alerts for this phone only. Permission is asked for when the switch is turned on, never before. */
export function DeviceAlerts() {
  const { t } = useTranslation();
  const api = useClient();
  const host = useAppSelector((s) => s.auth.hostUrl)!;
  const status = useApi<PushStatusDto>('/push');
  const [note, setNote] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const s = status.data;
  const onOff = [{ value: 'on' as const, label: t('notify.on') }, { value: 'off' as const, label: t('notify.off') }];
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setNote(null);
    try { await fn(); if (ok) setNote({ tone: 'info', text: ok }); }
    catch (e) { setNote({ tone: 'warning', text: e instanceof PushUnavailable ? t('alerts.noBuild') : t(errorKey(e), { defaultValue: errorKey(e) }) }); }
    status.reload();
  };
  const toggle = (v: 'on' | 'off') => run(async () => {
    if (v === 'off') { await api.del('/push'); await dropPushToken(); return; }
    if (!(await requestReminderPermission().catch(() => false))) { setNote({ tone: 'warning', text: t('notify.denied') }); return; }
    await turnOnPush(host, false);
  });
  return (
    <Card>
      <AppText variant="heading">{t('alerts.title')}</AppText>
      <AppText tone="secondary">{t('alerts.hint')}</AppText>
      {s && !s.mobile ? <Banner testID="alerts-not-set-up" tone="info" text={t('alerts.notSetUp')} /> : null}
      {s?.mobile ? <Segmented<'on' | 'off'> testID="alerts" label={t('alerts.title')} value={s.on ? 'on' : 'off'} options={onOff} onChange={(v) => { toggle(v).catch(() => undefined); }} /> : null}
      {s?.mobile && s.on ? (
        <>
          <AppText variant="label">{t('alerts.details')}</AppText>
          <AppText variant="caption" tone="secondary">{t('alerts.detailsHint')}</AppText>
          <Segmented<'on' | 'off'> testID="alert-details" label={t('alerts.details')} value={s.showDetails ? 'on' : 'off'} options={onOff}
            onChange={(v) => { run(() => turnOnPush(host, v === 'on')).catch(() => undefined); }} />
          <Button kind="secondary" title={t('alerts.test')} onPress={() => { run(() => api.post('/push/test'), t('alerts.testSent')).catch(() => undefined); }} />
        </>
      ) : null}
      {note ? <Banner tone={note.tone} text={note.text} /> : null}
    </Card>
  );
}
