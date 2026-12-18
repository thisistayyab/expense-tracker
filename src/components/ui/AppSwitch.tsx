import type { ComponentType } from "react";
import { Platform, Switch, type SwitchProps } from "react-native";

import { useTheme } from "../../lib/theme";

type WebSwitchProps = SwitchProps & {
  activeThumbColor?: string;
  activeTrackColor?: string;
};

const ThemedSwitch = Switch as ComponentType<WebSwitchProps>;

/**
 * One switch for the whole app. The native control uses the theme's visible
 * off-track and thumb colors so it never disappears on dark cards. React Native
 * Web ignores `thumbColor` when the switch is on, so web gets the active colors
 * explicitly.
 */
export function AppSwitch(props: SwitchProps) {
  const { theme } = useTheme();
  return (
    <ThemedSwitch
      {...props}
      trackColor={{
        false: theme.colors.switchTrackOff,
        true: theme.colors.accent,
        ...props.trackColor,
      }}
      thumbColor={props.thumbColor ?? theme.colors.switchThumb}
      activeThumbColor={Platform.OS === "web" ? theme.colors.switchThumb : undefined}
      activeTrackColor={Platform.OS === "web" ? theme.colors.accent : undefined}
    />
  );
}
