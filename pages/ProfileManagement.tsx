
import React, { useState } from 'react';
import { 
  User as UserIcon, 
  CheckCircle2, 
  AlertCircle, 
  UserCircle, 
  IdCard, 
  ShieldCheck, 
  Lock 
} from 'lucide-react';
import { User } from '../types';
import { supabase, supabaseAuthHelper } from '../supabase';

interface ProfileManagementProps {
  user: User | null;
  onUpdateUser: (updatedUser: Partial<User>) => void;
}

const ProfileManagement: React.FC<ProfileManagementProps> = ({ user, onUpdateUser }) => {
  const [username, setUsername] = useState(user?.username || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState({ text: '', type: '' });

  const handleUpdateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setMessage({ text: 'Username cannot be empty.', type: 'error' });
      return;
    }
    onUpdateUser({ username });
    setMessage({ text: 'Profile updated successfully!', type: 'success' });
    setTimeout(() => setMessage({ text: '', type: '' }), 3000);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setMessage({ text: 'Passwords do not match.', type: 'error' });
      return;
    }
    if (newPassword.length < 6) {
      setMessage({ text: 'Password must be at least 6 characters.', type: 'error' });
      return;
    }
    
    const { data: sessionData } = await supabase.auth.getUser();
    const authEmail = sessionData.user?.email || user?.email;
    if (!sessionData.user || !authEmail) {
      setMessage({ text: 'No authenticated user found or email missing.', type: 'error' });
      return;
    }

    try {
      const { error: verifyError } = await supabaseAuthHelper.auth.signInWithPassword({
        email: authEmail,
        password: currentPassword,
      });

      if (verifyError) {
        setMessage({ text: 'Incorrect current password.', type: 'error' });
        setTimeout(() => setMessage({ text: '', type: '' }), 3000);
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        throw updateError;
      }

      setMessage({ text: 'Password changed successfully!', type: 'success' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      console.error('Password change error:', error);
      setMessage({ text: error?.message || 'Failed to change password. Please try again.', type: 'error' });
    }
    
    setTimeout(() => setMessage({ text: '', type: '' }), 3000);
  };

  return (
    <div className="p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in bg-white">
      <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 mb-8">
        <h1 className="text-2xl font-bold text-white tracking-tight">Profile Management</h1>
        <p className="text-lime-100/85 text-sm mt-0.5">Manage your account details and security settings</p>
      </div>

      {message.text && (
        <div className={`mb-6 p-4 rounded-xl flex items-center space-x-3 animate-fade-in ${
          message.type === 'success' ? 'bg-lime-50 text-lime-700 border border-lime-200' : 'bg-red-50 text-red-700 border border-red-200'
        }`}>
          {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
          <span className="text-sm font-bold">{message.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Profile Card */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="h-32 bg-primary relative">
              <div className="absolute -bottom-12 left-1/2 -translate-x-1/2 w-24 h-24 rounded-full border-4 border-white bg-slate-100 flex items-center justify-center shadow-lg overflow-hidden">
                <UserCircle className="w-16 h-16 text-slate-300" />
              </div>
            </div>
            <div className="pt-16 pb-8 px-6 text-center">
              <h3 className="text-xl font-bold text-slate-900">{user?.username}</h3>
              <span className={`inline-block mt-2 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
                user?.role === 'admin' ? 'bg-primary/10 text-primary' : 'bg-blue-100 text-blue-600'
              }`}>
                {user?.role} Access
              </span>
              
              <div className="mt-8 grid grid-cols-2 gap-4 border-t border-slate-100 pt-8">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Account Status</p>
                  <p className="text-sm font-bold text-lime-600">Active</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Last Login</p>
                  <p className="text-sm font-bold text-slate-700">Today</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Edit Forms */}
        <div className="lg:col-span-2 space-y-8">
          {/* General Information */}
          <section className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center">
              <IdCard className="w-5 h-5 mr-3 text-primary" />
              General Information
            </h3>
            <form onSubmit={handleUpdateProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">Display Name</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary transition-colors"
                />
              </div>
              <button
                type="submit"
                className="bg-primary hover:bg-primary-hover text-white font-bold py-3 px-8 rounded-2xl transition-all shadow-md active:scale-95"
              >
                Save Changes
              </button>
            </form>
          </section>

          {/* Security */}
          <section className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 mb-6 flex items-center">
              <ShieldCheck className="w-5 h-5 mr-3 text-primary" />
              Security Settings
            </h3>
            <form onSubmit={handleChangePassword} className="space-y-6">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">Current Password</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary transition-colors"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">New Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2 ml-1">Confirm New Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary transition-colors"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 px-8 rounded-2xl transition-all shadow-md active:scale-95"
              >
                Change Password
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ProfileManagement;
