import { Image, Pressable, StyleSheet, View } from 'react-native';
import { productImages } from '../data/productImages';
import { colors, useColors } from '../theme';
import Icon from './Icon';

export function Favorite({ saved, toggle, name, onPhoto = true }: { onPhoto?: boolean; saved: boolean; toggle: () => void; name: string }) {
  const palette = useColors();
  const ink = onPhoto ? colors : palette;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={(saved ? 'Убрать из избранного ' : 'В избранное ') + name}
      aria-selected={saved} onPress={toggle} style={s.heart}>
      <Icon name="heart" size={21} color={saved ? ink.red : ink.text} solid={saved} />
    </Pressable>
  );
}
export default function ProductVisual({ id }: { id: string }) {
  return (
    <View style={s.photo}>
      <Image source={productImages[id]} resizeMode="cover" style={[StyleSheet.absoluteFill, {width:'100%',height:'100%'}]} />
    </View>
  );
}
const s = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 1, backgroundColor: '#F3F0ED', overflow: 'hidden' },
  heart: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
