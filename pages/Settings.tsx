
import React, { useMemo, useRef, useState } from 'react';
import { Palette, Check, CheckCircle2, Database, Download, Upload, FileSpreadsheet, FileText, RotateCcw, ListTodo, ShieldCheck, User as UserIcon, Package, Table as TableIcon, ShoppingCart, Settings as SettingsIcon, Search, UserPlus, Edit2, Trash2, X, AlertTriangle } from 'lucide-react';
import { ThemeConfig, AuditLog, User } from '../types';
import { formatDateTime } from '../utils/formatters';
import {
  DatabaseBackupPayload,
  ParsedDatabaseImport,
  downloadDatabaseExcelTemplate,
  parseUploadedDatabaseFile,
} from '../utils/databaseBackup';
import { downloadSystemManualDocx } from '../utils/systemManualDocx';

const THEME_PRESETS = [
  { label: 'Default Lime', primary: '#4d7c0f', accent: '#bef264' },
  { label: 'Mountain Teal', primary: '#0d9488', accent: '#99f6e4' },
  { label: 'College Blue', primary: '#1d4ed8', accent: '#93c5fd' },
  { label: 'Cherry Red', primary: '#be123c', accent: '#fda4af' },
  { label: 'Royal Purple', primary: '#7e22ce', accent: '#d8b4fe' },
  { label: 'Graphite', primary: '#334155', accent: '#94a3b8' },
];

const AUDIT_CATEGORY_CONFIG: Record<AuditLog['category'], { color: string; icon: React.ReactNode }> = {
  transaction: { color: 'bg-emerald-100 text-emerald-700', icon: <ShoppingCart className="w-4 h-4" /> },
  inventory: { color: 'bg-amber-100 text-amber-700', icon: <Package className="w-4 h-4" /> },
  table: { color: 'bg-blue-100 text-blue-700', icon: <TableIcon className="w-4 h-4" /> },
  profile: { color: 'bg-purple-100 text-purple-700', icon: <UserIcon className="w-4 h-4" /> },
  system: { color: 'bg-slate-100 text-slate-700', icon: <SettingsIcon className="w-4 h-4" /> },
};

const DEFAULT_AUDIT_CATEGORY = {
  color: 'bg-slate-100 text-slate-700',
  icon: <ListTodo className="w-4 h-4" />,
};

const parseSaveErrorMessage = (error: unknown): string => {
  let msg = error instanceof Error && error.message ? error.message : 'An error occurred while saving the user.';
  try {
    const parsed = JSON.parse(msg);
    if (parsed?.error) msg = parsed.error;
  } catch {
    // Non-JSON error message; keep original string
  }
  return msg.includes('EMAIL_EXISTS')
    ? 'A user with this email address already exists in the system.'
    : msg;
};

