import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Action } from '../components/Action';
import { OrderPage, OrderSummary, Pickup } from '../components/OrderSummary';
import type { CoffeeShop } from '../data/locations';
import { colors, fonts } from '../theme';
import type { CartItem } from '../types';

type Props = {
  items: CartItem[];
  location: CoffeeShop;
  onBack: () => void;
  pickupTime: string;
  onTimeChange: (time: string) => void;
  onConfirm: () => void;
};

export default function CheckoutScreen({ items, location, onBack, pickupTime, onTimeChange, onConfirm }: Props) {
  return (
    <OrderPage title="Оформление" onBack={onBack} action={<Action label="Показать бариста" onPress={onConfirm} />}>
      <Pickup location={location} />
      <Text style={s.heading}>Когда хотите забрать?</Text>
      <View style={s.times} accessibilityRole="radiogroup">
        {[10, 20, 30].map(minutes => {
          const time = `Через ${minutes} минут`;
          const active = time === pickupTime;
          return (
            <Pressable key={minutes} onPress={() => onTimeChange(time)} accessibilityRole="radio"
              accessibilityState={{ checked: active }} accessibilityLabel={time}
              style={[s.option, active && s.selected]}>
              <Text style={[s.label, active && s.activeLabel]}>{minutes} мин</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.help}>Точное время подскажет бариста.</Text>
      <Text style={s.heading}>Ваш заказ</Text>
      <OrderSummary items={items} />
      <View style={s.note}>
        <Text style={s.payment}>Оплата в кофейне</Text>
        <Text style={s.help}>Покажите список на кассе. Приложение не отправляет заказ автоматически.</Text>
      </View>
    </OrderPage>
  );
}

const s = StyleSheet.create({
  heading: { marginTop: 24, color: colors.text, fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.5 },
  times: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 8 },
  option: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.panel, borderWidth: 1.5, borderColor: colors.panel, borderRadius: 14 },
  selected: { backgroundColor: '#FFF5EF', borderColor: colors.red },
  label: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  activeLabel: { color: colors.redDeep },
  help: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  note: { marginTop: 24, borderRadius: 14, padding: 16, gap: 5, backgroundColor: colors.panel },
  payment: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
});
