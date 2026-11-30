'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoginInput, RegisterAdminInput, loginSchema, registerAdminSchema } from '@erp/shared';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Calculator,
  Eye,
  EyeOff,
  Factory,
  FileSpreadsheet,
  Lock,
  Mail,
  Phone,
  Shield,
  Store,
  User,
  Warehouse,
} from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { apiRequest, ApiError } from '@/lib/api-client';
import { ShurayaLogoMark } from '@/components/ui/shuraya-logo';

const PORTALS = [
  { label: 'Admin', email: 'owner@businesserp.local', icon: Shield },
  { label: 'Dealer', email: 'dealer@businesserp.local', icon: Store },
  { label: 'Accountant', email: 'accountant@businesserp.local', icon: Calculator },
  { label: 'Inventory', email: 'inventory@businesserp.local', icon: Boxes },
];

const ERP_HIGHLIGHTS = [
  {
    icon: Store,
    title: 'Dealer Network',
    desc: 'Orders, credit limits & live ledgers',
  },
  {
    icon: Warehouse,
    title: 'Warehouse & Stock',
    desc: 'Multi-location stock, GRN & transfers',
  },
  {
    icon: Factory,
    title: 'Production & Scrap',
    desc: 'Multi-worker job cards & scrap costing',
  },
  {
    icon: FileSpreadsheet,
    title: 'GST Billing & Finance',
    desc: 'Tax invoices, receipts & live reports',
  },
];

