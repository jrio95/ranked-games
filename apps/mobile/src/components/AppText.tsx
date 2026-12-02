import { Text, type TextProps, type TextStyle } from 'react-native';
import { colors, type } from '@/theme/tokens';

type Variant = keyof typeof type;

export interface AppTextProps extends TextProps {
  variant?: Variant;
  muted?: boolean;
  color?: string;
  align?: TextStyle['textAlign'];
}

export function AppText({
  variant = 'body',
  muted = false,
  color,
  align,
  style,
  ...rest
}: AppTextProps) {
  return (
    <Text
      style={[
        type[variant] as TextStyle,
        { color: color ?? (muted ? colors.textMuted : colors.text), textAlign: align },
        style,
      ]}
      {...rest}
    />
  );
}
