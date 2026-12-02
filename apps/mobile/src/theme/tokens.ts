import { Platform } from 'react-native';

/**
 * Design tokens. Dark first: games read best on a dark field, and OLED
 * screens save battery. Signal colours change luminance as well as hue,
 * so they stay distinct for colour-blind players.
 */
export const colors = {
  background: '#0B0F19',
  surface: '#141A29',
  surfaceRaised: '#1C2438',
  border: '#27304A',
  text: '#F1F5F9',
  textMuted: '#94A3B8',
  accent: '#34D399',
  accentText: '#04241A',
  danger: '#F87171',
  warning: '#FBBF24',
  /** Reaction signal: dark while waiting, bright on go. */
  signalWait: '#1E293B',
  signalGo: '#22C55E',
  signalEarly: '#B45309',
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 22,
  pill: 999,
} as const;

const rounded = Platform.select({ ios: 'ui-rounded', default: undefined });

export const type = {
  display: { fontSize: 56, lineHeight: 60, fontWeight: '800', fontFamily: rounded },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', fontFamily: rounded },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  mono: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
} as const;

/** Widest a column grows on tablets and desktop browsers. */
export const maxContentWidth = 520;
