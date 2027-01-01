import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Action } from '../components/Action';
import { OrderPage, OrderSummary, Pickup } from '../components/OrderSummary';
import type { CoffeeShop } from '../data/locations';
import { fonts, themed } from '../theme';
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
  const s = useStyles();
  return (
    <OrderPage title="Оформление" onBack={onBack} action={<Action label="Показать бариста" onPress={onConfirm} />}>
      <Pickup location={location} />
      <Text accessibilityRole="header" style={s.heading}>Когда хотите забрать?</Text>
      <View style={s.times} accessibilityRole="radiogroup" accessibilityLabel="Время получения">
        {[10, 20, 30].map(minutes => {
          const time = `Через ${minutes} минут`;
          const active = time === pickupTime;
          return (
            <Pressable key={minutes} onPress={() => onTimeChange(time)} accessibilityRole="radio"
              aria-checked={active} accessibilityLabel={time}
              style={[s.option, active && s.selected]}>
              <Text style={[s.label, active && s.activeLabel]}>{minutes} мин</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.help}>Точное время подскажет бариста.</Text>
      <Text accessibilityRole="header" style={s.heading}>Ваш заказ</Text>
      <OrderSummary items={items} />
      <View style={s.note}>
        <Text style={s.payment}>Оплата в кофейне</Text>
        <Text style={s.help}>Покажите список на кассе. Приложение не отправляет заказ автоматически.</Text>
      </View>
    </OrderPage>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  heading: { marginTop: 22, color: colors.text, fontFamily: fonts.black, fontSize: 21, letterSpacing: -0.8 },
  times: { flexDirection: 'row', gap: 4, marginTop: 12, marginBottom: 8 },
  option: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panelSoft },
  selected: { backgroundColor: colors.text },
  label: { color: colors.secondary, fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.3 },
  activeLabel: { color: colors.bg, fontFamily: fonts.bold },
  help: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, letterSpacing: -0.2 },
  note: { marginTop: 22, paddingTop: 14, borderTopWidth: 1, borderColor: colors.line, gap: 4 },
  payment: { color: colors.text, fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.5 },
}));
