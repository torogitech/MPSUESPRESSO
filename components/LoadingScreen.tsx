
import React from 'react';

const LoadingScreen: React.FC = () => {
  return (
    <div className="fixed inset-0 bg-white flex flex-col items-center justify-center z-50">
      <div className="relative w-24 h-24 mb-6">
        <div className="absolute inset-0 border-4 border-[#4d7c0f] border-t-transparent rounded-full animate-spin"></div>
        <div className="absolute inset-4 border-4 border-[#bef264] border-b-transparent rounded-full animate-spin-slow" style={{ animationDuration: '3s' }}></div>
        <div className="absolute inset-0 flex items-center justify-center">
          <img src="https://s13.gifyu.com/images/bqN3M.png" alt="MPSU Espresso Logo" className="w-12 h-12 object-contain" referrerPolicy="no-referrer" />
        </div>
      </div>
      <h1 className="text-3xl font-bold text-slate-900 tracking-widest mb-2">MPSU ESPRESSO</h1>
      <p className="text-[#4d7c0f] font-medium animate-pulse">Initializing POS System...</p>
    </div>
  );
};

export default LoadingScreen;
