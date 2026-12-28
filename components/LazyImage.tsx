
import React, { useState, useEffect } from 'react';
import { Utensils, ImageOff } from 'lucide-react';

interface LazyImageProps {
  src: string;
  alt: string;
  className?: string;
}

/**
 * A robust Lazy Loading Image component for MPSU Espresso.
 * Implements a progressive blur-to-sharp transition and sophisticated shimmer placeholders.
 */
const LazyImage: React.FC<LazyImageProps> = ({ src, alt, className }) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState(false);

  // Reset states whenever the source changes to handle dynamic updates
  useEffect(() => {
    setIsLoaded(false);
    setError(false);
  }, [src]);

  // A high-quality default image for items without a valid source
  const defaultPlaceholder = 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?q=80&w=300&h=300&auto=format&fit=crop';

  return (
    <div className={`relative overflow-hidden bg-slate-100 group ${className}`}>
      {/* 1. Shimmer Layer: Displayed while loading and no error */}
      {!isLoaded && !error && (
        <div className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
          <div className="absolute inset-0 bg-slate-100 animate-shimmer-fast bg-[length:200%_100%] bg-gradient-to-r from-slate-100 via-slate-200/50 to-slate-100" />
          <div className="relative z-20 flex flex-col items-center opacity-30">
            <Utensils className="w-6 h-6 mb-1 text-slate-400" />
            <span className="text-[8px] font-bold uppercase tracking-widest text-slate-500">Loading...</span>
          </div>
        </div>
      )}
      
      {/* 2. Error State: Displayed if the image fails to load */}
      {error ? (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-red-50/50 text-red-300 border border-red-100/50">
          <div className="p-3 bg-white rounded-full shadow-sm mb-2 border border-red-50">
            <ImageOff className="w-5 h-5" />
          </div>
          <span className="text-[9px] font-black uppercase tracking-tighter text-red-400 px-2 py-0.5 bg-red-100/50 rounded">Image Error</span>
        </div>
      ) : (
        /* 3. Progressive Image: Features a blur-to-sharp transition */
        <img
          src={src || defaultPlaceholder}
          alt={alt}
          loading="lazy"
          onLoad={() => setIsLoaded(true)}
          onError={() => setError(true)}
          className={`
            w-full h-full object-cover transition-all duration-700 ease-out
            ${isLoaded ? 'opacity-100 blur-0 scale-100' : 'opacity-0 blur-xl scale-110'}
          `}
        />
      )}
      
      {/* 4. Overlay Shine Effect (Hover) */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-tr from-white/0 via-white/5 to-white/0 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

      <style>{`
        @keyframes shimmer-fast {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        .animate-shimmer-fast {
          animation: shimmer-fast 2s infinite linear;
        }
      `}</style>
    </div>
  );
};

export default LazyImage;
