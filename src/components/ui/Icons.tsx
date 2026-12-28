import React from 'react';
import {
  Briefcase,
  Coffee,
  Compass,
  Heart,
  Landmark,
  MapPin,
  Music,
  Sparkles,
  Users,
  Utensils,
} from 'lucide-react';
import { Category } from '../../types';

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.05 20.16C10.57 20.16 9.12 19.76 7.85 19.01L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.3C4.24 14.99 3.8 13.47 3.8 11.91C3.8 7.37 7.5 3.67 12.05 3.67C14.25 3.67 16.32 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.16 12.05 20.16ZM16.57 13.99C16.32 13.87 15.1 13.27 14.87 13.19C14.65 13.1 14.48 13.06 14.32 13.31C14.15 13.56 13.68 14.11 13.53 14.28C13.39 14.45 13.24 14.47 12.99 14.35C12.74 14.23 11.95 13.97 11 13.12C10.26 12.46 9.77 11.65 9.62 11.4C9.48 11.15 9.6 11.02 9.73 10.89C9.84 10.78 9.98 10.6 10.1 10.46C10.22 10.31 10.27 10.21 10.35 10.04C10.43 9.88 10.39 9.73 10.33 9.61C10.27 9.48 9.77 8.27 9.57 7.77C9.37 7.29 9.16 7.36 9.01 7.35C8.86 7.34 8.7 7.34 8.53 7.34C8.37 7.34 8.1 7.4 7.87 7.65C7.64 7.9 7.01 8.49 7.01 9.71C7.01 10.92 7.89 12.09 8.01 12.26C8.14 12.42 9.75 14.91 12.22 15.98C12.81 16.23 13.27 16.38 13.63 16.5C14.22 16.69 14.76 16.66 15.18 16.6C15.65 16.53 16.63 16.01 16.84 15.43C17.04 14.86 17.04 14.37 16.98 14.27C16.92 14.17 16.82 14.12 16.57 13.99Z" />
  </svg>
);

export const GoogleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="#4285F4"
      d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46c-.28 1.5-1.12 2.77-2.39 3.62v3h3.87c2.26-2.09 3.58-5.16 3.58-8.83z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3c-1.08.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.63H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.37l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.63l3.98 3.09c.95-2.85 3.6-4.97 6.73-4.97z"
    />
  </svg>
);

export const CategoryIcon: React.FC<{ iconKey: Category['iconKey']; className?: string }> = ({
  iconKey,
  className = 'w-5 h-5',
}) => {
  switch (iconKey) {
    case 'utensils':
      return <Utensils className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'map':
      return <MapPin className={className} />;
    case 'heart':
      return <Heart className={className} />;
    default:
      return <Users className={className} />;
  }
};
