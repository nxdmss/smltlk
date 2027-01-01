import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { line, lineDetails } from '../basket';
import { Action, Counter } from '../components/Action';
import BrandMark from '../components/BrandMark';
import Icon from '../components/Icon';
import ProductVisual, { Favorite } from '../components/ProductVisual';
import { extras, type Extra, type Product } from '../data/menu';
import { fonts, themed, useColors } from '../theme';
import type { CartItem } from '../types';
import { rubles } from '../utils';

type Props = {
  product: Product; saved: boolean; toggle: () => void;
  onClose: () => void; onAdd: (item: CartItem) => void;
};

export default function ProductScreen({ product, saved, toggle, onClose, onAdd }: Props) {
  const s = useStyles();
  const colors = useColors();
  const { top, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [size, setSize] = useState(0);
  const [selected, setSelected] = useState<Extra[]>([]);
  const [quantity, setQuantity] = useState(1);
  const item = line(product, size, selected, quantity);
  const { price } = lineDetails(item);
  const desktop = width - left - right >= 720;
  const tea = product.id === 'teas';
  const optionsLabel = tea ? 'Сорт чая' : 'Размер';
  const variant = product.sizes[size];
  const photoSize = Math.min(width * 0.75, Math.max(156, height * (product.extras.length ? 0.29 : 0.38)), 344);
  const order = (
    <View>
      <View style={s.quantity}>
        <Text style={s.quantityLabel}>Количество</Text>
        <Counter quantity={quantity} min={1} onChange={delta => setQuantity(n => n + delta)} />
      </View>
      <Action label="В корзину" value={price === null ? undefined : rubles(price)} onPress={() => onAdd(item)} />
    </View>
  );

  return (
    <View style={[s.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
      <View style={[s.header, desktop && s.wideHeader]}>
        <View style={s.side}>
          <Pressable onPress={onClose} style={s.back} accessibilityRole="button" accessibilityLabel="Назад">
            <Icon name="back" size={23} />
            <Text style={s.backLabel}>Назад</Text>
          </Pressable>
        </View>
        <BrandMark width={desktop ? 38 : 28} />
        <View style={[s.side, s.end]}>
          <Favorite name={product.name} saved={saved} toggle={toggle} />
        </View>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.body, desktop && s.columns]}>
        <View style={desktop ? s.hero : { width: photoSize, alignSelf: 'center' }}>
          <ProductVisual id={product.id} />
        </View>
        <View style={desktop && s.panel}>
          <View style={s.details}>
            <View style={s.titleRow}>
              <Text accessibilityRole="header" style={[s.name, desktop && s.largeName]}>{product.name}</Text>
              {(tea || product.sizes.length === 1) && variant.price !== null && (
                <Text style={s.basePrice}>{rubles(variant.price)}</Text>
              )}
            </View>
            <Text style={s.description}>
              {product.sizes.length === 1 && !!variant.label && <Text style={s.volume}>{variant.label} · </Text>}
              {product.description}
            </Text>
            {price === null && <Text style={s.unknown}>Цену и наличие уточните в кофейне.</Text>}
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
          </View>
          {desktop && order}
        </View>
      </ScrollView>
      {!desktop && order}
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  screen: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 1080, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 14 },
  wideHeader: { minHeight: 76, paddingHorizontal: 28 },
  side: { flex: 1, alignItems: 'flex-start' },
  end: { alignItems: 'flex-end', paddingLeft: 11, marginRight: -11 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 7 },
  backLabel: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.5, color: colors.text },
  body: { flexGrow: 1, gap: 18, paddingVertical: 12, justifyContent: 'center' },
  columns: { flexDirection: 'row', alignItems: 'center', gap: 32, paddingHorizontal: 14, paddingBottom: 32 },
  hero: { width: '44%', maxWidth: 440 },
  panel: { flex: 1, maxWidth: 518, gap: 14 },
  details: { paddingHorizontal: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  name: { flex: 1, fontFamily: fonts.black, fontSize: 29, lineHeight: 33, letterSpacing: -1.3, color: colors.text },
  largeName: { fontSize: 36, lineHeight: 40, letterSpacing: -1.6 },
  basePrice: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.75, color: colors.text },
  description: { marginTop: 7, color: colors.secondary, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, letterSpacing: -0.25 },
  volume: { color: colors.text, fontFamily: fonts.semibold },
  heading: { marginTop: 20, marginBottom: 8, color: colors.text, fontFamily: fonts.black, fontSize: 20, letterSpacing: -0.75 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  choice: { flexGrow: 1, flexBasis: '45%', minHeight: 44, paddingVertical: 9, paddingHorizontal: 4,
    gap: 2, justifyContent: 'center', backgroundColor: colors.panelSoft },
  shortChoice: { flexBasis: '30%' },
  active: { backgroundColor: colors.text },
  choiceText: { color: colors.secondary, fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.3, textAlign: 'center' },
  choicePrice: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, textAlign: 'center' },
  selected: { color: colors.bg },
  unknown: { marginTop: 9, fontFamily: fonts.medium, fontSize: 15, color: colors.redDeep },
  extra: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingVertical: 6,
    borderTopWidth: 1, borderColor: colors.line },
  extraLabel: { flex: 1, color: colors.text, fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, letterSpacing: -0.3 },
  checked: { color: colors.redDeep, fontFamily: fonts.semibold },
  extraPrice: { color: colors.muted, fontFamily: fonts.medium, fontSize: 15, letterSpacing: -0.3 },
  quantity: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, paddingTop: 6,
    borderTopWidth: 1, borderColor: colors.line },
  quantityLabel: { flex: 1, color: colors.text, fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.5 },
}));
