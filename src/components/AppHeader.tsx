import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import BrandMark from './BrandMark';
import Icon from './Icon';

export default function AppHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onBack} style={s.back}>
        <Icon name="back" size={25} />
      </Pressable>
      <Text style={s.title}>{title}</Text>
      <BrandMark width={35} />
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, marginBottom: 8 },
  back: { height: 44, width: 36, justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontFamily: fonts.black, fontSize: 26, letterSpacing: -1 },
});
