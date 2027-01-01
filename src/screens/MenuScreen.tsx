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
import { fonts, layout, themed, useColors } from '../theme';
import type { CartSummary } from '../types';
import { rubles } from '../utils';

type Props = {
  location: CoffeeShop; onLocations: () => void; onSettings: () => void;
  onOpen: (p: Product) => void; onCart: () => void;
  summary: CartSummary; favorites: string[]; toggle: (id: string) => void;
};

export default function MenuScreen({ location, onLocations, onSettings, onOpen, onCart, summary, favorites, toggle }: Props) {
  const s = useStyles();
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const width = Math.min(useWindowDimensions().width, layout.maxWidth);
  const desktop = width >= 800;
  const narrow = width < 375;
  const pad = desktop ? 32 : narrow ? 11 : 14;
  const contentWidth = width - pad * 2;
  const columns = width >= 1100 ? 5 : width >= 820 ? 4 : width >= 610 ? 3 : 2;
  const gap = desktop ? 18 : 10;
  const cardWidth = (contentWidth - gap * (columns - 1)) / columns;
  const [category, setCategory] = useState<MenuCategory>('all');
  const [onlySaved, setOnlySaved] = useState(false);
  const [search, setSearch] = useState('');
  const [showInput, setShowInput] = useState(false);
  const [list, setList] = useState(false);
  const [visible, setVisible] = useState(12);
  const scroll = useRef<ScrollView>(null);
  const query = search.trim();
  const products = menu.filter(p => (!onlySaved || favorites.includes(p.id)) &&
    (query ? matches(p, query) : category === 'all' || category === p.category));
  const banner = !onlySaved && !showInput && !query && category === 'all';
  const toTop = () => scroll.current?.scrollTo({ y: 0, animated: false });
  const reset = (saved = false) => {
    setSearch('');
    setShowInput(false);
    setOnlySaved(saved);
    setCategory('all');
    toTop();
  };
  const quantity = summary.quantity;
  const total = quantity && summary.total !== null ? rubles(summary.total) : undefined;
  const prompt = showInput && !desktop;
  const nav = [
    { text: 'Меню', active: !onlySaved, press: () => reset() },
    { text: 'Избранное', active: onlySaved, press: () => reset(!onlySaved) },
    { text: 'Кофейни', active: false, press: onLocations },
  ];
  const navSize = desktop ? 18 : Math.min(15, Math.max(12, width * 0.0355));
  const address = location.address.replace(/^ул\. /, '');
  return (
    <View style={[s.screen, { paddingTop: top }]}>
      <View style={[s.bar, { paddingHorizontal: pad, minHeight: desktop ? 72 : 58 }]}>
        <Pressable onPress={() => reset()} accessibilityRole="button" accessibilityLabel="Small Talk, всё меню" style={s.brand}>
          <BrandMark width={desktop ? 39 : narrow ? 24 : 27} />
        </Pressable>
        <View style={[s.nav, { gap: desktop ? 28 : narrow ? 8 : 11, marginLeft: desktop ? 26 : 9 }]}>
          {nav.map(item => (
            <Pressable key={item.text} onPress={item.press} style={[s.navItem, item.active && s.active]}
              accessibilityRole="button" accessibilityLabel={item.text} aria-selected={item.active}>
              <Text style={[s.navText, {fontSize: navSize}, item.active && s.navActive]}>{item.text}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Настройки" onPress={onSettings}
          style={[s.icon, narrow && s.smallIcon]}>
          <Icon name="settings" size={desktop ? 24 : 21} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Открыть корзину" onPress={onCart}
          style={[s.bag, narrow && s.smallIcon]}>
          <Icon name="bag" size={desktop ? 24 : 22} />
          {desktop && <Text style={s.cartText}>{total ?? 'Корзина'}</Text>}
          {quantity > 0 && !desktop && <Text style={s.cartCount}>{quantity}</Text>}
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
        <View style={[s.summary, { paddingHorizontal: pad }]}>
          {banner && (
            <Pressable accessibilityRole="button" accessibilityLabel={'Кофейня ' + location.address}
              onPress={onLocations} style={[s.pickup, desktop && s.pickupWide]}>
              <View style={s.pickupMeta}>
                <Text style={s.pickupText}>Самовывоз · ST-{coffeeShops.indexOf(location) + 1}</Text>
                <Text style={s.pickupText}>{location.schedule}</Text>
              </View>
              <View style={s.pickupMeta}>
                <Text style={[s.address, {fontSize: desktop ? Math.min(36, width * 0.033) : narrow ? 22 : 26}]}>{address}</Text>
                <Icon name="arrow" size={desktop ? 28 : 23} color={colors.ink} />
              </View>
            </Pressable>
          )}
          {banner && desktop && <Feature width={(contentWidth - 8) / 2} onOpen={onOpen} />}
        </View>
        <View style={[s.sticky, { paddingHorizontal: pad, paddingTop: desktop ? 18 : 9 }]}>
          <View style={s.titleRow}>
            {!prompt && (
              <Text accessibilityRole="header" style={[s.title, desktop && s.titleWide]}>
                {onlySaved ? 'Избранное' : 'Напитки'}
              </Text>
            )}
            {desktop || prompt ? (
              <View style={[s.searchBox, prompt && {flex: 1}]}>
                <Icon name="search" color={colors.muted} size={21} />
                <TextInput value={search} accessibilityLabel="Поиск напитков" autoFocus={prompt}
                  onChangeText={value => {
                    setSearch(value);
                    setCategory('all');
                    toTop();
                  }}
                  placeholder={onlySaved ? 'Поиск в избранном' : 'Найти напиток'} placeholderTextColor={colors.muted}
                  autoCorrect={false} returnKeyType="search" style={s.input} />
                {(prompt || search !== '') && <Pressable accessibilityRole="button" accessibilityLabel="Закрыть поиск"
                  style={s.icon} onPress={() => reset(onlySaved)}>
                  <Icon name="close" size={21} />
                </Pressable>}
              </View>
            ) : (
              <Pressable style={s.icon} accessibilityRole="button" accessibilityLabel="Искать напиток"
                onPress={() => {setShowInput(true); toTop();}}>
                <Icon name="search" size={23} />
              </Pressable>
            )}
            <Pressable style={s.viewMode} accessibilityRole="button" accessibilityLabel={list ? 'Плитки' : 'Список'}
              onPress={() => {setList(!list); toTop();}}>
              <Icon name={list ? 'grid' : 'list'} size={23} />
            </Pressable>
          </View>
          {!query && !onlySaved && (
            <CategoryTabs selected={category} wide={desktop} onSelect={id => {
              setCategory(id);
              toTop();
            }} />
          )}
        </View>
        <View style={[!list && s.grid, { paddingHorizontal: pad, columnGap: gap, rowGap: list ? 0 : desktop ? 24 : 14 }]}>
          {products.slice(0, visible).map(p => (
            <View key={p.id} style={list ? s.listRow : { width: cardWidth }}>
              <Pressable accessibilityRole="button" accessibilityLabel={p.name + ', ' + displayPrice(p)}
                style={({pressed}) => [s.product, list && s.listProduct, pressed && {opacity:0.72}]} onPress={() => onOpen(p)}>
                <View style={list ? s.thumbnail : undefined}><ProductVisual id={p.id} /></View>
                <View style={[s.details, list && s.listDetails]}>
                  <Text style={[s.name, desktop && s.nameWide]}>{p.name}</Text>
                  <Text style={[s.price, desktop && {fontSize: 17}, p.sizes[0].price === null && s.unpriced]}>{displayPrice(p)}</Text>
                </View>
                <View style={list ? s.listPlus : s.plus}>
                  <Icon name="plus" size={desktop ? 25 : 23} />
                </View>
              </Pressable>
              <View style={list ? s.listSave : s.save}>
                <Favorite name={p.name} saved={favorites.includes(p.id)} toggle={() => toggle(p.id)} onPhoto={!list} />
              </View>
            </View>
          ))}
        </View>
        {banner && !desktop && visible >= products.length && (
          <View style={{ marginTop: 18, paddingHorizontal: pad }}>
            <Feature width={contentWidth} onOpen={onOpen} />
          </View>
        )}
        {!products.length && (
          <View style={s.empty}>
            <Icon name={query ? 'search' : 'heart'} color={colors.red} size={34} />
            <Text style={s.emptyHeading}>{query ? 'Ничего не нашли' : 'Здесь будут любимые напитки'}</Text>
            <Text style={s.hint}>{query ? 'Попробуйте другое название или ингредиент.' : 'Нажимайте на сердечко рядом с напитком.'}</Text>
            <Pressable accessibilityRole="button" onPress={() => reset()} style={s.return}>
              <Text style={s.returnText}>Всё меню</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      {!!quantity && !desktop && <Action label="Корзина" count={quantity} value={total} onPress={onCart} />}
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center' },
  brand: { justifyContent: 'center', minHeight: 44 },
  nav: { flexDirection: 'row', marginRight: 'auto', alignSelf: 'stretch' },
  navItem: { justifyContent: 'center', paddingTop: 3, borderBottomWidth: 3, borderBottomColor: 'transparent', marginVertical: 5 },
  active: { borderBottomColor: colors.red },
  navText: { fontFamily: fonts.semibold, letterSpacing: -0.5, color: colors.secondary },
  navActive: { color: colors.text, fontFamily: fonts.black },
  icon: { height: 44, width: 40, alignItems: 'center', justifyContent: 'center' },
  bag: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 32, minHeight: 44, gap: 5 },
  smallIcon: { width: 32 },
  cartText: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.4, color: colors.text },
  cartCount: { fontFamily: fonts.bold, fontSize: 12, color: colors.redDeep, marginLeft: -3 },
  summary: { flexDirection: 'row', gap: 8 },
  pickup: { flex: 1, backgroundColor: colors.orange, paddingHorizontal: 15, paddingVertical: 14, gap: 8, justifyContent: 'center', minHeight: 92 },
  pickupWide: { paddingHorizontal: 22, gap: 10 },
  pickupMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  pickupText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink, letterSpacing: -0.5 },
  address: { flexShrink: 1, fontFamily: fonts.black, color: colors.ink, letterSpacing: -1.25 },
  sticky: { backgroundColor: colors.bg, paddingBottom: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  title: { fontFamily: fonts.black, fontSize: 27, letterSpacing: -1.35, color: colors.text, marginRight: 'auto' },
  titleWide: { fontSize: 38, letterSpacing: -1.9 },
  viewMode: { height: 44, width: 36, justifyContent: 'center', alignItems: 'flex-end' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderBottomWidth: 1, borderColor: colors.outline, width: 280 },
  input: { fontFamily: fonts.regular, flex: 1, fontSize: 16, minHeight: 44, color: colors.text, padding: 0, letterSpacing: -0.4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  product: { flex: 1 },
  details: { flex: 1, paddingTop: 8, gap: 4 },
  name: { color: colors.text, fontSize: 16, lineHeight: 20, fontFamily: fonts.bold, letterSpacing: -0.5 },
  nameWide: { fontSize: 19, lineHeight: 23, letterSpacing: -0.7 },
  save: { position: 'absolute', top: 0, right: 0 },
  price: { marginTop: 'auto', fontFamily: fonts.medium, fontSize: 15, lineHeight: 25, letterSpacing: -0.45, color: colors.secondary, paddingRight: 28 },
  unpriced: { fontSize: 13, lineHeight: 20, letterSpacing: -0.35 },
  plus: { position: 'absolute', right: 0, bottom: 0, height: 25, justifyContent: 'center' },
  listRow: { borderBottomWidth: 1, borderColor: colors.line, paddingVertical: 10 },
  listProduct: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  listDetails: { paddingTop: 0, gap: 2, marginRight: 36 },
  listPlus: { width: 28, alignItems: 'flex-end' },
  listSave: { position: 'absolute', right: 30, top: '50%', marginTop: -22 },
  thumbnail: { width: 62 },
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 46, gap: 10 },
  emptyHeading: { color: colors.text, fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.7, textAlign: 'center' },
  hint: { fontFamily: fonts.regular, fontSize: 15, color: colors.muted, textAlign: 'center' },
  return: { backgroundColor: colors.text, paddingHorizontal: 24, paddingVertical: 14, marginTop: 12 },
  returnText: { fontFamily: fonts.bold, fontSize: 15, color: colors.bg },
}));
