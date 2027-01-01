import { StyleSheet, Text, View } from 'react-native';
import { keyFor, lineDetails, summarize } from '../basket';
import { Action, Counter } from '../components/Action';
import Icon from '../components/Icon';
import { OrderPage, Pickup, Total } from '../components/OrderSummary';
import ProductVisual from '../components/ProductVisual';
import type { CoffeeShop } from '../data/locations';
import { fonts, themed, useColors } from '../theme';
import type { CartItem } from '../types';
import { rubles } from '../utils';

type Props = {
  items: CartItem[];
  location: CoffeeShop;
  onBack: () => void;
  onLocations: () => void;
  onChange: (item: CartItem, delta: number) => void;
  onCheckout: () => void;
};

export default function CartScreen({ items, location, onBack, onLocations, onChange, onCheckout }: Props) {
  const s = useStyles();
  const colors = useColors();
  const { quantity, total } = summarize(items);
  const action = quantity ? (
    <Action label="К оформлению" value={total === null ? undefined : rubles(total)} onPress={onCheckout} />
  ) : <Action label="Открыть меню" onPress={onBack} />;

  return (
    <OrderPage title="Корзина" onBack={onBack} action={action}>
      <Pickup location={location} onChange={onLocations} />
      {quantity === 0 ? (
        <View style={s.empty}>
          <Icon name="bag" size={36} color={colors.red} />
          <Text style={s.heading}>Корзина пока пуста</Text>
          <Text style={s.hint}>Добавьте напитки из меню.</Text>
        </View>
      ) : (
        <>
          {items.map(item => {
            const { product, details, price } = lineDetails(item);
            return (
              <View key={keyFor(item)} style={s.row}>
                <View style={s.thumb}><ProductVisual id={product.id} /></View>
                <View style={s.copy}>
                  <Text style={s.name}>{product.name}</Text>
                  {!!details && <Text style={s.hint}>{details}</Text>}
                  <View style={s.controls}>
                    <Counter quantity={item.quantity} onChange={delta => onChange(item, delta)} />
                    <Text style={price === null ? s.hint : s.price}>
                      {price === null ? 'Цена в кофейне' : rubles(price)}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
          <Total items={items} />
        </>
      )}
    </OrderPage>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line },
  thumb: { width: '27%', maxWidth: 112 },
  copy: { flex: 1, gap: 3 },
  name: { color: colors.text, fontFamily: fonts.bold, fontSize: 18, lineHeight: 22, letterSpacing: -0.55 },
  hint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, letterSpacing: -0.2 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  price: { color: colors.text, fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 36 },
  heading: { color: colors.text, fontFamily: fonts.black, fontSize: 23, letterSpacing: -0.9, textAlign: 'center' },
}));
