import { useTranslation } from "react-i18next";
import { AmbientBackground } from "./AmbientBackground";
import { BackHome } from "./BackHome";
import { Logomark } from "./Logomark";

// Intrinsic sizes of the hero photographs, so the browser reserves their space.
const HERO_SIZE = {
  default: { dark: [1200, 1800], light: [1920, 1280] },
  unlock: { dark: [1200, 871], light: [1200, 800] },
} as const;

export function AuthHero({
  variant = "default",
  homeLink = false,
}: {
  variant?: "default" | "unlock";
  /** Show the site name as a link back to the landing page instead of the logo mark. */
  homeLink?: boolean;
}) {
  const { t } = useTranslation();
  const size = HERO_SIZE[variant];
  const suffix = variant === "unlock" ? "-unlock" : "";
  // Only the landing variant gets the brand-mark overlay. Unlock keeps the
  // hero purely decorative — it's the "locked door" surface.
  const showOverlay = variant === "default";
  // The <img alt=""> on the picture elements is the canonical way to mark
  // a decorative image — screen readers skip it. We don't need (and biome's
  // a11y rule disallows) aria-hidden on the wrapping <picture>.
  return (
    <div className="auth-hero">
      <picture>
        <source srcSet={`/images/hero${suffix}-dark.webp`} type="image/webp" />
        <img
          className="auth-hero__img auth-hero__img--dark"
          src={`/images/hero${suffix}-dark.jpg`}
          alt=""
          width={size.dark[0]}
          height={size.dark[1]}
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      <picture>
        <source srcSet={`/images/hero${suffix}-light.webp`} type="image/webp" />
        <img
          className="auth-hero__img auth-hero__img--light"
          src={`/images/hero${suffix}-light.jpg`}
          alt=""
          width={size.light[0]}
          height={size.light[1]}
          decoding="async"
        />
      </picture>
      <AmbientBackground />
      {showOverlay && (
        <div className="auth-hero__overlay">
          {homeLink ? <BackHome hero /> : <Logomark size={32} className="auth-hero__logomark" />}
          <p className="auth-hero__tagline">{t("landing.heroTagline")}</p>
        </div>
      )}
    </div>
  );
}
