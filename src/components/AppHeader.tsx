import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { fonts, themed } from '../theme';
import BrandMark from './BrandMark';
import Icon from './Icon';

export default function AppHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const s = useStyles();
  const wide = useWindowDimensions().width >= 800;
  return (
    <View style={[s.header, wide && { minHeight: 80 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onBack} style={s.back} hitSlop={4}>
        <Icon name="back" size={24} />
      </Pressable>
      <Text accessibilityRole="header" style={[s.title, wide && { fontSize: 36 }]}>{title}</Text>
      <BrandMark width={wide ? 38 : 27} />
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 62, marginBottom: 4 },
  back: { height: 44, width: 36, justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontFamily: fonts.black, fontSize: 27, letterSpacing: -1.35 },
}));
