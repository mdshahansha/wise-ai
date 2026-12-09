import React, { useState } from 'react';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';
import { TextField } from '../components/TextField';
import { useTranslation } from '../localization';
import { useAppDispatch, useAppSelector } from '../store';
import { connectHost } from '../store/authSlice';

/** First run: the address of the flat's host (Tailscale HTTPS name). */
export function HostScreen() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { busy, error } = useAppSelector((s) => s.auth);
  const [url, setUrl] = useState('');
  const submit = () => { dispatch(connectHost(url)).catch(() => undefined); };
  return (
    <Screen testID="screen-host" center>
      <AppText variant="display">FlatMate</AppText>
      <AppText tone="secondary">{t('host.intro')}</AppText>
      <Card>
        <TextField
          testID="input-host" label={t('host.address')} placeholder="https://flat-host.tailnet.ts.net:8443"
          value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url"
          returnKeyType="go" onSubmitEditing={submit} textContentType="URL"
        />
        {error ? <Banner testID="host-error" text={t(error)} /> : null}
        <Button testID="btn-connect" title={t('host.connect')} onPress={submit} loading={busy} disabled={!url.trim()} />
      </Card>
    </Screen>
  );
}
