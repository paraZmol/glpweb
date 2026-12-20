import { type CSSProperties, type ReactNode, useMemo } from 'react';
import { isHexColor } from '@/domain/brand/color';
import { type BrandVariablePrefix, brandCssVariables } from '@/domain/brand/derive-brand';

/**
 * The variables of one colour, derived once: the frame of an area renders again on every
 * navigation, and the contrast search behind them is not free on a slow phone. Null when there
 * is no readable colour (Hornilla's own brand).
 */
function useBrandStyle(color: string | null | undefined, prefix?: BrandVariablePrefix) {
  return useMemo(
    () => (color && isHexColor(color) ? (brandCssVariables(color, prefix) as CSSProperties) : null),
    [color, prefix],
  );
}

type BrandThemeProps = {
  /** The distributor's colour as stored (`#rrggbb`). Null or unreadable: Hornilla's own brand. */
  color: string | null | undefined;
  className?: string;
  children: ReactNode;
};

/**
 * Wraps everything that belongs to one distributor (ui-system §6). It writes the eight
 * `--brand-*` variables for both themes; `[data-brand]` in src/index.css turns them into
 * `--primary` and its companions, so switching theme needs no re-render.
 */
export function BrandTheme({ color, className, children }: BrandThemeProps) {
  const style = useBrandStyle(color);
  if (!style) return <div className={className}>{children}</div>;
  return (
    <div data-brand="" className={className} style={style}>
      {children}
    </div>
  );
}

type GasBrandThemeProps = {
  /** Colour of the gas brand of a product, from the catalogue. */
  color: string | null | undefined;
  className?: string;
  children: ReactNode;
};

/** Same derivation for the gas brand of a product: colours the cylinder, not the buttons. */
export function GasBrandTheme({ color, className, children }: GasBrandThemeProps) {
  const style = useBrandStyle(color, 'gas');
  if (!style) return <div className={className}>{children}</div>;
  return (
    <div data-gas-brand="" className={className} style={style}>
      {children}
    </div>
  );
}
