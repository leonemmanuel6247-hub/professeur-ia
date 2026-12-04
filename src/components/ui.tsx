import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { layout, radius, shadow, spacing, ThemeColors, typography } from "../theme";
import { useAppStore } from "../store/useAppStore";

function useThemeScale() {
  const theme = useAppStore((s) => s.theme);
  const scale = useAppStore((s) => s.settings.fontScale);
  return { theme, scale };
}

/**
 * Points de rupture responsives. Permet aux ecrans d'adapter leur mise en page
 * (une colonne sur mobile, deux colonnes ou une largeur bornee sur tablette et
 * web) sans dupliquer la logique de dimension partout.
 */
export function useResponsive() {
  const { width } = useWindowDimensions();
  const isTablet = width >= layout.tabletBreakpoint;
  const isDesktop = width >= layout.desktopBreakpoint;
  const contentWidth = Math.min(
    width - layout.screenPadding * 2,
    isDesktop ? layout.wideMaxWidth : layout.contentMaxWidth
  );
  return { width, isTablet, isDesktop, contentWidth };
}

/**
 * Conteneur de contenu centre et borne en largeur : sur mobile il occupe toute
 * la largeur disponible, sur tablette/web il est centre avec une largeur
 * maximale pour rester lisible.
 */
export function Content({
  children,
  style,
  wide,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  wide?: boolean;
}) {
  const { isTablet } = useResponsive();
  const max = wide ? layout.wideMaxWidth : layout.contentMaxWidth;
  return (
    <View
      style={[
        { width: "100%", alignSelf: "center" },
        isTablet ? { maxWidth: max } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Fond d'écran unifie avec halos lumineux subtils (decor, non interactif). */
export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const theme = useAppStore((s) => s.theme);
  return (
    <View style={[{ flex: 1, backgroundColor: theme.bg }, style]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View
          style={{
            position: "absolute",
            top: -140,
            right: -100,
            width: 360,
            height: 360,
            borderRadius: 180,
            backgroundColor: theme.glow,
            opacity: 0.7,
          }}
        />
        <View
          style={{
            position: "absolute",
            bottom: -160,
            left: -110,
            width: 320,
            height: 320,
            borderRadius: 160,
            backgroundColor: theme.glowAccent,
            opacity: 0.5,
          }}
        />
        <View
          style={{
            position: "absolute",
            top: "42%",
            left: "-24%",
            width: 260,
            height: 260,
            borderRadius: 130,
            backgroundColor: theme.glowViolet,
            opacity: 0.4,
          }}
        />
      </View>
      {children}
    </View>
  );
}

/**
 * ScrollView de page avec contenu centre et borne en largeur sur tablette/web.
 * Reproduit l'espacement standard (padding.lg, gap 12) pour homogeneiser les
 * ecrans sans dupliquer la logique responsive.
 */
export function ScreenScroll({
  children,
  gap = 12,
  paddingBottom = 48,
  wide,
}: {
  children: React.ReactNode;
  gap?: number;
  paddingBottom?: number;
  wide?: boolean;
}) {
  const { isTablet } = useResponsive();
  const max = wide ? layout.wideMaxWidth : layout.contentMaxWidth;
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        padding: layout.screenPadding,
        gap,
        paddingBottom,
        width: "100%",
        alignSelf: "center",
        maxWidth: isTablet ? max : undefined,
      }}
    >
      {children}
    </ScrollView>
  );
}

export function Overline({ children, tone }: { children: React.ReactNode; tone?: string }) {
  const { theme } = useThemeScale();
  return (
    <Text
      style={{
        color: tone ?? theme.primary,
        fontSize: typography.overline.size,
        fontWeight: "800",
        letterSpacing: typography.overline.letterSpacing,
        textTransform: "uppercase",
      }}
    >
      {children}
    </Text>
  );
}

export function H1({ children }: { children: React.ReactNode }) {
  const { theme, scale } = useThemeScale();
  return (
    <Text
      style={{
        color: theme.text,
        fontSize: typography.h1.size * scale,
        lineHeight: typography.h1.lineHeight * scale,
        fontWeight: "800",
        letterSpacing: typography.h1.letterSpacing,
      }}
    >
      {children}
    </Text>
  );
}

export function H2({ children }: { children: React.ReactNode }) {
  const { theme, scale } = useThemeScale();
  return (
    <Text
      style={{
        color: theme.text,
        fontSize: typography.h2.size * scale,
        lineHeight: typography.h2.lineHeight * scale,
        fontWeight: "700",
        letterSpacing: typography.h2.letterSpacing,
      }}
    >
      {children}
    </Text>
  );
}

export function H3({ children }: { children: React.ReactNode }) {
  const { theme, scale } = useThemeScale();
  return (
    <Text
      style={{
        color: theme.text,
        fontSize: typography.h3.size * scale,
        lineHeight: typography.h3.lineHeight * scale,
        fontWeight: "700",
        letterSpacing: typography.h3.letterSpacing,
      }}
    >
      {children}
    </Text>
  );
}

export function P({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  const { theme, scale } = useThemeScale();
  return (
    <Text
      style={{
        color: muted ? theme.textMuted : theme.text,
        fontSize: typography.body.size * scale,
        lineHeight: typography.body.lineHeight * scale,
      }}
    >
      {children}
    </Text>
  );
}

export function Caption({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  const { theme, scale } = useThemeScale();
  return (
    <Text
      style={{
        color: muted ? theme.textFaint : theme.textMuted,
        fontSize: typography.caption.size * scale,
        lineHeight: typography.caption.lineHeight * scale,
        letterSpacing: typography.caption.letterSpacing,
      }}
    >
      {children}
    </Text>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const theme = useAppStore((s) => s.theme);
  return (
    <View
      style={[
        {
          backgroundColor: theme.surface,
          borderRadius: radius.lg,
          padding: spacing.lg,
          borderWidth: 1,
          borderColor: theme.border,
          overflow: "hidden",
        },
        shadow.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionHeader({
  title,
  action,
}: {
  title: string;
  action?: React.ReactNode;
}) {
  const theme = useAppStore((s) => s.theme);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: spacing.sm,
        marginBottom: spacing.xs,
      }}
    >
      <Text
        style={{
          color: theme.textMuted,
          fontSize: typography.overline.size,
          fontWeight: "800",
          letterSpacing: typography.overline.letterSpacing,
          textTransform: "uppercase",
        }}
      >
        {title}
      </Text>
      {action}
    </View>
  );
}

export function Divider({ style }: { style?: ViewStyle }) {
  const theme = useAppStore((s) => s.theme);
  return <View style={[{ height: 1, backgroundColor: theme.border, opacity: 0.7 }, style]} />;
}

export function Btn({
  title,
  onPress,
  variant = "primary",
  size = "md",
  disabled,
  loading,
  icon,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "ghost" | "danger" | "accent";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  style?: ViewStyle;
}) {
  const theme = useAppStore((s) => s.theme);
  const isPrimary = variant === "primary";
  const isAccent = variant === "accent";
  const isDanger = variant === "danger";
  const bg = isPrimary
    ? theme.primary
    : isDanger
      ? theme.danger
      : isAccent
        ? theme.accent
        : "transparent";
  const color = variant === "ghost" ? theme.primary : theme.onPrimary;
  const heights = { sm: 40, md: 50, lg: 58 };
  const fontSizes = { sm: 13.5, md: 15, lg: 16 };
  const paddings = { sm: 14, md: 20, lg: 24 };
  const glow = isPrimary
    ? shadow.glow
    : isDanger
      ? shadow.glowDanger
      : isAccent
        ? shadow.glowAccent
        : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: heights[size],
          paddingHorizontal: paddings[size],
          borderRadius: radius.md,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          borderWidth: variant === "ghost" ? 1.5 : 0,
          borderColor: theme.primarySoft,
          flexDirection: "row",
          gap: 8,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        glow,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={color} /> : null}
      {!loading ? icon : null}
      <Text style={{ color, fontWeight: "700", fontSize: fontSizes[size], letterSpacing: 0.2 }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  onPress,
  active,
}: {
  label: string;
  onPress?: () => void;
  active?: boolean;
}) {
  const theme = useAppStore((s) => s.theme);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: 36,
        paddingHorizontal: 14,
        borderRadius: radius.full,
        backgroundColor: active ? theme.primary : theme.surfaceAlt,
        borderWidth: 1,
        borderColor: active ? theme.primary : theme.border,
        justifyContent: "center",
        marginRight: 8,
        marginBottom: 8,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text
        style={{
          color: active ? theme.onPrimary : theme.text,
          fontSize: 13,
          fontWeight: "600",
          letterSpacing: 0.2,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  secure,
  placeholder,
  multiline,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  secure?: boolean;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "url" | "numeric";
}) {
  const theme = useAppStore((s) => s.theme);
  const [focused, setFocused] = React.useState(false);
  const [inputHeight, setInputHeight] = React.useState(multiline ? 96 : 0);
  const minHeight = multiline ? 96 : 50;
  const maxHeight = multiline ? 260 : undefined;
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text
        style={{
          color: theme.textMuted,
          marginBottom: 8,
          fontSize: 12,
          fontWeight: "700",
          letterSpacing: 0.6,
          textTransform: "uppercase",
        }}
      >
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secure}
        placeholder={placeholder}
        placeholderTextColor={theme.textFaint}
        multiline={multiline}
        keyboardType={keyboardType}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="none"
        autoCorrect={false}
        scrollEnabled={multiline ? !!maxHeight && inputHeight >= maxHeight : true}
        onContentSizeChange={
          multiline
            ? (e) => {
                const h = e.nativeEvent.contentSize.height + 26;
                setInputHeight(Math.max(minHeight, maxHeight ? Math.min(h, maxHeight) : h));
              }
            : undefined
        }
        style={{
          backgroundColor: theme.input,
          color: theme.text,
          borderRadius: radius.md,
          paddingHorizontal: 14,
          paddingVertical: 13,
          minHeight,
          height: multiline ? inputHeight : undefined,
          maxHeight,
          fontSize: 15,
          borderWidth: 1.5,
          borderColor: focused ? theme.primarySoft : theme.border,
          textAlignVertical: multiline ? "top" : "center",
        }}
      />
    </View>
  );
}

export function ProgressBar({ value, tone }: { value: number; tone?: "primary" | "success" | "accent" }) {
  const theme = useAppStore((s) => s.theme);
  const v = Math.max(0, Math.min(1, value));
  const color = tone === "success" ? theme.success : tone === "accent" ? theme.accent : theme.primary;
  return (
    <View
      style={{
        height: 8,
        backgroundColor: theme.surfaceAlt,
        borderRadius: 8,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: theme.border,
      }}
    >
      <View
        style={{
          width: `${v * 100}%`,
          height: "100%",
          backgroundColor: color,
          borderRadius: 8,
        }}
      />
    </View>
  );
}

export function Empty({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const theme = useAppStore((s) => s.theme);
  return (
    <View style={{ padding: 40, alignItems: "center" }}>
      <View
        style={{
          width: 76,
          height: 76,
          borderRadius: 38,
          backgroundColor: theme.primarySurface,
          borderWidth: 1,
          borderColor: theme.border,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 18,
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 9,
            borderWidth: 2.5,
            borderColor: theme.primarySoft,
          }}
        />
      </View>
      <Text
        style={{
          color: theme.text,
          fontSize: typography.h2.size,
          fontWeight: "700",
          textAlign: "center",
          letterSpacing: -0.3,
        }}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          style={{
            color: theme.textMuted,
            marginTop: 8,
            textAlign: "center",
            lineHeight: 21,
            maxWidth: 320,
          }}
        >
          {subtitle}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: 18 }}>{action}</View> : null}
    </View>
  );
}

type BadgeTone = "primary" | "accent" | "success" | "danger" | "warning" | "neutral";

export function Badge({ label, tone = "primary" }: { label: string; tone?: BadgeTone }) {
  const theme = useAppStore((s) => s.theme);
  const map: Record<BadgeTone, { fg: string; bg: string }> = {
    primary: { fg: theme.primary, bg: theme.primarySurface },
    accent: { fg: theme.accent, bg: theme.accentSurface },
    success: { fg: theme.success, bg: theme.successSurface },
    danger: { fg: theme.danger, bg: theme.dangerSurface },
    warning: { fg: theme.warning, bg: theme.warningSurface },
    neutral: { fg: theme.textMuted, bg: theme.surfaceAlt },
  };
  const c = map[tone];
  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: radius.full,
        backgroundColor: c.bg,
        borderWidth: 1,
        borderColor: c.fg,
        alignSelf: "flex-start",
      }}
    >
      <Text style={{ color: c.fg, fontSize: 11, fontWeight: "800", letterSpacing: 0.4 }}>{label}</Text>
    </View>
  );
}

