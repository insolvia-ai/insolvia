import { StyleSheet } from 'react-native';

/**
 * Centre a `Badge` on the text beside it. The package's native Badge sets
 * `alignSelf: 'flex-start'` on its root, which beats a row's
 * `alignItems: 'center'` and pins the pill to the top of every row — the
 * badge rides above its label. Pass this as the badge's `style` in a row.
 */
// shortcut: works around the design system's Badge root; drop it once the package stops forcing flex-start.
export const badgeInRow = StyleSheet.create({ badge: { alignSelf: 'center' } }).badge;
