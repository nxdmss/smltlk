import { StyleSheet } from 'react-native';

import { colors, layout } from './theme';

export const styles = StyleSheet.create({
  loading: {
    alignItems: 'center', justifyContent: 'center',
    flex: 1,
    backgroundColor: colors.bg,
  },

  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },

  appShell: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
});
