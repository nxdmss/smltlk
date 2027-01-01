import Svg, { Path } from 'react-native-svg';
import { useColors } from '../theme';

const paths = {
  settings: 'M9.6 3.8a2.45 2.45 0 0 1 4.8 0 2.05 2.05 0 0 0 3 1.7 2.45 2.45 0 0 1 2.4 4.2 2.65 2.65 0 0 0 0 4.6 2.45 2.45 0 0 1-2.4 4.2 2.05 2.05 0 0 0-3 1.7 2.45 2.45 0 0 1-4.8 0 2.05 2.05 0 0 0-3-1.7 2.45 2.45 0 0 1-2.4-4.2 2.65 2.65 0 0 0 0-4.6 2.45 2.45 0 0 1 2.4-4.2 2.05 2.05 0 0 0 3-1.7ZM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 0 1 6.6 0',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  search: 'M17.5 10.5a7 7 0 1 1-14 0a7 7 0 0 1 14 0M16 16l5 5',
  heart: 'M12 20.7S2.3 14.4 2.3 8.5C2.3 3.3 8.6 1.3 12 6c3.4-4.7 9.7-2.7 9.7 2.5C21.7 14.4 12 20.7 12 20.7Z',
  bag: 'M4.6 7.6h14.8l1 12.4a1.1 1.1 0 0 1-1 1.1H4.6a1.1 1.1 0 0 1-1-1.1l1-12.4ZM8.1 9.7V6.2a3.9 3.9 0 0 1 7.8 0v3.5',
  pin: 'M19.6 9.8c0 5.4-7.6 12-7.6 12s-7.6-6.6-7.6-12a7.6 7.6 0 1 1 15.2 0ZM15 9.8a3 3 0 1 1-6 0a3 3 0 0 1 6 0Z',
  down: 'M5.5 9l6.5 6.5L18.5 9',
  plus: 'M4.5 12h15M12 4.5v15',
  minus: 'M4.5 12h15',
  next: 'M9 5l7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  arrow: 'M3 12h17M13 5l7 7-7 7',
  back: 'M21 12H4M11 5l-7 7 7 7',
  close: 'M5 5l14 14M5 19 19 5',
  check: 'M4 12l5.5 5.5L20 6',
  map: 'M2 5l7-2.5 6 2.5 7-2.5V19l-7 2.5L9 19l-7 2.5ZM9 2.5V19M15 5v16.5',
  list: 'M3 6h18M3 12h18M3 18h18',
  share: 'M12 15V2M7 7l5-5 5 5M6 10H3.5v11h17V10H18',
  clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0ZM12 6.5V12l3.5 2',
};
type Props = { name: keyof typeof paths; size?: number; color?: string; solid?: boolean };
export default function Icon({ name, size = 22, color, solid }: Props) {
  const palette = useColors();
  const stroke = color ?? palette.text;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={paths[name]} stroke={stroke} fill={solid ? stroke : 'none'} strokeWidth={1.9}
        strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