export default function LoginPage() {
  const { login, registerAdmin } = useAuth();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [selectedPortal, setSelectedPortal] = useState('Admin');
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [branding, setBranding] = useState<{ businessName: string; businessLogo: string | null }>({
    businessName: 'Saraswati Agro Industries',
    businessLogo: null,
  });

  useEffect(() => {
    apiRequest<{ businessName?: string; businessLogo?: string | null }>('/settings/branding', {
      skipAuthRefresh: true,
    })
      .then((b) => {
        if (b) {
          setBranding({
            businessName: b.businessName || 'Saraswati Agro Industries',
            businessLogo: b.businessLogo || null,
          });
        }
      })
      .catch(() => {});
  }, []);

  const {
    register,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const {
    register: registerField,
    handleSubmit: handleRegisterSubmit,
    formState: { errors: regErrors, isSubmitting: isRegistering },
  } = useForm<RegisterAdminInput>({
    resolver: zodResolver(registerAdminSchema),
  });

  const selectPortal = (p: (typeof PORTALS)[number]) => {
    setSelectedPortal(p.label);
    if (p.label !== 'Admin') {
      setMode('signin');
    }
    setValue('email', p.email, { shouldValidate: true });
    setServerError(null);
  };

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const loggedInUser = await login(values.email, values.password);
      router.replace(loggedInUser.profileCompleted ? '/dashboard' : '/profile');
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Unable to reach server. Please try again.');
      }
    }
  };

  const onRegisterAdmin = async (values: RegisterAdminInput) => {
    setServerError(null);
    try {
      const registeredUser = await registerAdmin({
        fullName: values.fullName,
        email: values.email,
        phone: values.phone || undefined,
        password: values.password,
      });
      router.replace(registeredUser.profileCompleted ? '/dashboard' : '/profile');
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Unable to register admin account. Please try again.');
      }
    }
  };

  const isRegister = mode === 'register';

  return (
    <div
      className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 lg:px-10"
      style={{
        background:
          'radial-gradient(circle at 12% 18%, rgba(22, 163, 74, 0.08) 0%, transparent 45%), radial-gradient(circle at 88% 82%, rgba(21, 128, 61, 0.07) 0%, transparent 45%), #f8fafc',
      }}
    >
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-[0_20px_60px_-15px_rgba(15,23,42,0.10)] lg:grid-cols-12">
        {/* LEFT LIGHT CLIENT BRANDING PANEL — SARASWATI AGRO INDUSTRIES */}
        <div className="flex flex-col justify-between border-b border-slate-100 bg-gradient-to-br from-emerald-50/50 via-white to-slate-50 p-8 sm:p-10 lg:col-span-6 lg:border-b-0 lg:border-r">
          <div>
            {/* Client Logo & Title (synced dynamically from Owner Settings) */}
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-emerald-100 bg-white p-1.5 shadow-sm">
                <img
                  src={branding.businessLogo || '/saraswati-agro-logo.jpg'}
                  alt={branding.businessName}
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <h1 className="text-xl font-extrabold leading-tight tracking-tight text-[#14532d] sm:text-2xl">
                  {branding.businessName}
                </h1>
                <p className="mt-0.5 text-xs font-semibold text-blue-900/80">
                  शुद्ध उत्पादन • समृद्ध शेतकरी
                </p>
                <span className="mt-1.5 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                  Manufacturing &amp; Distribution ERP
                </span>
              </div>
            </div>

            <p className="mt-6 text-sm leading-relaxed text-slate-600">
              Centralized operations workspace for dealer orders, multi-warehouse stock,
              shop-floor job cards, GST invoicing, and accounting ledgers.
            </p>

            {/* 2x2 ERP Module Highlights */}
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              {ERP_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-xl border border-slate-200/80 bg-white/95 p-3.5 shadow-sm"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                      <Icon className="h-4 w-4" />
                    </div>
                    <p className="mt-2.5 text-xs font-semibold text-slate-900">{item.title}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-8 flex items-center justify-between border-t border-slate-200/70 pt-4">
            <span className="text-[11px] text-slate-400">Role-based ERP workspace</span>
            <span className="text-[11px] font-medium text-slate-500">{branding.businessName}</span>
          </div>
        </div>

        {/* RIGHT CLEAN WHITE AUTH PANEL */}
        <div className="relative flex flex-col justify-center bg-white p-8 pt-16 sm:p-10 sm:pt-16 lg:col-span-6">
          {/* Small Shuraya Labs Branding — Top-Right Corner */}
          <div className="absolute right-6 top-6 inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50/90 px-3 py-1 shadow-xs">
            <span className="text-[10px] font-medium text-slate-400">Powered by</span>
            <ShurayaLogoMark className="h-4 w-4 shrink-0" />
            <span className="text-[11px] font-bold tracking-wide text-slate-800">
              SHURAYA <span className="text-[#E51922]">LABS</span>
            </span>
          </div>

          <div className="mx-auto w-full max-w-sm">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {isRegister ? 'Register as Admin' : 'Sign in'}
            </h2>

            {/* Portal Selector Pills */}
            {!isRegister && (
              <div className="mt-5 grid grid-cols-4 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
                {PORTALS.map((p) => {
                  const Icon = p.icon;
                  const active = selectedPortal === p.label;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => selectPortal(p)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-[11px] font-semibold transition-all ${
                        active
                          ? 'bg-[#14532d] text-white shadow-sm'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {serverError && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                <span>{serverError}</span>
              </div>
            )}

            {isRegister ? (
              <form onSubmit={handleRegisterSubmit(onRegisterAdmin)} className="mt-5 space-y-4" noValidate>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Enter your full name"
                      {...registerField('fullName')}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                    />
                  </div>
                  {regErrors.fullName?.message && (
                    <p className="mt-1 text-xs text-red-600">{regErrors.fullName.message}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      autoComplete="email"
                      placeholder="admin@company.com"
                      {...registerField('email')}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                    />
                  </div>
                  {regErrors.email?.message && (
                    <p className="mt-1 text-xs text-red-600">{regErrors.email.message}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Phone Number (Optional)
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="98XXXXXXXX"
                      {...registerField('phone')}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                    />
                  </div>
                  {regErrors.phone?.message && (
                    <p className="mt-1 text-xs text-red-600">{regErrors.phone.message}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Create a strong password"
                      {...registerField('password')}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowRegPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                    >
                      {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Min 10 characters with uppercase, lowercase, digit, @ # $ % &amp; *
                  </p>
                  {regErrors.password?.message && (
                    <p className="mt-1 text-xs text-red-600">{regErrors.password.message}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isRegistering}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#14532d] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0f3f22] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isRegistering && (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  )}
                  Register as Admin
                  <ArrowRight className="h-4 w-4" />
                </button>

                <p className="pt-1 text-center text-xs text-slate-600">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setServerError(null);
                    }}
                    className="font-semibold text-emerald-700 hover:underline"
                  >
                    Sign in
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      autoComplete="email"
                      placeholder="name@company.com"
                      {...register('email')}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                    />
                  </div>
                  {errors.email?.message && (
                    <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-900"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      {...register('password')}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password?.message && (
                    <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#14532d] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0f3f22] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  )}
                  Sign in to {selectedPortal}
                  <ArrowRight className="h-4 w-4" />
                </button>

                <p className="pt-1 text-center text-xs text-slate-600">
                  New administrator?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPortal('Admin');
                      setMode('register');
                      setServerError(null);
                    }}
                    className="font-semibold text-emerald-700 hover:underline"
                  >
                    Register as Admin
                  </button>
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
