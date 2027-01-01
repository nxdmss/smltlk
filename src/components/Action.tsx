import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import Icon from './Icon';

type ActionProps = { label: string; onPress: () => void; value?: string; count?: number };
export function Action({ label, onPress, value, count }: ActionProps) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[s.dock, { paddingBottom: Math.max(12, bottom) }]}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
        style={({pressed}) => [s.button, pressed && { opacity: 0.8 }]}>
        {count !== undefined && <Text style={s.count}>{count}</Text>}
        <Text style={s.label}>{label}</Text>
        {value ? <Text style={s.value}>{value}</Text> : <Icon name="arrow" color="white" />}
      </Pressable>
    </View>
  );
}

export function Counter({ quantity, onChange, min = 0 }: {
  quantity: number; onChange: (delta: number) => void; min?: number;
}) {
  return (
    <View style={s.counter}>
      <Pressable style={s.step} accessibilityRole="button" accessibilityLabel="Уменьшить количество"
        disabled={quantity <= min} onPress={() => onChange(-1)}>
        <Icon name="minus" size={18} color={quantity <= min ? '#B4B4B4' : colors.text} />
      </Pressable>
      <Text style={s.quantity}>{quantity}</Text>
      <Pressable style={s.step} accessibilityRole="button" accessibilityLabel="Увеличить количество"
        onPress={() => onChange(1)}>
        <Icon name="plus" size={18} />
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  dock: { backgroundColor: colors.bg, paddingTop: 10, paddingHorizontal: 16 },
  button: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.text, paddingHorizontal: 18, borderRadius: 14, gap: 10 },
  count: { color: colors.white, fontFamily: fonts.bold, fontSize: 15, backgroundColor: colors.red,
    paddingHorizontal: 9, lineHeight: 28, borderRadius: 9, overflow: 'hidden' },
  label: { flex: 1, color: colors.white, fontSize: 16, fontFamily: fonts.bold, letterSpacing: -0.3 },
  value: { color: colors.white, fontSize: 16, fontFamily: fonts.bold },
  counter: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', backgroundColor: colors.panelSoft, borderRadius: 12 },
  step: { height: 42, width: 40, alignItems: 'center', justifyContent: 'center' },
  quantity: { fontFamily: fonts.bold, fontSize: 15, minWidth: 18, textAlign: 'center' },
});
