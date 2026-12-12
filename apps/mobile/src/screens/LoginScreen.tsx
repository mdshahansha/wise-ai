import React, { useRef, useState } from 'react';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';
import { TextField, type TextFieldRef } from '../components/TextField';
import { useTranslation } from '../localization';
import { prefs } from '../storage/prefs';
import { useAppDispatch, useAppSelector } from '../store';
import { changeHost, login } from '../store/authSlice';
import { LedgerCore } from '../components/LedgerCore';
import { useTheme } from '../theme/ThemeProvider';
import { StyleSheet, View } from 'react-native';

export function LoginScreen() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { busy, error, hostUrl } = useAppSelector((s) => s.auth);
  const [username, setUsername] = useState(prefs.username());
  const [password, setPassword] = useState('');
  const pw = useRef<TextFieldRef>(null);
  const { skin } = useTheme();
  const submit = () => { if (username.trim() && password) dispatch(login({ username, password })).catch(() => undefined); };
  return (
    <Screen testID="screen-login" center>
      {skin === 'doomsday' && <View style={styles.core}><LedgerCore members={[]} flows={[]} size={220} assemble /></View>}
      <AppText variant="title">{t('login.title')}</AppText>
      <AppText tone="secondary" numberOfLines={1}>{hostUrl}</AppText>
      <Card>
        <TextField testID="input-username" label={t('login.username')} value={username} onChangeText={setUsername}
          autoCapitalize="none" autoCorrect={false} textContentType="username" autoComplete="username"
          returnKeyType="next" onSubmitEditing={() => pw.current?.focus()} />
        <TextField ref={pw} testID="input-password" label={t('login.password')} value={password} onChangeText={setPassword}
          secureTextEntry textContentType="password" autoComplete="current-password" returnKeyType="go" onSubmitEditing={submit} />
        {error ? <Banner testID="login-error" text={t(error, { defaultValue: error })} /> : null}
        <Button testID="btn-login" title={t('login.submit')} onPress={submit} loading={busy} disabled={!username.trim() || !password} />
      </Card>
      <Button testID="btn-change-host" kind="ghost" title={t('host.change')} onPress={() => dispatch(changeHost())} />
    </Screen>
  );
}

const styles = StyleSheet.create({ core: { alignItems: 'center' } });
