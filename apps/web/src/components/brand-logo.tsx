import React from 'react';

export type BrandLogoVariant =
  | 'primary-horizontal'
  | 'icon-only'
  | 'light-background'
  | 'dark-background'
  | 'sidebar-light'
  | 'sidebar-dark'
  | 'app-icon-dark'
  | 'app-icon-light'
  | 'favicon';

const ASSET_MAP: Record<BrandLogoVariant, { src: string; width: number; height: number }> = {
  'primary-horizontal': {
    src: '/branding/ordino-primary-horizontal.webp',
    width: 1024,
    height: 282,
  },
  'icon-only': {
    src: '/branding/ordino-icon-only.webp',
    width: 275,
    height: 165,
  },
  'light-background': {
    src: '/branding/ordino-light-background.webp',
    width: 325,
    height: 260,
  },
  'dark-background': {
    src: '/branding/ordino-dark-background.webp',
    width: 422,
    height: 269,
  },
  'sidebar-light': {
    src: '/branding/ordino-sidebar-light.webp',
    width: 643,
    height: 255,
  },
  'sidebar-dark': {
    src: '/branding/ordino-sidebar-dark.webp',
    width: 574,
    height: 255,
  },
  'app-icon-dark': {
    src: '/branding/ordino-app-icon-dark.webp',
    width: 235,
    height: 235,
  },
  'app-icon-light': {
    src: '/branding/ordino-app-icon-light.webp',
    width: 235,
    height: 235,
  },
  favicon: {
    src: '/branding/ordino-favicon.webp',
    width: 256,
    height: 256,
  },
};

export interface BrandLogoProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  variant?: BrandLogoVariant;
  className?: string;
  alt?: string;
}

export function BrandLogo({
  variant = 'primary-horizontal',
  className = '',
  alt = 'ORDINO — Powered by AutoNex Technologies',
  ...props
}: BrandLogoProps) {
  const meta = ASSET_MAP[variant] || ASSET_MAP['primary-horizontal'];

  return (
    <img
      src={meta.src}
      width={meta.width}
      height={meta.height}
      alt={alt}
      className={`object-contain ${className}`}
      {...props}
    />
  );
}
