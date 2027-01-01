import {
  GolosText_400Regular, GolosText_500Medium, GolosText_600SemiBold,
  GolosText_700Bold, GolosText_800ExtraBold,
} from '@expo-google-fonts/golos-text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { change, restored, summarize } from './src/basket';
import BrandMark from './src/components/BrandMark';
import { captureBuyInstall } from './src/components/BuyInstall';
import ProductSheet from './src/components/ProductSheet';
import { coffeeShops } from './src/data/locations';
import type { Product } from './src/data/menu';
import CartScreen from './src/screens/CartScreen';
import CheckoutScreen from './src/screens/CheckoutScreen';
import LocationsScreen from './src/screens/LocationsScreen';
import MenuScreen from './src/screens/MenuScreen';
import SuccessScreen from './src/screens/SuccessScreen';
import ThemeDialog from './src/components/ThemeDialog';
import { colors, darkColors, ThemeContext, useColors, type Theme } from './src/theme';
import { styles } from './src/styles';
import type { CartItem, Screen, Shopping } from './src/types';

const storageKey = 'smalltalk.coffee.v1';
const themeKey = 'smalltalk.coffee.theme';
const initialTime = 'Через 20 минут';
export default function App() {
  useEffect(captureBuyInstall, []);
  const [fontsLoaded, fontError] = useFonts({
    GolosText_400Regular, GolosText_500Medium, GolosText_600SemiBold,
    GolosText_700Bold, GolosText_800ExtraBold,
  });
  const [initial, setInitial] = useState<Shopping | null>(null);
  const [theme, setTheme] = useState<Theme>('light');
  const system = useColorScheme();
  const dark = theme === 'system' ? system === 'dark' : theme === 'dark';
  const palette = dark ? darkColors : colors;
  useEffect(() => {
    AsyncStorage.multiGet([storageKey, themeKey]).then(([[, json], [, saved]]) => {
      if (saved === 'system' || saved === 'dark') setTheme(saved);
      setInitial(restored(json));
    }, () => setInitial(restored(null)));
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document.documentElement.style.backgroundColor = document.body.style.backgroundColor = palette.bg;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.bg);
  }, [palette, dark]);
  const changeTheme = (choice: Theme) => {
    setTheme(choice);
    AsyncStorage.setItem(themeKey, choice).catch(() => {});
  };
  return (
    <ThemeContext.Provider value={palette}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {!initial || (!fontsLoaded && !fontError)
        ? <View style={[styles.loading, { backgroundColor: palette.bg }]}><BrandMark /></View>
        : <Coffee initial={initial} theme={theme} onTheme={changeTheme} />}
    </ThemeContext.Provider>
  );
}

function Coffee({ initial, theme, onTheme }: { initial: Shopping; theme: Theme; onTheme: (theme: Theme) => void }) {
  const palette = useColors();
  const [settings, setSettings] = useState(false);
  const [screen, setScreen] = useState<Screen>('menu');
  const [from, setFrom] = useState<'cart' | 'menu'>('menu');
  const [product, open] = useState<Product | null>(null);
  const [shopping, setShopping] = useState(initial);
  const [pickupTime, setPickupTime] = useState(initialTime);
  const { cart, favorites, locationId } = shopping;
  const location = coffeeShops.find(s => s.id === locationId)!;
  const back = () => {
    if (settings) setSettings(false);
    else if (product) open(null);
    else if (screen === 'locations') setScreen(from);
    else if (screen === 'success') setScreen('checkout');
    else if (screen === 'checkout') setScreen('cart');
    else if (screen === 'cart') setScreen('menu');
    else return false;
    return true;
  };

  useEffect(() => {
    if (shopping === initial) return;
    // Private browsing may disable storage. Keep the in-memory order usable.
    AsyncStorage.setItem(storageKey, JSON.stringify(shopping)).catch(() => {});
  }, [shopping, initial]);

  useEffect(() => {
    if (Platform.OS === 'android') {
      const listener = BackHandler.addEventListener('hardwareBackPress', back);
      return () => listener.remove();
    }
    if (Platform.OS === 'web') {
      const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !product && !settings) back(); };
      document.addEventListener('keydown', escape);
      return () => document.removeEventListener('keydown', escape);
    }
  }, [screen, product, from, settings]);

  const toggle = (id: string) => setShopping(s => ({...s, favorites: s.favorites.includes(id)
    ? s.favorites.filter(item => item !== id) : [...s.favorites, id]}));
  const selectShop = () => {
    setFrom(screen === 'cart' ? 'cart' : 'menu');
    setScreen('locations');
  };
  const updateCart = (item: CartItem, delta: number) =>
    setShopping(s => ({...s, cart: change(s.cart, item, delta)}));

  return (
    <SafeAreaProvider>
      <View style={[styles.root, { backgroundColor: palette.bg }]}>
        <View style={styles.appShell}>
          <View style={{ flex: 1, display: screen === 'menu' ? 'flex' : 'none' }}>
            <MenuScreen onSettings={() => setSettings(true)} location={location} onLocations={selectShop} onOpen={open} onCart={() => setScreen('cart')}
              summary={summarize(cart)} favorites={favorites} toggle={toggle} />
          </View>
          {screen === 'locations' && <LocationsScreen selected={location} onBack={back}
            onSelect={shop => {
              setShopping(s => ({...s, locationId: shop.id}));
              setScreen(from);
            }} />}
          {screen === 'cart' && <CartScreen items={cart} location={location} onBack={back}
            onLocations={selectShop} onChange={updateCart} onCheckout={() => setScreen('checkout')} />}
          {screen === 'checkout' && <CheckoutScreen items={cart} location={location} onBack={back}
            pickupTime={pickupTime} onTimeChange={setPickupTime} onConfirm={() => setScreen('success')} />}
          {screen === 'success' && <SuccessScreen items={cart} location={location} pickupTime={pickupTime}
            onBack={back} onNewOrder={() => {
              setShopping(s => ({...s, cart: []}));
              setPickupTime(initialTime);
              setScreen('menu');
            }} />}
        </View>
        {settings && <ThemeDialog theme={theme} onChange={onTheme} onClose={() => setSettings(false)} />}
        {product && <ProductSheet product={product} saved={favorites.includes(product.id)}
          toggle={() => toggle(product.id)} onClose={() => open(null)}
          onAdd={item => { updateCart(item, item.quantity); open(null); }} />}
      </View>
    </SafeAreaProvider>
  );
}
