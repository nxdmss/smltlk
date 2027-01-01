import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader from '../components/AppHeader';
import Icon from '../components/Icon';
import CoffeeMap from '../components/CoffeeMap';
import { coffeeShops, type CoffeeShop } from '../data/locations';
import { colors, fonts } from '../theme';
import { twoDigits } from '../utils';

type Props = {
  selected: CoffeeShop;
  onSelect: (shop: CoffeeShop) => void;
  onBack: () => void;
};

export default function LocationsScreen({ selected, onSelect, onBack }: Props) {
  const [map, setMap] = useState(false);
  const [choice, setChoice] = useState(selected);
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={[s.page, { paddingTop: top, paddingBottom: bottom + 12 }]}>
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
        <ScrollView showsVerticalScrollIndicator={false}>
          {coffeeShops.map((shop, index) => {
            const active = choice === shop;
            return (
              <Pressable key={shop.id} accessibilityRole="radio" accessibilityState={{checked:active}}
                onPress={() => setChoice(shop)} style={[s.row, active && s.active]}>
                <Text style={s.num}>{twoDigits(index + 1)}</Text>
                <View style={s.copy}>
                  <Text style={s.address}>{shop.address}</Text>
                  <Text style={s.time}>{shop.schedule}</Text>
                </View>
                {active && <Icon name="check" color={colors.red} />}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {map && <Text style={s.selection}>{choice.address} · {choice.schedule}</Text>}
      <Pressable accessibilityRole="button" onPress={() => onSelect(choice)} style={s.action}>
        <Text style={s.actionText}>Выбрать кофейню</Text>
        <Icon name="arrow" color={colors.white} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 640, paddingHorizontal: 18 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 50, marginBottom: 8 },
  city: { color: colors.muted, fontFamily: fonts.medium, fontSize: 16 },
  toggle: { gap: 7, flexDirection: 'row', alignItems: 'center', padding: 10, backgroundColor: colors.panel, borderRadius: 8 },
  label: { fontFamily: fonts.semibold, fontSize: 15 },
  map: { flex: 1, borderRadius: 16, overflow: 'hidden' },
  selection: { fontFamily: fonts.medium, marginVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: colors.panel, borderRadius: 14, marginBottom: 10, borderWidth: 1.5, borderColor: colors.panel },
  active: { backgroundColor: '#FFF5EF', borderColor: colors.red },
  num: { fontFamily: fonts.black, fontSize: 23, letterSpacing: -1, color: colors.red },
  copy: { flex: 1, gap: 4 },
  address: { color: colors.text, fontSize: 16, fontFamily: fonts.bold, letterSpacing: -0.3 },
  time: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.text, padding: 18, borderRadius: 14, marginTop: 10 },
  actionText: { color: colors.white, fontFamily: fonts.bold, fontSize: 17 },
});
