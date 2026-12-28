import React from 'react';
// @ts-ignore - asset PNG empaquetado por Vite
import logoUrl from '../public/icons/logo.png';

interface LogoProps {
  className?: string;
  size?: number;
}

/** Logo oficial Kairo Picks (variante A: K lima con flecha y check sobre negro). */
const Logo: React.FC<LogoProps> = ({ className = "", size = 40 }) => (
  <img
    src={logoUrl}
    width={size}
    height={size}
    alt="Kairo Picks"
    className={`rounded-[24%] object-cover ${className}`}
  />
);

export default Logo;
