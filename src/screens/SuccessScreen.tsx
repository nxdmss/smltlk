import { useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { lineDetails, summarize } from '../basket';
import { Action } from '../components/Action';
import Icon from '../components/Icon';
import { OrderPage, OrderSummary } from '../components/OrderSummary';
import type { CoffeeShop } from '../data/locations';
import { colors, fonts } from '../theme';
import type { CartItem } from '../types';
import { rubles } from '../utils';

type Props = {
  items: CartItem[];
  location: CoffeeShop;
  pickupTime: string;
  onBack: () => void;
  onNewOrder: () => void;
};

function orderText(items: CartItem[], location: CoffeeShop, pickupTime: string) {
  const { total } = summarize(items);
  return [
    `${location.name} · ${location.address}`,
    `Хочу забрать ${pickupTime.toLowerCase()}.`,
    '',
    ...items.map(item => {
      const { product, details, price } = lineDetails(item);
      const drink = [product.name, details].filter(Boolean).join(' · ');
      return `${item.quantity} × ${drink} — ${price === null ? 'цена в кофейне' : rubles(price)}`;
    }),
    '',
    total === null ? 'Итоговую сумму уточню у бариста.' : `Итого ${rubles(total)}`,
    'Оплата в кофейне',
  ].join('\n');
}

function ShareOrder({ message }: { message: string }) {
  const canShare = Platform.OS !== 'web' || typeof navigator.share === 'function';
  const [result, setResult] = useState<'copied' | 'manual' | null>(null);

  async function send() {
    if (canShare) {
      try {
        await Share.share({ message });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
        // A failed share should never silently put an order on the clipboard.
      }
    } else if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(message);
        setResult('copied');
        return;
      } catch {
        // Clipboard permissions vary on mobile browsers and embedded pages.
      }
    }
    setResult('manual');
  }

  return (
    <View>
      <Pressable accessibilityRole="button" onPress={send} style={s.share}>
        <Icon name={result === 'copied' ? 'check' : 'share'} size={20} />
        <Text accessibilityLiveRegion="polite" style={s.shareText}>
          {result === 'copied' ? 'Заказ скопирован' : canShare ? 'Поделиться заказом' : 'Скопировать заказ'}
        </Text>
      </Pressable>
      {result === 'manual' && (
        <View style={s.manual}>
          <Text style={s.help}>Выделите и скопируйте текст заказа.</Text>
          <Text style={s.message} selectable>{message}</Text>
        </View>
      )}
    </View>
  );
}

export default function SuccessScreen({ items, location, pickupTime, onBack, onNewOrder }: Props) {
  return (
    <OrderPage title="Для бариста" onBack={onBack} action={<Action label="Новый заказ" onPress={onNewOrder} />}>
      <View style={s.ticket}>
        <Text style={s.shop}>{location.name}</Text>
        <Text style={s.address}>{location.address}</Text>
        <View style={s.time}>
          <Icon name="clock" size={18} />
          <Text style={s.when}>Забрать {pickupTime.toLowerCase()}</Text>
        </View>
        <View style={s.perforation}>
          <View style={s.cut} />
          <View style={s.rule} />
          <View style={s.cut} />
        </View>
        <OrderSummary items={items} />
      </View>
      <Text style={[s.help, s.guide]}>Покажите заказ бариста и оплатите его на кассе.</Text>
      <ShareOrder message={orderText(items, location, pickupTime)} />
    </OrderPage>
  );
}

const s = StyleSheet.create({
  ticket: { backgroundColor: colors.panel, padding: 18, borderRadius: 14, overflow: 'hidden' },
  shop: { color: colors.redDeep, fontFamily: fonts.bold, fontSize: 15 },
  address: { marginTop: 5, fontSize: 21, letterSpacing: -0.6, color: colors.text, fontFamily: fonts.black },
  time: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 14 },
  when: { flex: 1, color: colors.text, fontFamily: fonts.medium, fontSize: 16 },
  perforation: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -27, marginTop: 12, gap: 6 },
  cut: { backgroundColor: colors.bg, width: 18, height: 18, borderRadius: 9 },
  rule: { flex: 1, height: 1, backgroundColor: '#D5D5D2' },
  help: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  guide: { paddingHorizontal: 10, paddingVertical: 18, textAlign: 'center' },
  share: { flexDirection: 'row', gap: 10, minHeight: 52, justifyContent: 'center', alignItems: 'center',
    borderRadius: 14, borderColor: colors.line, borderWidth: 1.5 },
  shareText: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  manual: { gap: 8, marginTop: 16 },
  message: { color: colors.text, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
});