/** Ligne d'action avec titre + sous-titre + chevron, geree pour les listes. */
export function ListRow({
  title,
  subtitle,
  onPress,
  right,
  style,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  style?: ViewStyle;
}) {
  const theme = useAppStore((s) => s.theme);
  const content = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 14,
        gap: 12,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 15.5, fontWeight: "600" }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? (
        <Text style={{ color: theme.textFaint, fontSize: 20, fontWeight: "400", marginTop: -2 }}>{"\u203A"}</Text>
      )}
    </View>
  );
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [{ opacity: pressed ? 0.65 : 1 }, style]}
    >
      {content}
    </Pressable>
  );
}

/** Ligne avec interrupteur, factorisee depuis Settings/Profiles. */
export function SwitchRow({
  title,
  subtitle,
  value,
  onValueChange,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const { theme, scale } = useThemeScale();
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        minHeight: 48,
        gap: 12,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 15.5 * scale, fontWeight: "600" }}>{title}</Text>
        {subtitle ? (
          <Text style={{ color: theme.textMuted, fontSize: 13 * scale, marginTop: 3, lineHeight: 18 * scale }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.border, true: theme.primary }}
        thumbColor={theme.onPrimary}
      />
    </View>
  );
}

/** Tuile statistique compacte (valeur + libelle). */
export function StatTile({
  value,
  label,
  tone = "primary",
}: {
  value: string | number;
  label: string;
  tone?: "primary" | "accent" | "success";
}) {
  const theme = useAppStore((s) => s.theme);
  const color = tone === "accent" ? theme.accent : tone === "success" ? theme.success : theme.primary;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.surfaceMuted,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: theme.border,
        paddingVertical: 14,
        paddingHorizontal: 12,
        alignItems: "center",
      }}
    >
      <Text style={{ color, fontSize: 24, fontWeight: "800", letterSpacing: -0.5 }}>{value}</Text>
      <Text
        style={{
          color: theme.textMuted,
          fontSize: 11,
          fontWeight: "700",
          letterSpacing: 0.6,
          textTransform: "uppercase",
          marginTop: 4,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Bandeau d'information / erreur / succes. */
export function Banner({
  tone = "primary",
  title,
  message,
}: {
  tone?: "primary" | "danger" | "success" | "warning";
  title?: string;
  message: string;
}) {
  const theme = useAppStore((s) => s.theme);
  const tones: Record<string, { fg: string; bg: string }> = {
    primary: { fg: theme.primary, bg: theme.primarySurface },
    danger: { fg: theme.danger, bg: theme.dangerSurface },
    success: { fg: theme.success, bg: theme.successSurface },
    warning: { fg: theme.warning, bg: theme.warningSurface },
  };
  const c = tones[tone];
  return (
    <View
      style={{
        backgroundColor: c.bg,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c.fg,
        padding: spacing.md,
      }}
    >
      {title ? (
        <Text style={{ color: c.fg, fontWeight: "800", fontSize: 13.5, marginBottom: 3 }}>{title}</Text>
      ) : null}
      <Text style={{ color: c.fg, fontSize: 13.5, lineHeight: 19, opacity: 0.95 }}>{message}</Text>
    </View>
  );
}

export function Avatar({ label, size = 44 }: { label: string; size?: number }) {
  const theme = useAppStore((s) => s.theme);
  const initials = label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2.4,
        backgroundColor: theme.primarySurface,
        borderWidth: 1,
        borderColor: theme.borderStrong,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: theme.primary, fontWeight: "800", fontSize: size * 0.34 }}>{initials || "?"}</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  pad: { padding: layout.screenPadding },
});

export type { ThemeColors };
