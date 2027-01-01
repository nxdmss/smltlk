import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { byId, type Product } from '../data/menu';
import { displayPrice } from '../basket';
import { colors, fonts } from '../theme';
import Icon from './Icon';

const slides = [
  { id: 'cappuccino', art: require('../../assets/menu/wide-cappuccino.jpg'), bg: '#B1E4F9' },
  { id: 'strawberry', art: require('../../assets/menu/wide-strawberry.jpg'), bg: '#FABDCC' },
  { id: 'bumble', art: require('../../assets/menu/wide-bumble.jpg'), bg: '#FA420D' },
];

export default function Feature({ width, onOpen }: { width: number; onOpen: (p: Product) => void }) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  const item = byId.get(slide.id)!;
  const titleSize = Math.min(34, width * (index === 1 ? 0.057 : 0.08));
  const go = (delta: number) => setIndex(i => (i + delta + slides.length) % slides.length);
  return (
    <View style={[s.hero, { width, minHeight: Math.max(114, width / 3.65), backgroundColor: slide.bg }]}>
      <Image key={slide.id} source={slide.art} resizeMode="cover" style={[StyleSheet.absoluteFill, {width:'100%',height:'100%'}]} />
      <Pressable accessibilityRole="button" accessibilityLabel={'Открыть ' + item.name}
        style={s.content} onPress={() => onOpen(item)}>
        <Text style={s.copy}>Выбор бариста</Text>
        <Text style={[s.title, { fontSize: titleSize, letterSpacing: -titleSize * 0.05 }]}>{item.name}</Text>
        <Text style={s.price}>{displayPrice(item)}</Text>
      </Pressable>
      <View style={s.buttons}>
        <Pressable accessibilityRole="button" accessibilityLabel="Предыдущий напиток" onPress={() => go(-1)} style={s.switch}>
          <Icon name="prev" color={colors.ink} size={19} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Следующий напиток" onPress={() => go(1)} style={s.switch}>
          <Icon name="next" color={colors.ink} size={19} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { overflow: 'hidden' },
  content: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 17, paddingVertical: 12, gap: 4 },
  title: { fontFamily: fonts.black, color: colors.ink },
  copy: { fontFamily: fonts.medium, fontSize: 15, letterSpacing: -0.5, color: colors.ink },
  price: { color: colors.ink, fontSize: 16, fontFamily: fonts.bold, letterSpacing: -0.4 },
  buttons: { position: 'absolute', left: '35%', bottom: 0, flexDirection: 'row' },
  switch: { width: 40, height: 44, justifyContent: 'center', alignItems: 'center' },
});
