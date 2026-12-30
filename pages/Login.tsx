
import React, { useState } from 'react';
import { Mail, Lock, Eye, EyeOff, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { supabase } from '../supabase';

const Login: React.FC = () => {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setInfoMessage(null);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        const msg = signInError.message.toLowerCase();
        if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
          setError('Invalid credential or no user was found.');
        } else if (msg.includes('email not confirmed')) {
          setError('Please confirm your email address before signing in.');
        } else {
          setError(signInError.message || 'Failed to sign in. Please try again.');
        }
      }
      // onAuthStateChange in App.tsx will handle the rest
    } catch (err: any) {
      console.error('Login error:', err);
      setError('Failed to sign in. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setError('Enter your email address above first to reset your password.');
      return;
    }
    setError(null);
    setInfoMessage(null);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (resetError) {
        setError(resetError.message || 'Failed to send password reset email.');
      } else {
        setInfoMessage('Password reset instructions sent if an account exists for that email.');
      }
    } catch {
      setError('Failed to send password reset email.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-emerald-50/30 flex flex-col justify-between animate-fade-in font-sans">
      <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-[400px] flex flex-col items-center">
          {/* Top Icon Card */}
          <div className="flex items-center justify-center mb-8">
            <div className="w-16 h-16 bg-primary rounded-2xl shadow-xl shadow-primary/20 flex items-center justify-center border border-primary/10 overflow-hidden">
              <img src="https://s13.gifyu.com/images/bqN3M.png" alt="MPSU Espresso Logo" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            </div>
          </div>

          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-slate-900">Sign in with email</h1>
          </div>

          <form onSubmit={handleSubmit} className="w-full space-y-4 mb-6">
            {error && (
              <div className="bg-rose-50 border border-rose-200 text-rose-600 text-sm font-medium p-4 rounded-2xl animate-shake flex items-start space-x-3 shadow-sm">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            {infoMessage && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium p-4 rounded-2xl flex items-start space-x-3 shadow-sm">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{infoMessage}</span>
              </div>
            )}
            <div className="relative group">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors">
                <Mail className="w-5 h-5" />
              </div>
              <input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isSubmitting}
                className="w-full bg-slate-100/50 border border-transparent focus:border-primary focus:bg-white rounded-2xl py-4 pl-12 pr-4 text-slate-900 transition-all outline-none disabled:opacity-50"
              />
            </div>

            <div className="relative group">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors">
                <Lock className="w-5 h-5" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                className="w-full bg-slate-100/50 border border-transparent focus:border-primary focus:bg-white rounded-2xl py-4 pl-12 pr-12 text-slate-900 transition-all outline-none disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>

            <div className="flex justify-end">
              <button type="button" onClick={handleForgotPassword} className="text-sm font-semibold text-primary hover:underline">
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-primary text-white font-bold py-4 rounded-2xl shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center space-x-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Get Started</span>
              )}
            </button>
          </form>

          <p className="mt-6 text-[10px] text-slate-400 uppercase tracking-[0.2em] font-bold">
            Authorized Personnel Only
          </p>
        </div>
      </div>

      <footer className="w-full bg-[#0c3f14] shrink-0 border-t border-emerald-950/20">
        <img
          src="/assets/aistudio/Resized_Website-banner_26a376a7.png"
          alt="Mountain Province State University"
          className="w-full h-auto block max-w-[1600px] mx-auto"
        />
      </footer>
    </div>
  );
};

export default Login;
