import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, themed, useColors } from '../theme';
import Icon from './Icon';

type ActionProps = { label: string; onPress: () => void; value?: string; count?: number };
export function Action({ label, onPress, value, count }: ActionProps) {
  const { bottom } = useSafeAreaInsets();
  const s = useStyles();
  const colors = useColors();
  return (
    <View style={[s.dock, { paddingBottom: Math.max(12, bottom) }]}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
        style={({pressed}) => [s.button, pressed && { opacity: 0.8 }]}>
        <Text style={s.label}>{label}{count !== undefined ? ' · ' + count : ''}</Text>
        {value ? <Text style={s.value}>{value}</Text> : <Icon name="arrow" color={colors.bg} />}
      </Pressable>
    </View>
  );
}

export function Counter({ quantity, onChange, min = 0 }: {
  quantity: number; onChange: (delta: number) => void; min?: number;
}) {
  const s = useStyles();
  const colors = useColors();
  return (
    <View style={s.counter}>
      <Pressable style={s.step} accessibilityRole="button" accessibilityLabel="Уменьшить количество"
        disabled={quantity <= min} onPress={() => onChange(-1)}>
        <Icon name="minus" size={21} color={quantity <= min ? colors.muted : colors.text} />
      </Pressable>
      <Text style={s.quantity}>{quantity}</Text>
      <Pressable style={s.step} accessibilityRole="button" accessibilityLabel="Увеличить количество"
        onPress={() => onChange(1)}>
        <Icon name="plus" size={21} />
      </Pressable>
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  dock: { backgroundColor: colors.bg, paddingTop: 10, paddingHorizontal: 14 },
  button: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.text, paddingHorizontal: 16, gap: 8 },
  label: { flex: 1, color: colors.bg, fontSize: 16, fontFamily: fonts.bold, letterSpacing: -0.5 },
  value: { color: colors.bg, fontSize: 16, fontFamily: fonts.bold },
  counter: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center' },
  step: { height: 44, width: 40, alignItems: 'center', justifyContent: 'center' },
  quantity: { fontFamily: fonts.bold, color: colors.text, fontSize: 16, minWidth: 22, textAlign: 'center' },
}));
