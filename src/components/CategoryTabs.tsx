import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { categories, type MenuCategory } from '../data/menu';
import { fonts, themed } from '../theme';
import Icon from './Icon';

type Props = { selected: MenuCategory; onSelect: (id: MenuCategory) => void; wide: boolean };

export default function CategoryTabs({ selected, onSelect, wide }: Props) {
  const s = useStyles();
  const tabs = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [last, setLast] = useState(false);
  const paged = width > 0 && width < 670;
  const pageWidth = width - 34;
  const groups = paged ? [categories.slice(0, 4), categories.slice(4)] : [categories];
  const fontSize = wide ? 18 : width < 328 ? 14 : width < 350 ? 15 : 16;

  useEffect(() => {
    const end = paged && categories.findIndex(c => c.id === selected) >= 4;
    setLast(end);
    tabs.current?.scrollTo({ x: end ? pageWidth : 0, animated: false });
  }, [selected, pageWidth, paged]);

  return (
    <View style={s.wrap} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView horizontal ref={tabs} pagingEnabled={paged} scrollEventThrottle={64}
        onScroll={e => setLast(e.nativeEvent.contentOffset.x > pageWidth / 2)}
        keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
        {groups.map(group => (
          <View key={group[0].id} style={[s.list, paged && { width: pageWidth, gap: 2, justifyContent: 'space-between' }]}>
            {group.map(cat => {
              const active = selected === cat.id;
              return (
                <Pressable key={cat.id} accessibilityRole="tab" aria-selected={active}
                  onPress={() => onSelect(cat.id)} style={[s.tab, active && s.active]}>
                  <Text style={[s.label, {fontSize}, active && s.activeLabel]}>{cat.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
      {paged && (
        <Pressable accessibilityRole="button" accessibilityLabel={last ? 'В начало категорий' : 'Ещё категории'}
          style={s.more} onPress={() => tabs.current?.scrollTo({ x: last ? 0 : pageWidth })}>
          <Icon name={last ? 'prev' : 'next'} size={19} />
        </Pressable>
      )}
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', marginTop: 1 },
  list: { flexDirection: 'row', gap: 26 },
  more: { width: 34, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  label: { fontFamily: fonts.bold, color: colors.muted, letterSpacing: -0.5 },
  active: { borderBottomColor: colors.red },
  activeLabel: { color: colors.text },
}));
