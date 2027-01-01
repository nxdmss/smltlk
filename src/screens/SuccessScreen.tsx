import { useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { lineDetails, summarize } from '../basket';
import { Action } from '../components/Action';
import Icon from '../components/Icon';
import { OrderPage, OrderSummary } from '../components/OrderSummary';
import type { CoffeeShop } from '../data/locations';
import { fonts, themed, useColors } from '../theme';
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
  const s = useStyles();
  const colors = useColors();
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
        <Icon name={result === 'copied' ? 'check' : 'share'} size={20}
          color={result === 'copied' ? colors.redDeep : colors.text} />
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
  const s = useStyles();
  return (
    <OrderPage title="Для бариста" onBack={onBack} action={<Action label="Новый заказ" onPress={onNewOrder} />}>
      <View style={s.pickup}>
        <Text style={s.address}>{location.name} · {location.address}</Text>
        <Text style={s.when}>Забрать {pickupTime.toLowerCase()}</Text>
      </View>
      <OrderSummary items={items} />
      <Text style={[s.help, s.guide]}>Покажите заказ бариста и оплатите его на кассе.</Text>
      <ShareOrder message={orderText(items, location, pickupTime)} />
    </OrderPage>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  pickup: { backgroundColor: colors.orange, padding: 16, gap: 8, marginBottom: 4 },
  address: { color: colors.ink, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, letterSpacing: -0.25 },
  when: { color: colors.ink, fontFamily: fonts.black, fontSize: 24, lineHeight: 28, letterSpacing: -1 },
  help: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, letterSpacing: -0.2 },
  guide: { paddingTop: 18, paddingBottom: 6 },
  share: { flexDirection: 'row', gap: 9, minHeight: 44, alignItems: 'center', alignSelf: 'flex-start' },
  shareText: { flexShrink: 1, color: colors.text, fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.4 },
  manual: { gap: 8, marginTop: 16 },
  message: { color: colors.text, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
}));
