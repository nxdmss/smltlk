import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { type Theme, fonts, themed } from '../theme';
import BuyInstall, { isBuy } from './BuyInstall';
import Icon from './Icon';

type Props = { theme: Theme; onChange: (choice: Theme) => void; onClose: () => void };
const options = [['light', 'Белая'], ['dark', 'Чёрная'], ['system', 'Системная']] as const;

export default function ThemeDialog({ theme, onChange, onClose }: Props) {
  const s = useStyles();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={[s.dialog, isBuy && s.buyDialog]} accessibilityViewIsModal>
          <View style={s.header}>
            <Text style={s.title} accessibilityRole="header">Настройки</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={s.close}>
              <Icon name="close" />
            </Pressable>
          </View>
          <Text style={s.label}>Тема</Text>
          <View style={s.group} accessibilityRole="radiogroup">
            {options.map(([id, label]) => (
              <Pressable key={id} accessibilityRole="radio" aria-checked={theme === id}
                onPress={() => onChange(id)} style={[s.option, theme === id && s.active]}>
                <Text style={[s.choice, theme === id && s.selected]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {isBuy && <BuyInstall />}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center', padding: 14 },
  dialog: { width: '100%', maxWidth: 430, padding: 16, paddingBottom: 22, backgroundColor: colors.bg },
  buyDialog: { maxHeight: '100%' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.black, fontSize: 24, letterSpacing: -1, color: colors.text },
  close: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-end' },
  label: { fontFamily: fonts.bold, fontSize: 17, color: colors.text, marginTop: 16, marginBottom: 10 },
  group: { flexDirection: 'row', gap: 3 },
  option: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 44, backgroundColor: colors.panelSoft },
  active: { backgroundColor: colors.text },
  choice: { fontFamily: fonts.semibold, fontSize: 14, letterSpacing: -0.5, color: colors.secondary },
  selected: { color: colors.bg },
}));
