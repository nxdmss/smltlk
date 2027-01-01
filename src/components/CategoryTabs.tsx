import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { categories, type MenuCategory } from '../data/menu';
import { colors, fonts } from '../theme';
import Icon from './Icon';

type Props = { selected: MenuCategory; onSelect: (id: MenuCategory) => void; wide: boolean };

export default function CategoryTabs({ selected, onSelect, wide }: Props) {
  const tabs = useRef<ScrollView>(null);
  const [offset, setOffset] = useState(0);
  const [width, setWidth] = useState(0);
  const [length, setLength] = useState(0);
  const canScroll = length > width + 1;
  // Leave room for the first four filters and the scroll button on phones.
  const pad = width >= 340 ? Math.min(15, (width - 277) / 8) : 13;
  const atEnd = offset + width - 34 >= length - 2;
  const x = useRef(new Map<string, number>());
  const reveal = (id: MenuCategory) => {
    onSelect(id);
    tabs.current?.scrollTo({ x: Math.max(0, (x.current.get(id) ?? 0) - width * 0.3) });
  };
  return (
    <View style={s.wrap} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView horizontal ref={tabs} onScroll={e => setOffset(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={64} onContentSizeChange={size => setLength(size)}
        keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={s.list}>
        {categories.map(cat => {
          const active = selected === cat.id;
          return (
            <Pressable key={cat.id} accessibilityRole="tab" accessibilityState={{ selected: active }}
              onLayout={e => x.current.set(cat.id, e.nativeEvent.layout.x)} onPress={() => reveal(cat.id)}
              style={[s.tab, {paddingHorizontal: pad}, wide && s.wide, active && s.active]}>
              <Text style={[s.label, wide && {fontSize: 16}, active && s.activeLabel]}>{cat.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {canScroll && (
        <Pressable accessibilityRole="button" accessibilityLabel={atEnd ? 'В начало категорий' : 'Ещё категории'}
          style={s.more} onPress={() => tabs.current?.scrollTo({x: atEnd ? 0 : offset + width * 0.68})}>
          <Icon name={atEnd ? 'prev' : 'next'} size={19} />
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', marginTop: 12, alignItems: 'center' },
  list: { gap: 7 },
  more: { width: 34, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  tab: { backgroundColor: colors.panelSoft, minHeight: 40, paddingHorizontal: 15, justifyContent: 'center', borderRadius: 23 },
  wide: { minHeight: 44, paddingHorizontal: 20 },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, letterSpacing: -0.25 },
  active: { backgroundColor: colors.text },
  activeLabel: { color: 'white' },
});
