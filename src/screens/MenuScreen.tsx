import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { displayPrice } from '../basket';
import { Action } from '../components/Action';
import BrandMark from '../components/BrandMark';
import CategoryTabs from '../components/CategoryTabs';
import Feature from '../components/Feature';
import Icon from '../components/Icon';
import ProductVisual, { Favorite } from '../components/ProductVisual';
import { coffeeShops, type CoffeeShop } from '../data/locations';
import { matches, menu, type MenuCategory, type Product } from '../data/menu';
import { colors, fonts, layout } from '../theme';
import type { CartSummary } from '../types';
import { rubles } from '../utils';

type Props = {
  location: CoffeeShop; onLocations: () => void;
  onOpen: (p: Product) => void; onCart: () => void;
  summary: CartSummary; favorites: string[]; toggle: (id: string) => void;
};

export default function MenuScreen({ location, onLocations, onOpen, onCart, summary, favorites, toggle }: Props) {
  const { top, bottom } = useSafeAreaInsets();
  const width = Math.min(useWindowDimensions().width, layout.maxWidth);
  const desktop = width >= 800;
  const pad = desktop ? 32 : 16;
  const contentWidth = width - pad * 2;
  const columns = width >= 980 ? 4 : width >= 610 ? 3 : 2;
  const gap = desktop ? 22 : 12;
  const cardWidth = Math.floor((contentWidth - gap * (columns - 1)) / columns);
  const [category, setCategory] = useState<MenuCategory>('all');
  const [onlySaved, setOnlySaved] = useState(false);
  const [search, setSearch] = useState('');
  const [showInput, setShowInput] = useState(false);
  const [visible, setVisible] = useState(12);
  const scroll = useRef<ScrollView>(null);
  const query = search.trim();
  const products = menu.filter(p => (!onlySaved || favorites.includes(p.id)) &&
    (query ? matches(p, query) : category === 'all' || category === p.category));
  const banner = !onlySaved && !showInput && !query && category === 'all';
  const reset = (saved = false) => {
    setSearch('');
    setShowInput(false);
    setOnlySaved(saved);
    setCategory('all');
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const quantity = summary.quantity;
  const total = quantity && summary.total !== null ? rubles(summary.total) : undefined;
  const prompt = showInput && !desktop;
  return (
    <View style={[s.screen, { paddingTop: top }]}>
      <View style={[s.bar, { paddingHorizontal: pad, height: desktop ? 88 : 66, gap: desktop ? 20 : 6 }]}>
        <Pressable onPress={() => reset()} accessibilityRole="button" accessibilityLabel="Small Talk, всё меню" style={s.brand}>
          <BrandMark width={desktop ? 42 : 30} />
          {width >= 350 && (
            <Text style={[s.wordmark, !desktop && s.compactWordmark, width < 375 && {fontSize: 17}]}>Small Talk</Text>
          )}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={'Кофейня ' + location.address} onPress={onLocations} style={s.location}>
          {width >= 350 && <Icon name="pin" size={desktop ? 20 : 17} color={colors.red} />}
          <Text style={[s.address, !desktop && {fontSize: 14}]} numberOfLines={1}>
            {desktop ? location.address : 'ST-' + (coffeeShops.indexOf(location) + 1)}
          </Text>
          <Icon name="down" size={16} />
        </Pressable>
        <Pressable onPress={() => reset(!onlySaved)} style={s.icon}
          accessibilityRole="button" accessibilityLabel="Избранное" accessibilityState={{ selected: onlySaved }}>
          <Icon name="heart" size={desktop ? 24 : 22} color={onlySaved ? colors.red : colors.text} solid={onlySaved} />
          {favorites.length > 0 && !onlySaved && <View style={s.indicator} />}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Открыть корзину" onPress={onCart}
          style={[s.cart, !desktop && s.compactCart]}>
          <Icon name="bag" size={20} color="white" />
          {desktop && <Text style={s.cartText}>{total ?? 'Корзина'}</Text>}
          {quantity > 0 && <Text style={[s.badge, !desktop && s.smallBadge]}>{quantity}</Text>}
        </Pressable>
      </View>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={[1]} scrollEventThrottle={100}
        onScroll={e => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
          if (contentOffset.y + layoutMeasurement.height > contentSize.height - 950 && visible < products.length) {
            setVisible(n => n + 12);
          }
        }}
        contentContainerStyle={{ paddingBottom: bottom + 32 }}>
        <View style={{ paddingHorizontal: pad }}>
          {banner && <Feature width={contentWidth} onOpen={onOpen} />}
        </View>
        <View style={[s.sticky, { paddingHorizontal: pad, paddingTop: banner && desktop ? 30 : 14 }]}>
          <View style={s.titleRow}>
            {!prompt && (
              <View style={s.heading}>
                <Text accessibilityRole="header" style={[s.title, desktop && s.titleWide]}>{onlySaved ? 'Избранное' : 'Меню'}</Text>
                <Text style={s.count}>{products.length}</Text>
              </View>
            )}
            {desktop || prompt ? (
              <View style={[s.searchBox, prompt && {flex: 1}]}>
                <Icon name="search" color={colors.muted} size={20} />
                <TextInput value={search} accessibilityLabel="Поиск напитков" autoFocus={prompt}
                  onChangeText={value => {
                    setSearch(value);
                    setCategory('all');
                    scroll.current?.scrollTo({ y: 0, animated: false });
                  }}
                  placeholder={onlySaved ? 'Поиск в избранном' : 'Найти напиток'} placeholderTextColor={colors.muted}
                  autoCorrect={false} returnKeyType="search" style={s.input} />
                {(prompt || search !== '') && <Pressable accessibilityRole="button" accessibilityLabel="Закрыть поиск"
                  style={s.icon} onPress={() => reset(onlySaved)}>
                  <Icon name="close" size={19} />
                </Pressable>}
              </View>
            ) : (
              <Pressable style={s.icon} accessibilityRole="button" accessibilityLabel="Искать напиток"
                onPress={() => {setShowInput(true); scroll.current?.scrollTo({y: 0, animated: false});}}>
                <Icon name="search" size={24} />
              </Pressable>
            )}
          </View>
          {!query && !onlySaved && (
            <CategoryTabs selected={category} wide={desktop} onSelect={id => {
              setCategory(id);
              scroll.current?.scrollTo({ y: 0, animated: false });
            }} />
          )}
        </View>
        <View style={[s.grid, { paddingHorizontal: pad, columnGap: gap, rowGap: desktop ? 32 : 20 }]}>
          {products.slice(0, visible).map(p => (
            <View key={p.id} style={{width: cardWidth}}>
              <Pressable accessibilityRole="button" accessibilityLabel={p.name + ', ' + displayPrice(p)}
                style={({pressed}) => [s.product, pressed && {opacity:0.75}]} onPress={() => onOpen(p)}>
                <ProductVisual id={p.id} />
                <Text style={[s.name, desktop && s.nameWide]}>{p.name}</Text>
                <View style={s.action}>
                  <Text style={[s.price, desktop && {fontSize: 18}, p.sizes[0].price === null && s.unpriced]}>{displayPrice(p)}</Text>
                  <View style={[s.plus, desktop && s.plusWide]}>
                    <Icon name="plus" color="white" size={desktop ? 22 : 19} />
                  </View>
                </View>
              </Pressable>
              <View style={[s.save, desktop && {top: 6, right: 6}]}>
                <Favorite name={p.name} saved={favorites.includes(p.id)} toggle={() => toggle(p.id)} />
              </View>
            </View>
          ))}
        </View>
        {!products.length && (
          <View style={s.empty}>
            <Icon name={query ? 'search' : 'heart'} color={colors.red} size={36} />
            <Text style={s.emptyHeading}>{query ? 'Ничего не нашли' : 'Здесь будут любимые напитки'}</Text>
            <Text style={s.hint}>{query ? 'Попробуйте другое название или ингредиент.' : 'Нажимайте на сердечко рядом с напитком.'}</Text>
            <Pressable accessibilityRole="button" onPress={() => reset()} style={s.return}>
              <Text style={s.cartText}>Всё меню</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      {!!quantity && !desktop && <Action label="Корзина" count={quantity} value={total} onPress={onCart} />}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9, marginRight: 'auto', minHeight: 44 },
  wordmark: { fontFamily: fonts.black, fontSize: 30, letterSpacing: -1.25, color: colors.text },
  compactWordmark: { fontSize: 20, letterSpacing: -1 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, flexShrink: 1 },
  address: { color: colors.text, fontSize: 16, fontFamily: fonts.semibold, letterSpacing: -0.3, flexShrink: 1 },
  icon: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  indicator: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.red, position: 'absolute', top: 8, right: 6, borderWidth: 1, borderColor: 'white' },
  cart: { flexDirection: 'row', backgroundColor: colors.text, paddingHorizontal: 20, height: 46,
    borderRadius: 23, gap: 9, alignItems: 'center', justifyContent: 'center' },
  compactCart: { width: 42, height: 42, paddingHorizontal: 0 },
  cartText: { fontFamily: fonts.semibold, fontSize: 15, color: 'white' },
  badge: { fontSize: 12, fontFamily: fonts.bold, color: 'white', lineHeight: 20, borderRadius: 10,
    overflow: 'hidden', backgroundColor: colors.red, minWidth: 20, paddingHorizontal: 4, textAlign: 'center' },
  smallBadge: { position: 'absolute', top: -4, right: -5 },
  sticky: { backgroundColor: colors.bg, paddingBottom: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 9 },
  title: { fontFamily: fonts.black, fontSize: 30, letterSpacing: -1.4, color: colors.text },
  titleWide: { fontSize: 42, letterSpacing: -1.6 },
  count: { fontFamily: fonts.medium, fontSize: 16, color: colors.muted },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingLeft: 15, paddingRight: 4, borderRadius: 24, backgroundColor: colors.panelSoft, width: 280 },
  input: { fontFamily: fonts.regular, flex: 1, fontSize: 16, minHeight: 44, color: colors.text, padding: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  product: { flex: 1 },
  name: { color: colors.text, fontSize: 16, lineHeight: 20, fontFamily: fonts.bold, letterSpacing: -0.45, marginTop: 9, marginBottom: 4 },
  nameWide: { fontSize: 20, lineHeight: 24, letterSpacing: -0.6, marginTop: 14 },
  save: { position: 'absolute', top: 0, right: 0 },
  action: { flexDirection: 'row', marginTop: 'auto', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  price: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.35, color: colors.text },
  unpriced: { fontFamily: fonts.medium, color: colors.muted, fontSize: 13, flexShrink: 1 },
  plus: { borderRadius: 22, height: 34, width: 34, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  plusWide: { height: 40, width: 40 },
  empty: { alignItems: 'center', paddingHorizontal: 28, paddingTop: 50, gap: 10 },
  emptyHeading: { fontFamily: fonts.bold, fontSize: 21, textAlign: 'center' },
  hint: { fontFamily: fonts.regular, fontSize: 15, color: colors.muted, textAlign: 'center' },
  return: { backgroundColor: colors.text, paddingHorizontal: 24, paddingVertical: 15, borderRadius: 24, marginTop: 12 },
});
