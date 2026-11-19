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
    src: '/branding/ordino-primary-horizontal.png',
    width: 1024,
    height: 282,
  },
  'icon-only': {
    src: '/branding/ordino-icon-only.png',
    width: 275,
    height: 165,
  },
  'light-background': {
    src: '/branding/ordino-light-background.png',
    width: 643,
    height: 255,
  },
  'dark-background': {
    src: '/branding/ordino-dark-background.png',
    width: 574,
    height: 255,
  },
  'sidebar-light': {
    src: '/branding/ordino-sidebar-light.png',
    width: 325,
    height: 260,
  },
  'sidebar-dark': {
    src: '/branding/ordino-sidebar-dark.png',
    width: 422,
    height: 269,
  },
  'app-icon-dark': {
    src: '/branding/ordino-app-icon-dark.png',
    width: 235,
    height: 235,
  },
  'app-icon-light': {
    src: '/branding/ordino-app-icon-light.png',
    width: 235,
    height: 235,
  },
  'favicon': {
    src: '/branding/ordino-favicon.png',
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

