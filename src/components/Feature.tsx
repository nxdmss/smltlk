import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { byId, type Product } from '../data/menu';
import { displayPrice } from '../basket';
import { colors, fonts } from '../theme';
import Icon from './Icon';

const slides = [
  { id: 'bumble', text: 'Эспрессо, апельсин и лёд', title: 'Бамбл', bg: '#FA420D', color: '#FFF',
    art: require('../../assets/menu/hero-bumble.jpg'), wide: require('../../assets/menu/wide-bumble.jpg') },
  { id: 'strawberry', text: 'Матча, молоко и ягоды', title: 'Матча-клубника', bg: '#FABDCC', color: colors.text,
    art: require('../../assets/menu/hero-strawberry.jpg'), wide: require('../../assets/menu/wide-strawberry.jpg') },
  { id: 'cappuccino', text: 'Эспрессо и молочная пена', title: 'Капучино', bg: '#B1E4F9', color: colors.text,
    art: require('../../assets/menu/hero-cappuccino.jpg'), wide: require('../../assets/menu/wide-cappuccino.jpg') },
];

type Props = { width: number; onOpen: (p: Product) => void };
export default function Feature({ width, onOpen }: Props) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  const { color } = slide;
  const item = byId.get(slide.id)!;
  const wide = width >= 670;
  const large = width >= 910;
  const height = wide ? width / 3.41 : Math.max(168, width / 2.12);
  const titleScale = index === 1 ? 0.056 : index === 2 ? 0.084 : 0.108;
  const titleSize = Math.round(Math.min(wide ? 78 : 50, width * (wide ? Math.min(0.071, titleScale) : titleScale)));
  const inset = Math.round(width * 0.055);
  const go = (delta: number) => setIndex(i => (i + delta + slides.length) % slides.length);
  return (
    <View style={[s.hero, { height, borderRadius: wide ? 24 : 18, backgroundColor: slide.bg }]}>
      <Image key={slide.id} source={wide ? slide.wide : slide.art} resizeMode="cover" style={[StyleSheet.absoluteFill, {width:'100%',height:'100%'}]} />
      <Pressable accessibilityRole="button" accessibilityLabel={'Открыть ' + item.name}
        style={[s.content, { paddingLeft: inset, paddingBottom: wide ? 22 : 14 }]} onPress={() => onOpen(item)}>
        <Text style={[s.title, { color, fontSize: titleSize, letterSpacing: -titleSize * 0.04 }]}>{slide.title}</Text>
        <Text style={[s.copy, { color, fontSize: wide ? Math.min(22, width * 0.021) : 13,
          marginTop: wide ? 6 : 3, maxWidth: wide ? '60%' : '46%' }]}>{slide.text}</Text>
        <View style={[s.link, { marginTop: large ? 25 : 13, paddingHorizontal: wide ? 20 : 13, height: large ? 48 : 36 }]}>
          <Text style={[s.price, { fontSize: wide ? 18 : 14 }]}>{displayPrice(item)}</Text>
          <Icon name="arrow" size={wide ? 21 : 18} />
        </View>
      </Pressable>
      <View style={[s.dots, { left: inset - 4, bottom: large ? 14 : 1 }]}>
        {slides.map((banner, i) => (
          <Pressable key={banner.id} onPress={() => setIndex(i)} style={s.dotTouch}
            accessibilityRole="button" accessibilityLabel={'Баннер ' + banner.title} accessibilityState={{selected: i === index}}>
            <View style={[s.dot, { width: i === index ? 25 : 7, backgroundColor: color, opacity: i === index ? 1 : 0.48 }]} />
          </Pressable>
        ))}
      </View>
      <View style={[s.buttons, { bottom: wide ? 22 : 9, right: wide ? 24 : 9 }]}>
        {wide && <Pressable accessibilityRole="button" accessibilityLabel="Предыдущий напиток" onPress={() => go(-1)} style={s.switch}>
          <Icon name="prev" />
        </Pressable>}
        <Pressable accessibilityRole="button" accessibilityLabel="Следующий напиток" onPress={() => go(1)}
          style={[s.switch, !wide && s.small]} hitSlop={4}>
          <Icon name="next" size={wide ? 22 : 18} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { width: '100%', overflow: 'hidden' },
  content: { flex: 1, justifyContent: 'center', alignItems: 'flex-start' },
  title: { fontFamily: fonts.black },
  copy: { fontFamily: fonts.medium, letterSpacing: -0.3 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'white', borderRadius: 40 },
  price: { color: colors.text, fontFamily: fonts.bold, letterSpacing: -0.4 },
  dots: { flexDirection: 'row', position: 'absolute' },
  dotTouch: { paddingHorizontal: 4, height: 28, justifyContent: 'center' },
  dot: { height: 6, borderRadius: 4 },
  buttons: { position: 'absolute', gap: 8, flexDirection: 'row' },
  switch: { width: 44, height: 44, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.93)', justifyContent: 'center', alignItems: 'center' },
  small: { width: 33, height: 33 },
});
