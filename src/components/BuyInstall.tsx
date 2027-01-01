import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fonts, themed } from '../theme';

export const isBuy = Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname === '/buy/';
type InstallEvent = Event & { prompt(): Promise<{ outcome?: string } | void> };
let pending: InstallEvent | undefined;
let installed = false;

// Browsers offer a one-use prompt before the settings dialog is opened.
export function captureBuyInstall() {
  if (!isBuy) return;
  function offer(event: Event) {
    event.preventDefault();
    pending = event as InstallEvent;
  }
  function done() {
    pending = undefined;
    installed = true;
  }
  window.addEventListener('beforeinstallprompt', offer);
  window.addEventListener('appinstalled', done);
  return () => {
    window.removeEventListener('beforeinstallprompt', offer);
    window.removeEventListener('appinstalled', done);
  };
}

function installHelp() {
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    return 'В Safari нажмите «Поделиться» → «На экран “Домой”». Если есть пункт «Открывать как веб-приложение», включите его. Нажмите «Добавить».';
  if (/Android/.test(navigator.userAgent))
    return 'Откройте эту страницу в Chrome. Нажмите ⋮ → «Добавить на главный экран» → «Установить приложение».';
  return 'В Chrome или Edge нажмите значок установки в адресной строке. В Safari выберите «Файл» → «Добавить в Dock».';
}

export default function BuyInstall() {
  const s = useStyles();
  const [added, setAdded] = useState(installed);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;

  useEffect(() => {
    const done = () => setAdded(true);
    window.addEventListener('appinstalled', done);
    return () => window.removeEventListener('appinstalled', done);
  }, []);

  async function install() {
    const offer = pending;
    if (!offer) return setHelp(!help);
    pending = undefined;
    setHelp(false);
    try {
      const choice = await offer.prompt();
      if (choice?.outcome === 'accepted') setAdded(true);
    } catch {
      setHelp(true);
    }
  }

  async function logout() {
    if (busy) return;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('/api/buy-logout', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: '{}', signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      window.location.replace('/buy/');
    } catch {
      setError('Не удалось выйти из Buy. Проверьте соединение и попробуйте ещё раз.');
      setBusy(false);
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    <ScrollView style={s.section} contentContainerStyle={s.content}>
      {!standalone && !added && (
        <View>
          <Pressable accessibilityRole="button" onPress={install} style={s.install}>
            <Text style={s.label}>Установить Small Talk Buy</Text>
          </Pressable>
          {help && <Text accessibilityLiveRegion="polite" style={s.help}>{installHelp()}</Text>}
        </View>
      )}
      <Pressable accessibilityRole="button" onPress={logout} disabled={busy} style={s.exit}>
        <Text style={s.exitLabel}>{busy ? 'Выходим…' : 'Выйти из Buy'}</Text>
      </Pressable>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    </ScrollView>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  section: { flexGrow: 0, marginTop: 16 },
  content: { gap: 8 },
  install: { minHeight: 48, paddingHorizontal: 8, justifyContent: 'center', backgroundColor: colors.text },
  label: { color: colors.bg, fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.5, textAlign: 'center' },
  exit: { minHeight: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.panelSoft },
  exitLabel: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  help: { color: colors.secondary, fontSize: 14, fontFamily: fonts.regular, lineHeight: 20, marginVertical: 8 },
  error: { color: colors.redDeep, fontSize: 14, fontFamily: fonts.medium, lineHeight: 20 },
}));
