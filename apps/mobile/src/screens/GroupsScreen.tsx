import { useNavigation, type NavigationProp } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chips } from '../components/Chips';
import { Screen } from '../components/Screen';
import { Segmented } from '../components/Segmented';
import { Empty, ErrorState, Loading } from '../components/States';
import { TextField } from '../components/TextField';
import { errorKey, useApi, useClient } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import type { StackParamList } from '../navigation/RootNavigator';
import { useAppSelector } from '../store';
import { spacing } from '../theme/tokens';
import { GROUP_KINDS, type GroupDto, type GroupKind } from '../types/api';
import { formatRupees } from '../utils/money';

/** Trips, movies and dinners. Only groups this member belongs to are ever listed. */
export function GroupsScreen() {
  const { t } = useTranslation();
  const api = useClient();
  const nav = useNavigation<NavigationProp<StackParamList>>();
  const meId = useAppSelector((s) => s.auth.me!.member.id);
  const groups = useApi<GroupDto[]>('/groups');
  const members = useMembers();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('TRIP');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true); setError(null);
    try {
      const g = await api.post<GroupDto>('/groups', { name: name.trim(), kind, memberIds: picked });
      setCreating(false); setName(''); setPicked([]); groups.reload();
      nav.navigate('Group', { id: g.id });
    } catch (e) { setError(t(errorKey(e), { defaultValue: errorKey(e) })); } finally { setBusy(false); }
  };
  return (
    <Screen testID="screen-groups">
      <AppText tone="secondary">{t('groups.hint')}</AppText>
      {!creating ? <Button testID="btn-new-group" title={t('groups.new')} onPress={() => setCreating(true)} /> : (
        <Card>
          <AppText variant="heading">{t('groups.new')}</AppText>
          <TextField testID="input-group-name" label={t('groups.name')} value={name} onChangeText={setName} maxLength={80} />
          <Segmented<GroupKind> testID="group-kind" label={t('groups.kind')} value={kind} onChange={setKind} options={GROUP_KINDS.map((k) => ({ value: k, label: t(`groups.kinds.${k}`) }))} />
          <AppText variant="label" tone="secondary">{t('groups.people')}</AppText>
          <Chips testID="group-people" multi label={t('groups.people')} options={members.active.filter((m) => m.id !== meId).map((m) => ({ value: m.id, label: m.displayName }))}
            selected={picked} onToggle={(v) => setPicked(picked.includes(v) ? picked.filter((x) => x !== v) : [...picked, v])} />
          {error ? <Banner tone="error" text={error} /> : null}
          <Button testID="btn-create-group" title={t('groups.create')} loading={busy} disabled={!name.trim()} onPress={() => { create().catch(() => undefined); }} />
          <Button kind="ghost" title={t('common.cancel')} onPress={() => setCreating(false)} />
        </Card>
      )}
      {groups.error && !groups.data ? <ErrorState message={groups.error} onRetry={groups.reload} />
        : !groups.data ? <Loading />
        : groups.data.length === 0 ? <Empty text={t('groups.empty')} />
        : groups.data.map((g) => {
          const mine = g.members.find((m) => m.memberId === meId)?.net ?? 0;
          return (
            <Pressable key={g.id} testID={`group-${g.id}`} accessibilityRole="button" onPress={() => nav.navigate('Group', { id: g.id })}>
              <Card>
                <AppText variant="heading">{g.name}</AppText>
                <AppText variant="caption" tone="secondary">{t(`groups.kinds.${g.kind}`)} · {t('groups.count', { count: g.members.length })}{g.status === 'CLOSED' ? ` · ${t('groups.closed')}` : ''}</AppText>
                <AppText amount style={styles.net}>{mine === 0 ? t('core.even') : mine < 0 ? t('core.owes', { amount: formatRupees(-mine) }) : t('core.isOwed', { amount: formatRupees(mine) })}</AppText>
              </Card>
            </Pressable>
          );
        })}
    </Screen>
  );
}

const styles = StyleSheet.create({ net: { marginTop: spacing.xs } });
