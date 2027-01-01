import {
  GolosText_400Regular, GolosText_500Medium, GolosText_600SemiBold,
  GolosText_700Bold, GolosText_800ExtraBold,
} from '@expo-google-fonts/golos-text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { change, restored, summarize } from './src/basket';
import BrandMark from './src/components/BrandMark';
import ProductSheet from './src/components/ProductSheet';
import { coffeeShops } from './src/data/locations';
import type { Product } from './src/data/menu';
import CartScreen from './src/screens/CartScreen';
import CheckoutScreen from './src/screens/CheckoutScreen';
import LocationsScreen from './src/screens/LocationsScreen';
import MenuScreen from './src/screens/MenuScreen';
import SuccessScreen from './src/screens/SuccessScreen';
import { styles } from './src/styles';
import type { CartItem, Screen, Shopping } from './src/types';

const storageKey = 'smalltalk.coffee.v1';
const initialTime = 'Через 20 минут';
export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    GolosText_400Regular, GolosText_500Medium, GolosText_600SemiBold,
    GolosText_700Bold, GolosText_800ExtraBold,
  });
  const [initial, setInitial] = useState<Shopping | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(storageKey).then(json => setInitial(restored(json)), () => setInitial(restored(null)));
  }, []);
  if (!initial || (!fontsLoaded && !fontError)) return <View style={styles.loading}><BrandMark /></View>;
  return <Coffee initial={initial} />;
}

function Coffee({ initial }: { initial: Shopping }) {
  const [screen, setScreen] = useState<Screen>('menu');
  const [from, setFrom] = useState<'cart' | 'menu'>('menu');
  const [product, open] = useState<Product | null>(null);
  const [shopping, setShopping] = useState(initial);
  const [pickupTime, setPickupTime] = useState(initialTime);
  const { cart, favorites, locationId } = shopping;
  const location = coffeeShops.find(s => s.id === locationId)!;
  const back = () => {
    if (product) open(null);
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
      const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !product) back(); };
      document.addEventListener('keydown', escape);
      return () => document.removeEventListener('keydown', escape);
    }
  }, [screen, product, from]);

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
      <View style={styles.root}>
        <StatusBar style="dark" />
        <View style={styles.appShell}>
          <View style={{ flex: 1, display: screen === 'menu' ? 'flex' : 'none' }}>
            <MenuScreen location={location} onLocations={selectShop} onOpen={open} onCart={() => setScreen('cart')}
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
        {product && <ProductSheet product={product} saved={favorites.includes(product.id)}
          toggle={() => toggle(product.id)} onClose={() => open(null)}
          onAdd={item => { updateCart(item, item.quantity); open(null); }} />}
      </View>
    </SafeAreaProvider>
  );
}
