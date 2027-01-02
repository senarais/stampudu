// Real logos of the products Stampudu works with, served from /public/logos (sources in public/logos/SOURCES.md).
// They only name those products; they are used as is, never redrawn or recolored.
import { cn } from "@/lib/utils";

const LOGOS = {
  metamask: { src: "/logos/metamask-fox.svg", alt: "MetaMask" },
  base: { src: "/logos/base-square-blue.svg", alt: "Base" },
  usdc: { src: "/logos/usdc.svg", alt: "USDC" },
} as const;

export type BrandLogoName = keyof typeof LOGOS;

export function BrandLogo({
  name,
  size = 16,
  className,
  decorative = false,
}: {
  name: BrandLogoName;
  size?: number;
  className?: string;
  /** True when the product name is already written next to the logo, so screen readers don't read it twice. */
  decorative?: boolean;
}) {
  const logo = LOGOS[name];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logo.src}
      alt={decorative ? "" : logo.alt}
      width={size}
      height={size}
      className={cn("shrink-0 object-contain", className)}
      data-logo={name}
      draggable={false}
    />
  );
}
