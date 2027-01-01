import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action } from '../components/Action';
import BrandMark from '../components/BrandMark';
import CategoryTabs from '../components/CategoryTabs';
import Feature from '../components/Feature';
import Icon from '../components/Icon';
import ProductVisual from '../components/ProductVisual';
import { coffeeShops, type CoffeeShop } from '../data/locations';
import { menu, type MenuCategory, type Product } from '../data/menu';
import { fonts, layout, themed, useColors } from '../theme';
import type { CartSummary } from '../types';

type Props = {
  location: CoffeeShop; onLocations: () => void; onSettings: () => void;
  onOpen: (p: Product) => void; onCart: () => void;
  summary: CartSummary; favorites: string[];
};

export default function MenuScreen({ location, onLocations, onSettings, onOpen, onCart, summary, favorites }: Props) {
  const s = useStyles();
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const { width: windowWidth, height } = useWindowDimensions();
  const width = Math.min(windowWidth, layout.maxWidth);
  const desktop = width >= 800;
  const narrow = width < 375;
  const pad = desktop ? 32 : narrow ? 11 : 14;
  const contentWidth = width - pad * 2;
  const gridWidth = Math.min(contentWidth, 920);
  const gap = desktop ? 48 : narrow ? 12 : 20;
  const cardWidth = (gridWidth - gap) / 2;
  const photoSize = Math.min(cardWidth * 0.9, 280);
  const [category, setCategory] = useState<MenuCategory>('all');
  const [onlySaved, setOnlySaved] = useState(false);
  const [list, setList] = useState(false);
  // Always render enough rows to allow scrolling, even on tall screens.
  const [limit, setLimit] = useState(12);
  const visible = Math.max(limit, list ? Math.ceil(height / 76) : 2 * Math.ceil(height / photoSize));
  const scroll = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const pickupHeight = useRef(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [tabsHeight, setTabsHeight] = useState(0);
  const bottomPadding = bottom + 32;
  // Reserve enough height for sticky tabs even in short categories.
  const minHeight = onlySaved ? 0 : Math.max(0, viewportHeight - tabsHeight - bottomPadding);
  const products = onlySaved
    ? menu.filter(p => favorites.includes(p.id))
    : category === 'all' ? menu : menu.filter(p => p.category === category);
  const toTop = () => scroll.current?.scrollTo({ y: 0, animated: false });
  const selectCategory = (id: MenuCategory) => {
    setCategory(id);
    // Keep the pickup and tabs in place, even if the tabs are already sticky.
    if (scrollY.current > pickupHeight.current) {
      scroll.current?.scrollTo({ y: pickupHeight.current, animated: false });
    }
  };
  const reset = (saved = false) => {
    setOnlySaved(saved);
    setCategory('all');
    toTop();
  };
  const quantity = summary.quantity;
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
            <Pressable key={item.text} onPress={item.press} style={s.navItem}
              accessibilityRole="button" accessibilityLabel={item.text} aria-selected={item.active}>
              <View style={[s.navLabel, item.active && s.active]}>
                <Text style={[s.navText, {fontSize: navSize}, item.active && s.navActive]}>{item.text}</Text>
              </View>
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
          {desktop && <Text style={s.cartText}>Корзина{quantity > 0 ? ' · ' + quantity : ''}</Text>}
          {quantity > 0 && !desktop && <Text style={s.cartCount}>{quantity}</Text>}
        </Pressable>
      </View>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]} scrollEventThrottle={32}
        onLayout={e => setViewportHeight(e.nativeEvent.layout.height)}
        onScroll={e => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
          scrollY.current = contentOffset.y;
          if (contentOffset.y + layoutMeasurement.height > contentSize.height - 950 && visible < products.length) {
            setLimit(visible + 12);
          }
        }}
        contentContainerStyle={{ paddingBottom: bottomPadding }}>
        <View style={[s.summary, { paddingHorizontal: pad }]}
          onLayout={e => { pickupHeight.current = e.nativeEvent.layout.height; }}>
          {!onlySaved && (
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
          {!onlySaved && desktop && <Feature width={(contentWidth - 8) / 2} onOpen={onOpen} />}
        </View>
        <View style={[s.sticky, { paddingHorizontal: pad, paddingVertical: desktop ? 12 : 4 }]}
          onLayout={e => setTabsHeight(e.nativeEvent.layout.height)}>
          <Text accessibilityRole="header" style={[s.title, desktop && s.titleWide]}>
            {onlySaved ? 'Избранное' : 'Напитки'}
          </Text>
          {!onlySaved && <CategoryTabs selected={category} onSelect={selectCategory} />}
          <Pressable style={s.viewMode} accessibilityRole="button" accessibilityLabel={list ? 'Плитки' : 'Список'}
            onPress={() => {setList(!list); toTop();}}>
            <Icon name={list ? 'grid' : 'list'} size={desktop ? 23 : 21} />
          </Pressable>
        </View>
        <View style={list ? { paddingHorizontal: pad, minHeight } : [s.grid, {
          width: gridWidth, minHeight, paddingTop: desktop ? 32 : 20,
          columnGap: gap, rowGap: desktop ? 64 : 40,
        }]}>
          {products.slice(0, visible).map(p => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.name}
              style={({pressed}) => [list ? s.listRow : { width: cardWidth, alignItems: 'center' },
                pressed && { opacity: 0.7 }]} onPress={() => onOpen(p)}>
              <View style={list ? s.thumbnail : { width: photoSize }}>
                <ProductVisual id={p.id} />
              </View>
              <Text style={[s.name, desktop && s.nameWide, list && s.listName]}>{p.name}</Text>
            </Pressable>
          ))}
        </View>
        {!onlySaved && category === 'all' && !desktop && visible >= products.length && (
          <View style={{ marginTop: 18, paddingHorizontal: pad }}>
            <Feature width={contentWidth} onOpen={onOpen} />
          </View>
        )}
        {!products.length && (
          <View style={s.empty}>
            <Icon name="heart" color={colors.red} size={34} />
            <Text style={s.emptyHeading}>Здесь будут любимые напитки</Text>
            <Text style={s.hint}>Откройте напиток и нажмите на сердечко.</Text>
            <Pressable accessibilityRole="button" onPress={() => reset()} style={s.return}>
              <Text style={s.returnText}>Всё меню</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      {!!quantity && !desktop && <Action label="Корзина" count={quantity} onPress={onCart} />}
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center' },
  brand: { justifyContent: 'center', minHeight: 44 },
  nav: { flexDirection: 'row', marginRight: 'auto', alignSelf: 'stretch' },
  navItem: { justifyContent: 'center', minHeight: 44 },
  navLabel: { paddingTop: 3, borderBottomWidth: 3, borderBottomColor: 'transparent' },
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
  sticky: { backgroundColor: colors.bg, flexDirection: 'row', alignItems: 'center' },
  title: { fontFamily: fonts.black, fontSize: 22, letterSpacing: -1.1, color: colors.text, marginRight: 13 },
  titleWide: { fontSize: 32, letterSpacing: -1.6, marginRight: 26 },
  viewMode: { height: 44, width: 34, justifyContent: 'center', alignItems: 'flex-end', marginLeft: 'auto' },
  grid: { alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start' },
  name: { color: colors.text, textAlign: 'center', marginTop: 10, maxWidth: '100%',
    fontSize: 16, lineHeight: 20, fontFamily: fonts.semibold, letterSpacing: -0.45 },
  nameWide: { fontSize: 21, lineHeight: 25, letterSpacing: -0.7, marginTop: 14 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 9,
    borderBottomWidth: 1, borderColor: colors.line },
  listName: { flex: 1, textAlign: 'left', fontSize: 16, lineHeight: 20, marginTop: 0 },
  thumbnail: { width: 58 },
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 46, gap: 10 },
  emptyHeading: { color: colors.text, fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.7, textAlign: 'center' },
  hint: { fontFamily: fonts.regular, fontSize: 15, color: colors.muted, textAlign: 'center' },
  return: { backgroundColor: colors.text, paddingHorizontal: 24, paddingVertical: 14, marginTop: 12 },
  returnText: { fontFamily: fonts.bold, fontSize: 15, color: colors.bg },
}));
