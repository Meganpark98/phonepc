import React from 'react';
import { Link, useLocation } from 'react-router-dom';

interface LayoutProps {
  children: React.ReactNode;
  walletAddress: string | null;
  onConnect: () => void;
}

export const Layout: React.FC<LayoutProps> = ({ children, walletAddress, onConnect }) => {
  const location = useLocation();

  const isActive = (path: string) => {
    return location.pathname === path ? "bg-indigo-100 text-indigo-700" : "text-gray-500 hover:text-gray-700";
  };

  return (
    <div className="min-h-screen flex flex-col items-center bg-gray-50">
      <header className="w-full bg-white shadow-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="text-xl font-bold text-indigo-600">PhoneEscrow</span>
          </div>
          <div>
             {walletAddress ? (
               <span className="text-sm font-mono bg-gray-100 px-3 py-1 rounded-full border border-gray-200">
                 {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
               </span>
             ) : (
               <button 
                 onClick={onConnect}
                 className="bg-indigo-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-indigo-700 transition"
               >
                 Connect Wallet
               </button>
             )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg p-4 mt-6">
        <div className="bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
          <div className="flex border-b border-gray-100">
            <Link to="/" className={`flex-1 py-4 text-center font-medium transition ${isActive('/')}`}>
              Send
            </Link>
            <Link to="/claim" className={`flex-1 py-4 text-center font-medium transition ${isActive('/claim')}`}>
              Claim
            </Link>
          </div>
          <div className="p-6">
            {children}
          </div>
        </div>
      </main>
      
      <footer className="py-6 text-center text-gray-400 text-sm">
        Running on GIWA Testnet
      </footer>
    </div>
  );
};
