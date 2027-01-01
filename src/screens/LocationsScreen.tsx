import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader from '../components/AppHeader';
import Icon from '../components/Icon';
import CoffeeMap from '../components/CoffeeMap';
import { coffeeShops, type CoffeeShop } from '../data/locations';
import { fonts, themed, useColors } from '../theme';

type Props = {
  selected: CoffeeShop;
  onSelect: (shop: CoffeeShop) => void;
  onBack: () => void;
};

export default function LocationsScreen({ selected, onSelect, onBack }: Props) {
  const [map, setMap] = useState(false);
  const [choice, setChoice] = useState(selected);
  const [touch, setTouch] = useState<CoffeeShop | null>(null);
  const { top, bottom } = useSafeAreaInsets();
  const colors = useColors();
  const s = useStyles();
  return (
    <View style={[s.page, { paddingTop: top, paddingBottom: Math.max(bottom, 12) }]}>
      <AppHeader title="Кофейни" onBack={onBack} />
      <View style={s.heading}>
        <Text style={s.city}>Кизилюрт</Text>
        {!!process.env.EXPO_PUBLIC_2GIS_KEY && (
          <Pressable accessibilityRole="button" onPress={() => setMap(v => !v)} style={s.toggle}>
            <Icon name={map ? 'list' : 'map'} size={19} />
            <Text style={s.label}>{map ? 'Список' : 'Карта'}</Text>
          </Pressable>
        )}
      </View>
      {map ? (
        <View style={s.map}>
          <CoffeeMap shops={coffeeShops} selectedId={choice.id} onSelect={setChoice} />
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.list}>
          {coffeeShops.map((shop, index) => {
            const active = (touch ?? choice).id === shop.id;
            return (
              <Pressable key={shop.id} accessibilityRole="radio" aria-checked={choice.id === shop.id}
                accessibilityLabel={'ST-' + (index + 1) + ', ' + shop.address + ', ' + shop.schedule}
                onPressIn={() => setTouch(shop)} onPressOut={() => setTouch(null)}
                onPress={() => setChoice(shop)} style={[s.row, active && s.active]}>
                <View style={s.meta}>
                  <Text style={s.num}>ST-{index + 1}</Text>
                  <Text style={s.time}>{shop.schedule}</Text>
                </View>
                <View style={s.addressRow}>
                  <Text style={s.address}>{shop.address}</Text>
                  {active && <Icon name="check" color={colors.ink} size={24} />}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {map && <Text style={s.selection}>{choice.address} · {choice.schedule}</Text>}
      <Pressable accessibilityRole="button" onPress={() => onSelect(choice)} style={s.action}>
        <Text style={s.actionText}>Выбрать кофейню</Text>
        <Icon name="arrow" color={colors.bg} />
      </Pressable>
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  page: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 640, paddingHorizontal: 14 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 40, marginBottom: 8 },
  city: { color: colors.muted, fontFamily: fonts.medium, fontSize: 16, letterSpacing: -0.5 },
  toggle: { gap: 7, flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  label: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  map: { flex: 1, overflow: 'hidden' },
  selection: { fontFamily: fonts.medium, marginVertical: 10, color: colors.text },
  list: { gap: 6 },
  row: { gap: 6, paddingHorizontal: 15, paddingTop: 13, paddingBottom: 12, minHeight: 84,
    backgroundColor: colors.orange, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  active: { backgroundColor: colors.aqua, borderBottomColor: colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  num: { fontFamily: fonts.bold, fontSize: 15, letterSpacing: -0.45, color: colors.ink },
  time: { color: colors.ink, fontFamily: fonts.medium, fontSize: 14, letterSpacing: -0.3 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  address: { flex: 1, color: colors.ink, fontSize: 21, fontFamily: fonts.black, letterSpacing: -0.95 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.text, minHeight: 52, paddingHorizontal: 16, marginTop: 10 },
  actionText: { color: colors.bg, fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.45 },
}));