interface SettingsProps {
  theme: ThemeConfig;
  onThemeChange: (theme: ThemeConfig) => void;
  onExportBackup: () => Promise<DatabaseBackupPayload>;
  onImportBackup: (payload: DatabaseBackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  onResetToDefault: () => Promise<void>;
  auditLogs?: AuditLog[];
  users?: User[];
  onAddUser?: (user: User) => Promise<void>;
  onUpdateUser?: (uid: string, data: Partial<User>) => Promise<void>;
  onDeleteUser?: (uid: string) => void;
  currentAdminId?: string;
}

const Settings: React.FC<SettingsProps> = ({ 
  theme, 
  onThemeChange, 
  onExportBackup,
  onImportBackup,
  onResetToDefault,
  auditLogs = [],
  users = [],
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  currentAdminId
}) => {
  const [logSearch, setLogSearch] = useState('');
  const [logFilter, setLogFilter] = useState<AuditLog['category'] | 'all'>('all');
  
  // User Management State
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [userForm, setUserForm] = useState<Partial<User>>({
    username: '',
    role: 'staff',
    email: '',
    uid: ''
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Database Backup & Template State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ fileName: string; parsed: ParsedDatabaseImport } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [dbFeedback, setDbFeedback] = useState<{ type: 'success' | 'error'; title: string; message: string } | null>(null);

  // Reset to Default State
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccessNotice, setResetSuccessNotice] = useState(false);
  const [isResetSuccessModalOpen, setIsResetSuccessModalOpen] = useState(false);
  const [isExportingManual, setIsExportingManual] = useState(false);

  const handleOpenUserModal = (user?: User) => {
    setUserFormError(null);
    if (user) {
      setEditingUser(user);
      setUserForm(user);
    } else {
      setEditingUser(null);
      setUserForm({ username: '', role: 'staff', email: '', uid: '' });
    }
    setIsUserModalOpen(true);
  };

  const [isSavingUser, setIsSavingUser] = useState(false);

  const handleSaveUser = async () => {
    setUserFormError(null);
    if (!userForm.username || !userForm.role || !userForm.email || (!editingUser && !userForm.password)) {
      setUserFormError('Please fill in all required fields (Username, Role, Email, Password)');
      return;
    }

    if (!editingUser && userForm.password && userForm.password.length < 6) {
      setUserFormError('Password must be at least 6 characters long.');
      return;
    }

    const emailToCheck = userForm.email.trim().toLowerCase();
    const isDuplicate = users.some(
      (u) => u.email?.trim().toLowerCase() === emailToCheck && u.uid !== editingUser?.uid
    );

    if (isDuplicate) {
      setUserFormError('Error: A user with this email address already exists in the system.');
      return;
    }

    setIsSavingUser(true);
    try {
      if (editingUser) {
        await onUpdateUser?.(editingUser.uid, userForm);
      } else {
        await onAddUser?.(userForm as User);
      }
      setIsUserModalOpen(false);
    } catch (error: unknown) {
      setUserFormError(parseSaveErrorMessage(error));
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleDeleteConfirm = () => {
    if (confirmDeleteId) {
      onDeleteUser?.(confirmDeleteId);
      setConfirmDeleteId(null);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return auditLogs.filter(log => {
      if (logFilter !== 'all' && log.category !== logFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.user.username.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, logSearch, logFilter]);

  const getCategoryMeta = (category: AuditLog['category']) =>
    AUDIT_CATEGORY_CONFIG[category] || DEFAULT_AUDIT_CATEGORY;

  const handleChange = (key: keyof ThemeConfig, value: string) => {
    onThemeChange({ ...theme, [key]: value });
  };

  const handleDownloadBackup = async () => {
    setDbFeedback(null);
    setIsExportingBackup(true);
    try {
      const payload = await onExportBackup();
      setDbFeedback({
        type: 'success',
        title: 'Backup Downloaded',
        message: `Exported ${payload.products.length} menu items, ${payload.tables.length} tables, ${payload.orders.length} orders, and ${payload.expenses.length} expenses.`,
      });
    } catch (error) {
      setDbFeedback({
        type: 'error',
        title: 'Backup Failed',
        message: error instanceof Error ? error.message : 'Unable to export database backup.',
      });
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleDownloadTemplate = () => {
    setDbFeedback(null);
    try {
      downloadDatabaseExcelTemplate();
      setDbFeedback({
        type: 'success',
        title: 'Excel Template Downloaded',
        message: 'Fill out the sheets you want to populate (such as Menu Items) and upload the file here.',
      });
    } catch (error) {
      setDbFeedback({
        type: 'error',
        title: 'Template Error',
        message: error instanceof Error ? error.message : 'Unable to generate Excel template.',
      });
    }
  };

  const handleExportSystemManualDocx = async () => {
    setDbFeedback(null);
    setIsExportingManual(true);
    try {
      await downloadSystemManualDocx();
      setDbFeedback({
        type: 'success',
        title: 'System Manual Exported',
        message: 'Downloaded MPSU_Espresso_System_Manual.docx with architecture, role flowcharts, and full guides.',
      });
    } catch (error) {
      setDbFeedback({
        type: 'error',
        title: 'Manual Export Failed',
        message: error instanceof Error ? error.message : 'Unable to export System Manual (.docx).',
      });
    } finally {
      setIsExportingManual(false);
    }
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDbFeedback(null);
    try {
      const parsed = await parseUploadedDatabaseFile(file);
      if (parsed.totalRecords === 0) {
        setDbFeedback({
          type: 'error',
          title: 'No Data Found',
          message: 'The uploaded file did not contain any valid rows to import.',
        });
        return;
      }
      setImportMode('merge');
      setPendingImport({ fileName: file.name, parsed });
    } catch (error) {
      setDbFeedback({
        type: 'error',
        title: 'Invalid File',
        message: error instanceof Error ? error.message : 'Could not read the uploaded Excel or backup file.',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setIsImportingBackup(true);
    try {
      await onImportBackup(pendingImport.parsed.payload, importMode);
      const count = pendingImport.parsed.totalRecords;
      setPendingImport(null);
      setDbFeedback({
        type: 'success',
        title: importMode === 'replace' ? 'Database Restored' : 'Data Imported',
        message: `Successfully processed ${count} record(s) into the database.`,
      });
    } catch (error) {
      setDbFeedback({
        type: 'error',
        title: 'Upload Failed',
        message: error instanceof Error ? error.message : 'Failed to upload data to the database.',
      });
    } finally {
      setIsImportingBackup(false);
    }
  };

  const handleExecuteResetToDefault = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') return;
    setResetError(null);
    setIsResetting(true);
    try {
      await onResetToDefault();
      setIsResetModalOpen(false);
      setResetConfirmText('');
      setResetSuccessNotice(true);
      setIsResetSuccessModalOpen(true);
      setDbFeedback({
        type: 'success',
        title: 'System Reset to Default',
        message: 'The system has been reset to its default settings. User accounts were preserved.',
      });
    } catch (error) {
      setResetError(error instanceof Error ? error.message : 'Failed to reset system data.');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="h-full w-full min-w-0 bg-slate-50/40 relative flex flex-col overflow-hidden">
      <div className="flex-1 w-full min-w-0 overflow-y-auto overflow-x-hidden custom-scrollbar p-4 sm:p-6 lg:p-8 animate-fade-in">
        <div className="bg-gradient-to-r from-[#1b2e07] via-[#2e520d] to-[#0f5132] text-white rounded-3xl px-6 py-5 shadow-md shadow-emerald-950/10 mb-6 lg:mb-8">
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">Settings</h1>
          <p className="text-sm text-lime-100/85 mt-0.5">Customize interface, back up data, manage users, and review audit activity</p>
        </div>

        <div className="w-full space-y-6">
          {/* Top Row: Color Theme + Database Management */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            <section className="xl:col-span-8 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm min-w-0">
              <div className="flex items-center space-x-3 mb-6">
                <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center shrink-0">
                  <Palette className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-slate-900">Color Theme</h3>
                  <p className="text-xs text-slate-500">Adjust primary and accent colors across the workspace</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
                <div className="space-y-6 min-w-0">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2.5">Primary Color</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={theme.primary}
                        onChange={(e) => handleChange('primary', e.target.value)}
                        aria-label="Primary color picker"
                        className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-slate-200 cursor-pointer bg-transparent shrink-0 p-0.5"
                      />
                      <input
                        type="text"
                        value={theme.primary.toUpperCase()}
                        onChange={(e) => handleChange('primary', e.target.value)}
                        aria-label="Primary color hex"
                        className="min-w-0 flex-1 bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 font-mono focus:outline-none focus:border-primary"
                      />
                    </div>
                    <p className="text-xs text-slate-400 mt-2">Used for buttons, sidebars, and main branding.</p>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2.5">Accent Color</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={theme.accent}
                        onChange={(e) => handleChange('accent', e.target.value)}
                        aria-label="Accent color picker"
                        className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-slate-200 cursor-pointer bg-transparent shrink-0 p-0.5"
                      />
                      <input
                        type="text"
                        value={theme.accent.toUpperCase()}
                        onChange={(e) => handleChange('accent', e.target.value)}
                        aria-label="Accent color hex"
                        className="min-w-0 flex-1 bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 font-mono focus:outline-none focus:border-primary"
                      />
                    </div>
                    <p className="text-xs text-slate-400 mt-2">Used for highlights, progress bars, and alerts.</p>
                  </div>
                </div>

                <div className="min-w-0 flex flex-col justify-between gap-6">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2.5">Quick Presets</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {THEME_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => onThemeChange({ primary: p.primary, accent: p.accent })}
                          className={`flex items-center space-x-2.5 p-2.5 sm:p-3 rounded-xl border transition-all text-left min-w-0 ${
                            theme.primary === p.primary ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'border-slate-200 hover:border-primary/50'
                          }`}
                        >
                          <div className="flex -space-x-2 shrink-0">
                            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-white" style={{ backgroundColor: p.primary }}></div>
                            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-white" style={{ backgroundColor: p.accent }}></div>
                          </div>
                          <span className="text-xs sm:text-sm font-medium text-slate-700 truncate">{p.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Live Preview</h4>
                      <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center">
                        <Check className="w-3.5 h-3.5 text-white" />
                      </div>
                    </div>
                    <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden mb-3">
                      <div className="h-full bg-primary transition-all" style={{ width: '70%' }}></div>
                    </div>
                    <button
                      type="button"
                      className="w-full py-2 bg-primary text-white rounded-lg text-xs font-bold shadow-sm"
                    >
                      Action Button
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="xl:col-span-4 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm min-w-0 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold text-slate-900">Database Management</h3>
                    <p className="text-xs text-slate-500">Backup, restore &amp; Excel data import</p>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
                  <h4 className="font-bold text-slate-900 text-sm">Database Backup &amp; Excel Template</h4>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Download a full Excel backup of all database records (menu items, tables, orders, expenses, balances, losses, and logs) or re-upload a file to recover lost data. You can also download the Excel template to populate menu items and system data.
                  </p>
                </div>

                {dbFeedback && (
                  <div
                    className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                      dbFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {dbFeedback.type === 'success' ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{dbFeedback.title}</p>
                      <p className="mt-0.5 leading-relaxed">{dbFeedback.message}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDbFeedback(null)}
                      aria-label="Dismiss notification"
                      className="text-slate-400 hover:text-slate-600 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.json"
                  onChange={handleSelectImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  disabled={isExportingBackup || isImportingBackup}
                  className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 bg-primary text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:bg-primary/90 transition-all active:scale-95 disabled:opacity-50"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{isExportingBackup ? 'Downloading Backup...' : 'Download Database Backup'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isExportingBackup || isImportingBackup}
                  className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 bg-slate-900 text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:bg-slate-800 transition-all active:scale-95 disabled:opacity-50"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Upload Backup / Data File</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={isExportingBackup || isImportingBackup}
                  className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-50 hover:border-slate-300 transition-all active:scale-95 disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>Download Excel Template</span>
                </button>
              </div>
            </section>
          </div>

          {/* User Management */}
          <section className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center shrink-0">
                  <UserIcon className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-slate-900">User Management</h3>
                  <p className="text-xs text-slate-500">{users.length} registered system {users.length === 1 ? 'account' : 'accounts'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleOpenUserModal()}
                className="flex items-center space-x-2 px-4 py-2.5 bg-primary text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:bg-primary/90 transition-all whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>Add User</span>
              </button>
            </div>

            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
              {users.length > 0 ? users.map((user) => (
                <div key={user.uid} className="p-4 bg-white flex items-start justify-between gap-3">
                  <div className="flex items-start space-x-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center overflow-hidden shrink-0">
                      {user.photoURL ? (
                        <img src={user.photoURL} alt={user.username} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <UserIcon className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 truncate">{user.username}</span>
                        <span className={`text-[11px] font-semibold capitalize ${
                          user.role === 'admin' ? 'text-purple-700' : 'text-blue-700'
                        }`}>
                          · {user.role}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{user.email || '—'}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5">{user.uid}</p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenUserModal(user)}
                      aria-label={`Edit ${user.username}`}
                      className="p-2 text-slate-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {user.uid !== currentAdminId && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(user.uid)}
                        aria-label={`Delete ${user.username}`}
                        className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )) : (
                <div className="p-8 text-center text-sm text-slate-400">No users found.</div>
              )}
            </div>

            {/* Tablet & Desktop Table (>= md) */}
            <div className="hidden md:block border border-slate-100 rounded-2xl overflow-hidden">
              <div className="w-full overflow-x-auto custom-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">User</th>
                      <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">Role</th>
                      <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">Email</th>
                      <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.length > 0 ? users.map((user) => (
                      <tr key={user.uid} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center space-x-3 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center overflow-hidden shrink-0">
                              {user.photoURL ? (
                                <img src={user.photoURL} alt={user.username} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                <UserIcon className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span className="text-sm font-bold text-slate-900 truncate">{user.username}</span>
                              <span className="text-[11px] text-slate-400 font-mono truncate max-w-[200px] lg:max-w-xs">{user.uid}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                            user.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                          }`}>
                            {user.role}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600 max-w-[240px] truncate">
                          {user.email || '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenUserModal(user)}
                              aria-label={`Edit ${user.username}`}
                              className="p-2 text-slate-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-colors"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {user.uid !== currentAdminId && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(user.uid)}
                                aria-label={`Delete ${user.username}`}
                                className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-400">
                          No users found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* System Audit Trail */}
          <section className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-slate-900">System Audit Trail</h3>
                  <p className="text-xs text-slate-500">Recent administrative and POS activity</p>
                </div>
              </div>
              <span className="text-xs font-semibold text-primary whitespace-nowrap">
                Admin Only · Last 200 events
              </span>
            </div>

            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1 min-w-0 relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                  <input
                    type="text"
                    placeholder="Search logs by action, detail, or user..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:border-primary"
                  />
                </div>
                <select
                  value={logFilter}
                  onChange={(e) => setLogFilter(e.target.value as any)}
                  aria-label="Filter audit logs by category"
                  className="w-full sm:w-48 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-primary shrink-0"
                >
                  <option value="all">All Categories</option>
                  <option value="transaction">Transactions</option>
                  <option value="inventory">Inventory</option>
                  <option value="table">Tables</option>
                  <option value="profile">Profiles</option>
                  <option value="system">System</option>
                </select>
              </div>

              {/* Mobile Audit List (< md) */}
              <div className="md:hidden divide-y divide-slate-100 border border-slate-100 rounded-xl max-h-[420px] overflow-y-auto custom-scrollbar">
                {filteredLogs.length > 0 ? filteredLogs.map((log) => {
                  const meta = getCategoryMeta(log.category);
                  return (
                    <div key={log.id} className="p-3.5 bg-white space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">{log.action}</span>
                        <span className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${meta.color}`}>
                          {meta.icon}
                          <span>{log.category}</span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 break-words leading-relaxed">{log.details}</p>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                        <span className="font-medium text-slate-500">{log.user.username} ({log.user.role})</span>
                        <span className="tabular-nums">{formatDateTime(log.timestamp)}</span>
                      </div>
                    </div>
                  );
                }) : (
                  <div className="p-8 text-center text-slate-400 italic text-sm">
                    No audit logs found matching your criteria.
                  </div>
                )}
              </div>

              {/* Tablet & Desktop Audit Table (>= md) */}
              <div className="hidden md:block border border-slate-100 rounded-2xl overflow-hidden">
                <div className="max-h-[460px] overflow-y-auto overflow-x-auto custom-scrollbar">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-100 z-10">
                      <tr>
                        <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">Timestamp</th>
                        <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">User</th>
                        <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">Category</th>
                        <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">Action</th>
                        <th className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLogs.length > 0 ? (
                        filteredLogs.map((log) => {
                          const meta = getCategoryMeta(log.category);
                          return (
                            <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                                {formatDateTime(log.timestamp)}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="flex flex-col">
                                  <span className="text-xs font-bold text-slate-900">{log.user.username}</span>
                                  <span className="text-[10px] text-slate-400 uppercase tracking-tighter">{log.user.role}</span>
                                </div>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className={`inline-flex items-center space-x-1.5 px-2 py-1 rounded-lg text-[10px] font-bold uppercase ${meta.color}`}>
                                  {meta.icon}
                                  <span>{log.category}</span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                                {log.action}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-500 max-w-md truncate" title={log.details}>
                                {log.details}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} className="px-4 py-12 text-center text-slate-400 italic text-sm">
                            No audit logs found matching your criteria.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          {/* System Documentation (.docx) */}
          <section className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm min-w-0">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start space-x-3 min-w-0">
                <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                  <FileText className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-slate-900">System Manual (.docx)</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Export the complete System &amp; Operations Manual as a Word (.docx) document including the System Architecture diagram, Admin/Staff/Customer Mermaid.js flowcharts, step-by-step decision branches, and technical reference.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportSystemManualDocx}
                disabled={isExportingManual}
                className="inline-flex items-center justify-center space-x-2 px-5 py-2.5 bg-primary text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:bg-primary/90 transition-all active:scale-95 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{isExportingManual ? 'Generating DOCX...' : 'Export System Manual (.docx)'}</span>
              </button>
            </div>
          </section>

          {/* Reset to Default */}
          <section className="bg-white p-4 sm:p-6 rounded-2xl border border-rose-200 shadow-sm min-w-0 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start space-x-3 min-w-0">
                <div className="w-10 h-10 bg-rose-600 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                  <RotateCcw className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-slate-900">Reset to Default</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Erase all system data (menu items, tables, orders, expenses, inventory balances, sales losses, audit logs, and theme customization) while keeping all user accounts intact.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetError(null);
                  setResetConfirmText('');
                  setIsResetModalOpen(true);
                }}
                className="inline-flex items-center justify-center space-x-2 px-5 py-2.5 bg-rose-600 text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:bg-rose-700 transition-all active:scale-95 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Reset System Data</span>
              </button>
            </div>

            {resetSuccessNotice && (
              <div
                role="status"
                className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-950 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0 text-xs">
                    <p className="font-bold">System Reset Complete</p>
                    <p className="text-emerald-800 mt-0.5">
                      The system has been reset to its default settings. All operational data was cleared and user accounts were preserved.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setResetSuccessNotice(false)}
                  aria-label="Dismiss reset notification"
                  className="text-emerald-600/70 hover:text-emerald-900 p-0.5 rounded transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* User Add/Edit Modal */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-scale-up border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                  <UserPlus className="w-5 h-5 text-primary" />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                  {editingUser ? 'Edit User' : 'Add New User'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsUserModalOpen(false)}
                aria-label="Close modal"
                className="p-2 hover:bg-slate-100 rounded-full transition-colors"
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar">
              {userFormError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-2">
                  <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-rose-600 font-medium">{userFormError}</p>
                </div>
              )}
              {editingUser && (
                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">User ID (UID)</label>
                  <input
                    type="text"
                    disabled
                    value={userForm.uid}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary disabled:opacity-50"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Username</label>
                <input
                  type="text"
                  value={userForm.username}
                  onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                  placeholder="Display Name"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Email Address</label>
                <input
                  type="email"
                  value={userForm.email || ''}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  placeholder="user@example.com"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary"
                />
              </div>
              {!editingUser && (
                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Password</label>
                  <input
                    type="password"
                    value={userForm.password || ''}
                    onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                    placeholder="Enter password (min 6 characters)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-slate-900 focus:outline-none focus:border-primary"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">System Role</label>
                <div className="grid grid-cols-2 gap-3">
                  {['staff', 'admin'].map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setUserForm({ ...userForm, role: role as any })}
                      className={`py-3 rounded-xl border font-bold text-sm capitalize transition-all ${
                        userForm.role === role 
                          ? 'border-primary bg-primary/5 text-primary ring-2 ring-primary/20' 
                          : 'border-slate-200 text-slate-500 hover:border-slate-300'
                      }`}
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="p-5 sm:p-6 bg-slate-50 flex space-x-3 shrink-0 border-t border-slate-100">
              <button 
                type="button"
                onClick={() => setIsUserModalOpen(false)}
                className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-100 transition-all"
              >
                Cancel
              </button>
              <button 
                type="button"
                onClick={handleSaveUser}
                disabled={isSavingUser}
                className="flex-1 py-3 bg-primary text-white rounded-xl font-bold shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSavingUser ? 'Saving...' : (editingUser ? 'Update User' : 'Create User')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden animate-scale-up border border-slate-200">
            <div className="p-6 sm:p-8 text-center">
              <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Delete User?</h3>
              <p className="text-slate-500 text-sm">
                Are you sure you want to remove this user? This action cannot be undone and they will lose access to the system.
              </p>
            </div>
            <div className="p-5 sm:p-6 bg-slate-50 flex space-x-3">
              <button 
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-100 transition-all"
              >
                Cancel
              </button>
              <button 
                type="button"
                onClick={handleDeleteConfirm}
                className="flex-1 py-3 bg-rose-600 text-white rounded-xl font-bold shadow-lg shadow-rose-200 hover:bg-rose-700 transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload / Restore Database Modal */}
      {pendingImport && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden animate-scale-up border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-10 h-10 bg-primary/10 text-primary rounded-xl flex items-center justify-center shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-900">Import Database Data</h3>
                  <p className="text-xs text-slate-500 truncate">{pendingImport.fileName}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isImportingBackup}
                onClick={() => setPendingImport(null)}
                aria-label="Close import dialog"
                className="p-2 hover:bg-slate-100 rounded-full transition-colors disabled:opacity-40"
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="bg-slate-50 rounded-2xl border border-slate-200/80 p-4 space-y-2 text-xs">
                <p className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  Records Detected ({pendingImport.parsed.totalRecords} total)
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-500">Menu Items</span>
                    <span className="font-bold text-slate-900 tabular-nums">{pendingImport.parsed.counts.products}</span>
                  </div>
                  <div className="flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-500">Tables</span>
                    <span className="font-bold text-slate-900 tabular-nums">{pendingImport.parsed.counts.tables}</span>
                  </div>
                  <div className="flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-500">Orders</span>
                    <span className="font-bold text-slate-900 tabular-nums">{pendingImport.parsed.counts.orders}</span>
                  </div>
                  <div className="flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-500">Expenses</span>
                    <span className="font-bold text-slate-900 tabular-nums">{pendingImport.parsed.counts.expenses}</span>
                  </div>
                  <div className="flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-500">Inv. Balances</span>
                    <span className="font-bold text-slate-900 tabular-nums">{pendingImport.parsed.counts.inventoryBalances}</span>
                  </div>
                  <div className="flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-500">Sales Losses</span>
                    <span className="font-bold text-slate-900 tabular-nums">{pendingImport.parsed.counts.salesLosses}</span>
                  </div>
                  <div className="col-span-2 flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-500">Audit Logs</span>
                    <span className="font-bold text-slate-900 tabular-nums">{pendingImport.parsed.counts.auditLogs}</span>
                  </div>
                </div>
              </div>

              {pendingImport.parsed.warnings.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                  <p className="font-bold">Notes ({pendingImport.parsed.warnings.length})</p>
                  <ul className="list-disc pl-4 space-y-0.5 max-h-24 overflow-y-auto">
                    {pendingImport.parsed.warnings.slice(0, 6).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">Import Mode</p>
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                    importMode === 'merge'
                      ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <p className="text-sm font-bold text-slate-900">Merge &amp; Populate (Recommended for Templates)</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adds new records and updates matching IDs without deleting existing data in other tables.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                    importMode === 'replace'
                      ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-200'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <p className="text-sm font-bold text-slate-900">Full Restore (Replace Existing Data)</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Clears current non-user database tables and restores everything from this backup file. User accounts remain preserved.
                  </p>
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 bg-slate-50 border-t border-slate-100 flex space-x-3 shrink-0">
              <button
                type="button"
                disabled={isImportingBackup}
                onClick={() => setPendingImport(null)}
                className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-100 transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isImportingBackup}
                onClick={handleConfirmImport}
                className={`flex-1 py-3 text-white rounded-xl font-bold shadow-lg transition-all disabled:opacity-50 ${
                  importMode === 'replace'
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-200'
                    : 'bg-primary hover:bg-primary/90 shadow-primary/20'
                }`}
              >
                {isImportingBackup
                  ? 'Uploading...'
                  : importMode === 'replace'
                    ? 'Restore Backup'
                    : 'Import Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset to Default Confirmation Modal */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-scale-up border border-slate-200">
            <div className="p-6 sm:p-7 space-y-4">
              <div className="w-14 h-14 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div className="text-center space-y-1.5">
                <h3 className="text-xl font-bold text-slate-900">Reset System to Default?</h3>
                <p className="text-slate-500 text-sm leading-relaxed">
                  This will permanently erase all menu items, tables, orders, expenses, inventory balances, sales losses, notifications, and audit logs.
                </p>
                <p className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg py-1.5 px-3 inline-block">
                  All user accounts will be preserved.
                </p>
              </div>

              {resetError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                  {resetError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Type <span className="font-mono text-rose-600">RESET</span> to confirm
                </label>
                <input
                  type="text"
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="RESET"
                  disabled={isResetting}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="p-5 sm:p-6 bg-slate-50 flex space-x-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setIsResetModalOpen(false)}
                className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-100 transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isResetting || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                onClick={handleExecuteResetToDefault}
                className="flex-1 py-3 bg-rose-600 text-white rounded-xl font-bold shadow-lg shadow-rose-200 hover:bg-rose-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isResetting ? 'Resetting...' : 'Erase All Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* System Reset Success Notification Modal */}
      {isResetSuccessModalOpen && (
        <div className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reset-success-title"
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden animate-scale-up border border-slate-200"
          >
            <div className="p-6 sm:p-7 text-center space-y-3">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 id="reset-success-title" className="text-xl font-bold text-slate-900">
                System Reset Complete
              </h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                The system has been reset to its default settings.
              </p>
              <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl py-2 px-3">
                All operational data and theme settings were restored to default while user accounts were preserved.
              </p>
            </div>
            <div className="p-5 bg-slate-50 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsResetSuccessModalOpen(false)}
                className="w-full py-3 bg-primary hover:bg-primary/90 text-white rounded-xl font-bold shadow-md transition-all"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
