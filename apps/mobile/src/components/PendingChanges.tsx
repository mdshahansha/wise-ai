import React, { useCallback, useEffect, useState } from 'react';
import { localStore, type OutboxEntry } from '../offline/localStore';
import { discardEntry, retryEntry, syncNow } from '../offline/syncEngine';
import { useTranslation } from '../localization';
import { useAppSelector } from '../store';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { Row } from './Row';

/** Writes saved on this phone and not yet on the host. Failed ones can be retried or discarded. */
export function PendingChanges() {
  const { t } = useTranslation();
  const { pending, failed, state, lastSyncedAt } = useAppSelector((s) => s.sync);
  const [items, setItems] = useState<OutboxEntry[]>([]);
  const load = useCallback(() => { localStore.outboxList().then(setItems, () => setItems([])); }, []);
  useEffect(load, [load, pending, failed]);

  return (
    <Card>
      <AppText variant="heading">{t('sync.title')}</AppText>
      <AppText tone="secondary">
        {state === 'offline' ? t('sync.offline') : lastSyncedAt ? t('sync.lastSynced', { time: new Date(lastSyncedAt).toLocaleTimeString() }) : t('sync.online')}
      </AppText>
      {items.length === 0 ? <AppText tone="secondary">{t('sync.nothingPending')}</AppText> : items.map((i, idx) => (
        <Row key={i.id} testID={`outbox-${i.id}`} title={i.label} subtitle={i.status === 'failed' ? i.lastError ?? t('sync.rejected') : t('sync.waiting')}
          divider={idx < items.length - 1}
          end={i.status === 'failed' ? (
            <>
              <Button kind="ghost" title={t('common.retry')} onPress={() => { retryEntry(i.id).finally(load); }} />
              <Button kind="ghost" title={t('sync.discard')} onPress={() => { discardEntry(i.id).finally(load); }} />
            </>
          ) : undefined} />
      ))}
      <Button testID="btn-sync-now" kind="secondary" title={t('sync.syncNow')} onPress={() => { syncNow().finally(load); }} />
    </Card>
  );
}
