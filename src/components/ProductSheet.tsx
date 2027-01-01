import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { extras, type Extra, type Product } from '../data/menu';
import { productImages } from '../data/productImages';
import { line, lineDetails } from '../basket';
import type { CartItem } from '../types';
import { colors, fonts } from '../theme';
import { rubles } from '../utils';
import { Action, Counter } from './Action';
import Icon from './Icon';
import { Favorite } from './ProductVisual';

type Props = {
  product: Product; saved: boolean; toggle: () => void;
  onClose: () => void; onAdd: (item: CartItem) => void;
};

export default function ProductSheet({ product, saved, toggle, onClose, onAdd }: Props) {
  const { top } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [size, setSize] = useState(0);
  const [selected, setSelected] = useState<Extra[]>([]);
  const [quantity, setQuantity] = useState(1);
  const item = line(product, size, selected, quantity);
  const { price } = lineDetails(item);
  const desktop = width >= 720;
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[s.backdrop, { paddingTop: top + 10, justifyContent: desktop ? 'center' : 'flex-end' }]}>
        <Pressable onPress={onClose} style={StyleSheet.absoluteFill} accessible={false} />
        <View style={[s.sheet, desktop && s.dialog]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
            <View style={[s.photo, { height: Math.min(width * 0.73, height * 0.34, 320) }]}>
              <Image source={productImages[product.id]} resizeMode="contain" style={s.image} />
            </View>
            <Text accessibilityRole="header" style={s.name}>{product.name}</Text>
            <Text style={s.description}>{product.description}</Text>
            {product.sizes.length > 1 ? (
              <>
                <Text style={s.heading}>{product.id === 'teas' ? 'Сорт чая' : 'Размер'}</Text>
                <View style={s.choices}>
                  {product.sizes.map((option, i) => (
                    <Pressable key={option.label} onPress={() => setSize(i)}
                      accessibilityRole="radio" accessibilityState={{checked:size === i}}
                      style={[s.choice, size === i && s.active]}>
                      <Text style={[s.choiceText, size === i && s.selected]}>{option.label}</Text>
                      {option.price !== null && product.id !== 'teas' && (
                        <Text style={[s.choicePrice, size === i && s.selected]}>{rubles(option.price)}</Text>
                      )}
                    </Pressable>
                  ))}
                </View>
              </>
            ) : product.sizes[0].label ? <Text style={s.volume}>{product.sizes[0].label}</Text> : null}
            {price === null && <Text style={s.unknown}>Цену и наличие уточните в кофейне.</Text>}
            {product.extras.length > 0 && <Text style={s.heading}>Добавки</Text>}
            {product.extras.map(key => {
              const active = selected.includes(key);
              return (
                <Pressable accessibilityRole="checkbox" accessibilityState={{checked:active}} key={key} style={s.extra}
                  onPress={() => setSelected(active ? selected.filter(x => x !== key) : [...selected, key])}>
                  <Text style={s.extraLabel}>{extras[key].label}</Text>
                  <Text style={s.extraPrice}>+{rubles(extras[key].price)}</Text>
                  <View style={[s.box, active && s.checked]}>
                    {active && <Icon name="check" size={17} color="white" />}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={s.quantity}>
            <Text style={s.quantityLabel}>Количество</Text>
            <Counter quantity={quantity} min={1} onChange={delta => setQuantity(n => n + delta)} />
          </View>
          <Action label="В корзину" value={price === null ? undefined : rubles(price)} onPress={() => onAdd(item)} />
          <View style={s.favorite}>
            <Favorite name={product.name} saved={saved} toggle={toggle} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={s.close}>
            <Icon name="close" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(23,18,14,0.46)' },
  sheet: { overflow: 'hidden', maxHeight: '100%', backgroundColor: 'white', width: '100%',
    maxWidth: 536, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  dialog: { borderRadius: 24, maxHeight: '95%' },
  close: { position: 'absolute', top: 12, right: 12, height: 44, width: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: 'white', borderRadius: 22 },
  favorite: { position: 'absolute', top: 12, left: 12, backgroundColor: 'white', borderRadius: 22 },
  body: { paddingHorizontal: 20, paddingBottom: 8 },
  photo: { alignItems: 'center', marginHorizontal: -20, backgroundColor: '#f3f0ed', marginBottom: 18 },
  image: { height: '100%', aspectRatio: 1 },
  name: { fontFamily: fonts.black, fontSize: 27, lineHeight: 31, letterSpacing: -1, color: colors.text },
  description: { marginTop: 6, color: colors.muted, fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  heading: { marginTop: 20, marginBottom: 8, fontFamily: fonts.bold, fontSize: 18, letterSpacing: -0.5 },
  volume: { marginTop: 10, color: colors.muted, fontFamily: fonts.semibold, fontSize: 14 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexGrow: 1, minHeight: 44, padding: 12, gap: 3, justifyContent: 'center', backgroundColor: colors.panelSoft, borderRadius: 12 },
  active: { backgroundColor: colors.text },
  choiceText: { fontFamily: fonts.semibold, fontSize: 15, textAlign: 'center' },
  choicePrice: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, textAlign: 'center' },
  selected: { color: 'white' },
  unknown: { marginTop: 12, fontFamily: fonts.medium, fontSize: 15, color: colors.redDeep },
  extra: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, borderBottomWidth: 1, borderColor: colors.line },
  extraLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 15 },
  extraPrice: { color: colors.muted, fontFamily: fonts.medium, fontSize: 15 },
  box: { height: 23, width: 23, borderRadius: 7, borderWidth: 1.5, borderColor: '#BCBDBD', alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.red, borderColor: colors.red },
  quantity: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8 },
  quantityLabel: { fontFamily: fonts.bold, fontSize: 16 },
});
