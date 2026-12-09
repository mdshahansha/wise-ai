import React from 'react';
import { useTranslation } from '../localization';
import { useAppSelector } from '../store';
import { Banner } from './Banner';

/** Shows when the host is unreachable or writes are waiting to be sent. Hidden when all is in sync. */
export function SyncBanner() {
  const { t } = useTranslation();
  const { state, pending, failed } = useAppSelector((s) => s.sync);
  if (failed > 0) return <Banner testID="sync-banner" tone="error" text={t('sync.failed', { count: failed })} />;
  if (state === 'offline') return <Banner testID="sync-banner" tone="warning" text={pending ? t('sync.offlinePending', { count: pending }) : t('sync.offline')} />;
  if (state === 'syncing' || pending > 0) return <Banner testID="sync-banner" tone="info" text={t('sync.sending', { count: pending })} />;
  return null;
}
