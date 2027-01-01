import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyFor, lineDetails, summarize } from '../basket';
import type { CoffeeShop } from '../data/locations';
import { colors, fonts } from '../theme';
import type { CartItem } from '../types';
import { rubles } from '../utils';
import AppHeader from './AppHeader';
import Icon from './Icon';

type PageProps = {
  title: string;
  onBack: () => void;
  action: ReactNode;
  children: ReactNode;
};

export function OrderPage({ title, onBack, action, children }: PageProps) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[s.page, { paddingTop: top }]}>
      <View style={s.header}><AppHeader title={title} onBack={onBack} /></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
        {children}
      </ScrollView>
      {action}
    </View>
  );
}

export function Pickup({ location, onChange }: { location: CoffeeShop; onChange?: () => void }) {
  const content = (
    <>
      <Icon name="pin" color={colors.red} />
      <View style={s.copy}>
        <Text style={s.address}>{location.address}</Text>
        <Text style={s.detail}>{location.name} · {location.schedule}</Text>
      </View>
    </>
  );
  return onChange ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`Сменить кофейню, ${location.address}`}
      onPress={onChange} style={s.location}>
      {content}
      <Icon name="next" size={18} />
    </Pressable>
  ) : <View style={s.location}>{content}</View>;
}

export function Total({ items }: { items: CartItem[] }) {
  const { total } = summarize(items);
  return (
    <View style={s.totalRow}>
      <Text style={s.total}>Итого</Text>
      <Text style={total === null ? s.unknown : s.total} accessibilityLiveRegion="polite">
        {total === null ? 'Уточните у бариста' : rubles(total)}
      </Text>
    </View>
  );
}

export function OrderSummary({ items }: { items: CartItem[] }) {
  return (
    <View>
      {items.map(item => {
        const { product, details, price } = lineDetails(item);
        return (
          <View key={keyFor(item)} style={s.line}>
            <Text style={s.quantity}>{item.quantity}×</Text>
            <View style={s.copy}>
              <Text style={s.name}>{product.name}</Text>
              {!!details && <Text style={s.detail}>{details}</Text>}
              {price === null && <Text style={s.detail}>Цена в кофейне</Text>}
            </View>
            {price !== null && <Text style={s.price}>{rubles(price)}</Text>}
          </View>
        );
      })}
      <Total items={items} />
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 640, backgroundColor: colors.bg },
  header: { paddingHorizontal: 18 },
  body: { paddingHorizontal: 18, paddingBottom: 16, flexGrow: 1 },
  location: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 14, backgroundColor: colors.panel },
  copy: { flex: 1, gap: 4 },
  address: { fontFamily: fonts.bold, fontSize: 16, color: colors.text, letterSpacing: -0.3 },
  detail: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: colors.muted },
  line: { flexDirection: 'row', gap: 10, paddingVertical: 13, borderBottomWidth: 1, borderColor: colors.line },
  quantity: { fontFamily: fonts.bold, fontSize: 17, color: colors.redDeep },
  name: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 21, letterSpacing: -0.3, color: colors.text },
  price: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: 16 },
  total: { color: colors.text, fontSize: 21, letterSpacing: -0.6, fontFamily: fonts.black },
  unknown: { color: colors.redDeep, fontFamily: fonts.semibold, fontSize: 15 },
});
