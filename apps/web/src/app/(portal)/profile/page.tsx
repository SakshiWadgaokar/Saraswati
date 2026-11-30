'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, CheckCircle2, Trash2, User } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { apiRequest, ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

function resizeAvatarToDataUrl(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function ProfileSetupPage() {
  const { user, refreshProfile } = useAuth();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isFirstTimeSetup = user?.profileCompleted === false;

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    designation: '',
    profilePicture: '' as string | null,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const defaultDesignation =
      user.designation ||
      user.employee?.designation ||
      (user.roles[0] === 'SUPER_ADMIN'
        ? 'Owner / Managing Director'
        : user.roles[0]?.replace(/_/g, ' ') || '');
    setForm({
      fullName: user.fullName || '',
      email: user.email || '',
      phone: user.phone || '',
      designation: defaultDesignation,
      profilePicture: user.profilePicture || null,
    });
  }, [user]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid PNG, JPG, or WebP image.');
      return;
    }
    try {
      const dataUrl = await resizeAvatarToDataUrl(file, 256);
      setForm((prev) => ({ ...prev, profilePicture: dataUrl }));
    } catch (err: any) {
      setError(err?.message || 'Unable to process image.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (form.fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (form.phone.trim().length < 7) {
      setError('Please enter a valid phone number.');
      return;
    }
    if (form.designation.trim().length < 2) {
      setError('Please enter your designation.');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          designation: form.designation.trim(),
          profilePicture: form.profilePicture || null,
        }),
      });
      await refreshProfile();
      if (isFirstTimeSetup) {
        router.replace('/dashboard');
      } else {
        setSuccess('Profile settings updated successfully.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900">
              {isFirstTimeSetup ? 'Complete Your Profile Setup' : 'Profile Settings'}
            </h2>
            {isFirstTimeSetup ? (
              <Badge variant="warning">One-Time Setup Required</Badge>
            ) : (
              <Badge variant="success">
                <CheckCircle2 className="mr-1 h-3 w-3" /> Profile Complete
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {isFirstTimeSetup
              ? 'Please complete your profile details below before continuing to your dashboard. You will not be asked again on future logins.'
              : 'Update your personal information, designation, and profile picture.'}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Account &amp; Profile Details</CardTitle>
          <CardDescription>
            Role: <strong className="text-slate-800">{user.roles.map((r) => r.replace(/_/g, ' ')).join(', ')}</strong>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
            {success && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                {success}
              </div>
            )}

            {/* Profile Picture Upload */}
            <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-slate-200 bg-white">
                {form.profilePicture ? (
                  <img src={form.profilePicture} alt="Profile" className="h-full w-full object-cover" />
                ) : (
                  <User className="h-9 w-9 text-slate-400" />
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Profile Picture (Optional)</p>
                <p className="text-xs text-slate-500">
                  Upload a square PNG, JPG, or WebP photo. Stored securely with your ERP account.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {form.profilePicture ? 'Change Photo' : 'Upload Photo'}
                  </Button>
                  {form.profilePicture && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setForm((prev) => ({ ...prev, profilePicture: null }))}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Full Name"
                required
                placeholder="Enter your full name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
              <Input
                label="Email Address"
                type="email"
                required
                placeholder="name@company.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <Input
                label="Phone Number"
                required
                placeholder="e.g. +91 9876543210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <Input
                label="Designation"
                required
                placeholder="e.g. Owner, Accountant, Manager"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              {!isFirstTimeSetup && (
                <Button type="button" variant="outline" onClick={() => router.push('/dashboard')}>
                  Back to Dashboard
                </Button>
              )}
              <Button type="submit" loading={saving}>
                {isFirstTimeSetup ? 'Save & Continue to Dashboard' : 'Save Profile Changes'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
