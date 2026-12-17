export type BrandBackground = "light" | "dark";

export function BrandWordmark({ background }: { background: BrandBackground }) {
  return <img src={`/breezepal-${background}.svg#wordmark`} alt="" width="1508" height="292" />;
}

export function BrandMark({ background = "light" }: { background?: BrandBackground }) {
  return <img src={`/breezepal-${background}.svg#mark`} alt="" width="552" height="552" />;
}

const productArtworkSizes = {
  light: { width: 2080, height: 480 },
  dark: { width: 1933, height: 512 },
};

export function ProductBrandArtwork({ variant }: { variant: BrandBackground }) {
  return (
    <img
      className="product-brand-artwork"
      src={`/breezepal-brand-${variant}.png`}
      alt="BreezePal"
      {...productArtworkSizes[variant]}
    />
  );
}
