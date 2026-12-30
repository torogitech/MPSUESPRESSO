import React, { useState } from 'react';
import { 
  LayoutDashboard, 
  ShoppingCart, 
  Table as TableIcon, 
  Package, 
  BarChart3, 
  Settings as SettingsIcon,
  UserCircle,
  ChevronRight,
  ChevronLeft,
  LogOut,
  Receipt
} from 'lucide-react';
import { View, User } from '../types';

interface SidebarProps {
  currentView: View;
  onViewChange: (view: View) => void;
  onLogout: () => void;
  user: User | null;
}

const Sidebar: React.FC<SidebarProps> = ({ currentView, onViewChange, onLogout, user }) => {
  const [isCollapsed, setIsCollapsed] = useState(true);

  const menuItems = [
    { view: View.DASHBOARD, icon: LayoutDashboard, label: 'Overview', roles: ['admin', 'staff'] },
    { view: View.POS, icon: ShoppingCart, label: 'Menu', roles: ['admin', 'staff'] },
    { view: View.TABLES, icon: TableIcon, label: 'Table Management', roles: ['admin'] },
    { view: View.TRANSACTIONS, icon: Receipt, label: 'Transactions', roles: ['admin'] },
    { view: View.INVENTORY, icon: Package, label: 'Inventory', roles: ['admin'] },
    { view: View.EXPENSES, icon: Receipt, label: 'Expenses', roles: ['admin'] },
    { view: View.HISTORY, icon: BarChart3, label: 'Sales Analytics', roles: ['admin'] },
    { view: View.SETTINGS, icon: SettingsIcon, label: 'Settings', roles: ['admin'] },
  ];

  const filteredMenuItems = menuItems.filter(item => 
    !item.roles || (user && item.roles.includes(user.role))
  );

  return (
    <aside
      className={`${
        isCollapsed ? 'w-20' : 'w-64'
      } bg-gradient-to-b from-[#1b2e07] via-[#2e520d] to-[#0f5132] h-full flex flex-col border-r border-emerald-950/30 transition-all duration-200 relative flex-shrink-0 text-white`}
    >
      {/* Collapse / Expand Toggle */}
      <button
        type="button"
        onClick={() => setIsCollapsed(prev => !prev)}
        title={isCollapsed ? 'Expand menu' : 'Collapse menu'}
        aria-label={isCollapsed ? 'Expand menu' : 'Collapse menu'}
        aria-expanded={!isCollapsed}
        className="absolute -right-3.5 top-8 w-7 h-7 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-600 hover:text-[#1b2e07] hover:border-lime-400 transition-colors z-20"
      >
        {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
      </button>

      <div className={`${isCollapsed ? 'p-4' : 'p-6'} flex-1 overflow-y-auto custom-scrollbar`}>
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'space-x-3'} mb-8`}>
          <div className="w-10 h-10 bg-white/15 border border-white/20 rounded-lg flex items-center justify-center shadow-md overflow-hidden flex-shrink-0">
            <img src="https://s13.gifyu.com/images/bqN3M.png" alt="MPSU Espresso Logo" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          </div>
          {!isCollapsed && (
            <div className="overflow-hidden">
              <span className="font-bold text-xl text-white tracking-tight leading-tight block whitespace-nowrap">
                MPSU
              </span>
              <span className="text-lime-300 text-xs uppercase font-bold tracking-widest whitespace-nowrap">
                Espresso
              </span>
            </div>
          )}
        </div>

        <nav className="space-y-1">
          {filteredMenuItems.map((item) => {
            const isSalesSubView =
              item.view === View.TRANSACTIONS &&
              (currentView === View.TOTAL_REVENUE ||
                currentView === View.DAILY_SALES ||
                currentView === View.WEEKLY_SALES ||
                currentView === View.MONTHLY_SALES);
            const isActive = currentView === item.view || isSalesSubView;

            return (
              <button
                key={item.view}
                onClick={() => onViewChange(item.view)}
                title={isCollapsed ? item.label : undefined}
                aria-label={item.label}
                className={`w-full flex items-center ${
                  isCollapsed ? 'justify-center px-0 py-3' : 'space-x-3 px-4 py-3'
                } rounded-xl transition-all duration-200 ${
                  isActive
                    ? 'bg-white text-[#1b2e07] shadow-lg font-semibold'
                    : 'text-lime-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <item.icon className="w-5 h-5 flex-shrink-0" />
                {!isCollapsed && (
                  <span className="font-medium text-xs whitespace-nowrap">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className={`mt-auto ${isCollapsed ? 'p-4' : 'p-6'} space-y-2 border-t border-white/15`}>
        {user && (
          user.role === 'admin' ? (
            <button
              onClick={() => onViewChange(View.PROFILE)}
              title={isCollapsed ? `${user.username} (${user.role})` : undefined}
              aria-label="Profile Management"
              className={`w-full ${
                isCollapsed ? 'justify-center px-0 py-2.5' : 'px-4 py-3 space-x-3'
              } rounded-2xl border transition-all duration-200 flex items-center group ${
                currentView === View.PROFILE 
                  ? 'bg-white border-white text-[#1b2e07] shadow-lg' 
                  : 'bg-white/10 border-white/15 hover:bg-white/15 hover:border-white/30 text-white'
              }`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                currentView === View.PROFILE ? 'bg-lime-100 text-[#1b2e07]' : 'bg-white/15 text-lime-200 group-hover:bg-white/25 group-hover:text-white'
              }`}>
                <UserCircle className="w-5 h-5" />
              </div>
              {!isCollapsed && (
                <>
                  <div className="overflow-hidden text-left flex-1">
                    <p className={`text-sm font-bold truncate ${currentView === View.PROFILE ? 'text-[#1b2e07]' : 'text-white'}`}>
                      {user.username}
                    </p>
                    <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded leading-none inline-block ${
                      currentView === View.PROFILE 
                        ? 'bg-lime-100 text-lime-900' 
                        : 'bg-lime-300/20 text-lime-200'
                    }`}>
                      {user.role}
                    </span>
                  </div>
                  <ChevronRight className={`w-4 h-4 transition-transform ${currentView === View.PROFILE ? 'text-[#1b2e07]/60' : 'text-white/50 group-hover:translate-x-1'}`} />
                </>
              )}
            </button>
          ) : (
            <div
              title={isCollapsed ? `${user.username} (${user.role})` : undefined}
              className={`w-full ${
                isCollapsed ? 'justify-center px-0 py-2.5' : 'px-4 py-3 space-x-3'
              } rounded-2xl border bg-white/10 border-white/15 text-white flex items-center`}
            >
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-white/15 text-lime-200">
                <UserCircle className="w-5 h-5" />
              </div>
              {!isCollapsed && (
                <div className="overflow-hidden text-left flex-1">
                  <p className="text-sm font-bold truncate text-white">{user.username}</p>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded leading-none inline-block bg-lime-300/20 text-lime-200">
                    {user.role}
                  </span>
                </div>
              )}
            </div>
          )
        )}

        <button 
          onClick={onLogout}
          title={isCollapsed ? 'Sign Out' : undefined}
          aria-label="Sign Out"
          className={`w-full flex items-center ${
            isCollapsed ? 'justify-center px-0 py-3' : 'space-x-3 px-4 py-3'
          } rounded-xl text-rose-200 hover:bg-rose-500/20 hover:text-white transition-colors`}
        >
          <LogOut className="w-5 h-5 flex-shrink-0" />
          {!isCollapsed && <span className="font-medium text-sm whitespace-nowrap">Sign Out</span>}
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;