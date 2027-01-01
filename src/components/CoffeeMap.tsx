import { load } from '@2gis/mapgl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { CoffeeShop } from '../data/locations';
import { colors, fonts } from '../theme';
import { twoDigits } from '../utils';

const MAP_KEY = process.env.EXPO_PUBLIC_2GIS_KEY;

const DEFAULT_MAP_LONGITUDE_OFFSET = 0.0025;
const DEFAULT_MAP_ZOOM = 14.0;

type MarkerEntry = {
  marker: any;
  element: HTMLElement;
  id: string;
};

function setMarkerState(element: HTMLElement, active: boolean) {
  element.style.width = '42px';
  element.style.height = '42px';
  element.style.boxSizing = 'border-box';
  element.style.borderRadius = '7px';
  element.style.background = active ? colors.aqua : colors.red;
  element.style.border = '2px solid rgba(255,255,255,0.96)';
  element.style.boxShadow = active
    ? '0 7px 18px rgba(0,0,0,0.22)'
    : '0 5px 14px rgba(0,0,0,0.16)';
  element.style.color = active ? colors.text : colors.white;
  element.style.transform = 'translateY(0)';
}

function createPin(index: number, active: boolean) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', `Small Talk ${index + 1}`);
  button.textContent = twoDigits(index + 1);
  button.style.padding = '0';
  button.style.margin = '0';
  button.style.cursor = 'pointer';
  button.style.fontFamily = fonts.bold;
  button.style.fontWeight = '700';
  button.style.fontSize = '10px';
  button.style.display = 'flex';
  button.style.alignItems = 'center';
  button.style.justifyContent = 'center';
  button.style.transition = '160ms ease';
  button.style.outline = 'none';
  setMarkerState(button, active);
  return button;
}


export default function CoffeeMap({
  shops,
  selectedId,
  onSelect,
  onMapPress,
}: {
  shops: CoffeeShop[];
  selectedId: string;
  onSelect: (shop: CoffeeShop) => void;
  onMapPress?: () => void;
}) {
  const mapRef = useRef<any>(null);
  const markerRefs = useRef<MarkerEntry[]>([]);
  const onSelectRef = useRef(onSelect);
  const onMapPressRef = useRef(onMapPress);
  const [error, setError] = useState('');

  const containerId = useRef(
    `small-talk-2gis-${Math.random().toString(36).slice(2)}`,
  );

  const center = useMemo<[number, number]>(() => {
    const longitude =
      shops.reduce((sum, shop) => sum + shop.coordinate.longitude, 0) /
      shops.length;
    const latitude =
      shops.reduce((sum, shop) => sum + shop.coordinate.latitude, 0) /
      shops.length;
    return [longitude + DEFAULT_MAP_LONGITUDE_OFFSET, latitude];
  }, [shops]);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    onMapPressRef.current = onMapPress;
  }, [onMapPress]);

  useEffect(() => {
    let cancelled = false;

    if (!MAP_KEY) {
      setError('Не найден EXPO_PUBLIC_2GIS_KEY');
      return;
    }

    load('https://mapgl.2gis.com/api/js/v1')
      .then((mapglAPI) => {
        if (cancelled) return;

        const map = new mapglAPI.Map(containerId.current, {
          key: MAP_KEY,
          center,
          styleZoom: DEFAULT_MAP_ZOOM,
          zoomControl: false,
          trafficControl: false,
          floorControl: false,
          scaleControl: false,
          copyright: 'bottomRight',
          defaultBackgroundColor: '#F6F7F5',
          graphicsPreset: 'light',
          styleState: {
            trafficOn: false,
            parkingOn: false,
            immersiveRoadsOn: false,
            terrainEnabled: false,
          },
        } as any);

        map.setControlsLayoutPadding({
          top: 82,
          right: 8,
          bottom: 8,
          left: 8,
        });


        map.on('click', () => {
          onMapPressRef.current?.();
        });

        mapRef.current = map;

        markerRefs.current = shops.map((shop, index) => {
          const element = createPin(index, shop.id === selectedId);
          element.addEventListener('click', (event) => {
            event.stopPropagation();
            onSelectRef.current(shop);
          });

          const marker = new mapglAPI.HtmlMarker(map, {
            coordinates: [
              shop.coordinate.longitude,
              shop.coordinate.latitude,
            ],
            html: element,
            anchor: [21, 42],
            interactive: true,
            zIndex: shop.id === selectedId ? 20 : 10,
          });

          return { marker, element, id: shop.id };
        });
      })
      .catch((reason) => {
        console.error('2GIS MapGL init error', reason);
        setError('Карта временно недоступна. Выберите кофейню в списке.');
      });

    return () => {
      cancelled = true;
      markerRefs.current.forEach(({ marker }) => marker.destroy());
      markerRefs.current = [];
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, [center, shops]);

  useEffect(() => {
    const selectedShop = shops.find((shop) => shop.id === selectedId);

    markerRefs.current.forEach(({ element, id, marker }) => {
      const active = id === selectedId;
      setMarkerState(element, active);
      marker.setZIndex?.(active ? 20 : 10);
    });

    if (selectedShop && mapRef.current) {
      mapRef.current.setCenter(
        [
          selectedShop.coordinate.longitude,
          selectedShop.coordinate.latitude,
        ],
        { duration: 280 },
      );
    }
  }, [selectedId, shops]);

  return (
    <View style={s.mapWrap}>
      <View nativeID={containerId.current} style={StyleSheet.absoluteFill} />

      {error ? (
        <View style={s.error}>
          <Text style={s.errorTitle}>2ГИС</Text>
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  mapWrap: {
    flex: 1,
    overflow: 'hidden',

    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    backgroundColor: '#F6F7F5',
  },
  error: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  errorTitle: {
    color: colors.red,
    fontFamily: fonts.black,
    fontSize: 28,
    lineHeight: 32,
  },
  errorText: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 8,
  },
});
