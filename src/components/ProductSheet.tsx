import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { extras, type Extra, type Product } from '../data/menu';
import { line, lineDetails } from '../basket';
import type { CartItem } from '../types';
import { fonts, themed, useColors } from '../theme';
import { rubles } from '../utils';
import { Action, Counter } from './Action';
import Icon from './Icon';
import ProductVisual, { Favorite } from './ProductVisual';

type Props = {
  product: Product; saved: boolean; toggle: () => void;
  onClose: () => void; onAdd: (item: CartItem) => void;
};

export default function ProductSheet({ product, saved, toggle, onClose, onAdd }: Props) {
  const s = useStyles();
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [size, setSize] = useState(0);
  const [selected, setSelected] = useState<Extra[]>([]);
  const [quantity, setQuantity] = useState(1);
  const item = line(product, size, selected, quantity);
  const { price } = lineDetails(item);
  const desktop = width >= 720;
  const tea = product.id === 'teas';
  const optionsLabel = tea ? 'Сорт чая' : 'Размер';
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[s.backdrop, { paddingTop: top + 10, justifyContent: desktop ? 'center' : 'flex-end' }]}>
        <Pressable onPress={onClose} style={StyleSheet.absoluteFill} accessible={false} />
        <View style={[s.sheet, desktop && s.dialog]}>
          <View style={s.header}>
            <Text accessibilityRole="header" style={[s.name, width < 360 && s.smallName]}>{product.name}</Text>
            <Favorite name={product.name} saved={saved} toggle={toggle} onPhoto={false} />
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={s.close}>
              <Icon name="close" size={23} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
            <View style={s.intro}>
              <View style={s.photo}><ProductVisual id={product.id} /></View>
              <View style={s.copy}>
                <Text style={s.description}>{product.description}</Text>
                {product.sizes.length === 1 && !!product.sizes[0].label && (
                  <Text style={s.volume}>{product.sizes[0].label}</Text>
                )}
              </View>
            </View>
            {product.sizes.length > 1 && (
              <>
                <Text accessibilityRole="header" style={s.heading}>{optionsLabel}</Text>
                <View style={s.choices} accessibilityRole="radiogroup" accessibilityLabel={optionsLabel}>
                  {product.sizes.map((option, i) => (
                    <Pressable key={option.label} onPress={() => setSize(i)}
                      accessibilityRole="radio" aria-checked={size === i}
                      style={[s.choice, tea && i < 3 && s.shortChoice, size === i && s.active]}>
                      <Text style={[s.choiceText, size === i && s.selected]}>{option.label}</Text>
                      {option.price !== null && !tea && (
                        <Text style={[s.choicePrice, size === i && s.selected]}>{rubles(option.price)}</Text>
                      )}
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            {price === null && <Text style={s.unknown}>Цену и наличие уточните в кофейне.</Text>}
            {product.extras.length > 0 && <Text accessibilityRole="header" style={s.heading}>Добавки</Text>}
            {product.extras.map(key => {
              const active = selected.includes(key);
              return (
                <Pressable accessibilityRole="checkbox" aria-checked={active} key={key} style={s.extra}
                  onPress={() => setSelected(active ? selected.filter(x => x !== key) : [...selected, key])}>
                  <Text style={[s.extraLabel, active && s.checked]}>{extras[key].label}</Text>
                  <Text style={s.extraPrice}>+{rubles(extras[key].price)}</Text>
                  <Icon name={active ? 'check' : 'plus'} size={21} color={active ? colors.redDeep : colors.text} />
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={s.quantity}>
            <Text style={s.quantityLabel}>Количество</Text>
            <Counter quantity={quantity} min={1} onChange={delta => setQuantity(n => n + delta)} />
          </View>
          <Action label="В корзину" value={price === null ? undefined : rubles(price)} onPress={() => onAdd(item)} />
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', backgroundColor: colors.backdrop },
  sheet: { maxHeight: '100%', backgroundColor: colors.bg, width: '100%', maxWidth: 536 },
  dialog: { maxHeight: '95%' },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 3, paddingTop: 12, paddingBottom: 10 },
  name: { flex: 1, fontFamily: fonts.black, fontSize: 26, lineHeight: 30, letterSpacing: -1.05, color: colors.text },
  smallName: { fontSize: 23, lineHeight: 27 },
  close: { height: 44, width: 44, justifyContent: 'center', alignItems: 'center' },
  body: { paddingHorizontal: 14, paddingBottom: 10 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  photo: { width: '36%', maxWidth: 154 },
  copy: { flex: 1, gap: 8 },
  description: { color: colors.secondary, fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, letterSpacing: -0.25 },
  volume: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.3 },
  heading: { marginTop: 18, marginBottom: 8, color: colors.text, fontFamily: fonts.black, fontSize: 20, letterSpacing: -0.75 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  choice: { flexGrow: 1, flexBasis: '45%', minHeight: 44, paddingVertical: 9, paddingHorizontal: 4,
    gap: 2, justifyContent: 'center', backgroundColor: colors.panelSoft },
  shortChoice: { flexBasis: '30%' },
  active: { backgroundColor: colors.text },
  choiceText: { color: colors.secondary, fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.3, textAlign: 'center' },
  choicePrice: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, textAlign: 'center' },
  selected: { color: colors.bg },
  unknown: { marginTop: 12, fontFamily: fonts.medium, fontSize: 15, color: colors.redDeep },
  extra: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 6,
    borderTopWidth: 1, borderColor: colors.line },
  extraLabel: { flex: 1, color: colors.text, fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, letterSpacing: -0.3 },
  checked: { color: colors.redDeep, fontFamily: fonts.semibold },
  extraPrice: { color: colors.muted, fontFamily: fonts.medium, fontSize: 15, letterSpacing: -0.3 },
  quantity: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 14,
    paddingTop: 6, borderTopWidth: 1, borderColor: colors.line },
  quantityLabel: { flex: 1, color: colors.text, fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.5 },
}));
