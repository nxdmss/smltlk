import { Image, Pressable, StyleSheet, View } from 'react-native';
import { productImages } from '../data/productImages';
import { colors } from '../theme';
import Icon from './Icon';

export function Favorite({ saved, toggle, name }: { saved: boolean; toggle: () => void; name: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={(saved ? 'Убрать из избранного ' : 'В избранное ') + name}
      accessibilityState={{ selected: saved }} onPress={toggle} style={s.heart}>
      <Icon name="heart" size={21} color={saved ? colors.red : colors.text} solid={saved} />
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
  photo: { width: '100%', aspectRatio: 1, backgroundColor: '#F3F0ED', overflow: 'hidden', borderRadius: 16 },
  heart: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
