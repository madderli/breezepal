export type BrandBackground = "light" | "dark";

export function BrandWordmark({ background }: { background: BrandBackground }) {
  return <img src={`/breezepal-${background}.svg#wordmark`} alt="" width="1508" height="292" />;
}

export function BrandMark({ background = "light" }: { background?: BrandBackground }) {
  return <img src={`/breezepal-${background}.svg#mark`} alt="" width="552" height="552" />;
}

export function ProductBrandArtwork() {
  return (
    <img
      className="product-brand-artwork"
      src="/breezepal-logo.png"
      alt="BreezePal"
      width="1375"
      height="326"
    />
  );
}
