import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { categories, type MenuCategory } from '../data/menu';
import { fonts, themed } from '../theme';
import Icon from './Icon';

type Props = { selected: MenuCategory; onSelect: (id: MenuCategory) => void };
const arrowWidth = 30;

// Measure the actual labels so a page never starts or ends midway through a word.
function groupTabs(widths: number[], width: number, gap: number) {
  const groups: (typeof categories[number])[][] = [[]];
  let used = 0;
  categories.forEach((cat, i) => {
    const size = widths[i] ?? 0;
    if (used && used + gap + size > width) {
      groups.push([]);
      used = 0;
    }
    groups[groups.length - 1].push(cat);
    used += (used ? gap : 0) + size;
  });
  // Keep the last pair together if the preceding page can spare a label.
  const last = groups[groups.length - 1];
  const previous = groups[groups.length - 2];
  if (last.length === 1 && previous?.length > 2 && used + gap + widths[categories.length - 2] <= width) {
    last.unshift(previous.pop()!);
  }
  return groups;
}

export default function CategoryTabs({ selected, onSelect }: Props) {
  const s = useStyles();
  const tabs = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [sizes, setSizes] = useState<number[]>([]);
  const [page, setPage] = useState(0);
  const measure = (index: number, width: number) => {
    const size = Math.ceil(width);
    setSizes(old => {
      if (old[index] === size) return old;
      const next = old.slice();
      next[index] = size;
      return next;
    });
  };
  const wide = width >= 620;
  const gap = wide ? 20 : 11;
  const total = sizes.reduce((n, size) => n + size, 0) + (categories.length - 1) * gap;
  const paged = width > 0 && total > width;
  const pageWidth = paged ? width - arrowWidth : width;
  const groups = paged ? groupTabs(sizes, pageWidth, gap) : [categories];
  const activePage = groups.findIndex(group => group.some(c => c.id === selected));
  const last = page >= groups.length - 1;

  useEffect(() => {
    tabs.current?.scrollTo({ x: activePage * pageWidth, animated: false });
    setPage(activePage);
  }, [selected, activePage, pageWidth]);

  return (
    <View style={s.wrap} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView horizontal ref={tabs} pagingEnabled={paged} scrollEventThrottle={64}
        onScroll={e => {
          if (paged) setPage(Math.max(0, Math.round(e.nativeEvent.contentOffset.x / pageWidth)));
        }}
        showsHorizontalScrollIndicator={false}>
        {groups.map(group => (
          <View key={group[0].id} style={[s.list, { gap }, paged && { width: pageWidth }]}>
            {group.map(cat => {
              const active = selected === cat.id;
              const index = categories.indexOf(cat);
              return (
                <Pressable key={cat.id} accessibilityRole="tab" aria-selected={active}
                  onLayout={e => measure(index, e.nativeEvent.layout.width)}
                  onPress={() => onSelect(cat.id)} style={s.tab}>
                  <View style={[s.indicator, active && s.active]}>
                    <Text style={[s.label, wide && s.wide, active && s.activeLabel]}>{cat.label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
      {paged && (
        <Pressable accessibilityRole="button" accessibilityLabel={last ? 'В начало категорий' : 'Ещё категории'}
          style={s.more} onPress={() => tabs.current?.scrollTo({ x: last ? 0 : (page + 1) * pageWidth })}>
          <Icon name={last ? 'prev' : 'next'} size={18} />
        </Pressable>
      )}
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  wrap: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  list: { flexDirection: 'row' },
  more: { width: arrowWidth, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  tab: { minHeight: 44, justifyContent: 'center' },
  indicator: { paddingTop: 3, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.muted, letterSpacing: -0.45 },
  wide: { fontSize: 17 },
  active: { borderBottomColor: colors.red },
  activeLabel: { color: colors.text },
}));
