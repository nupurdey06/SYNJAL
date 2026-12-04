"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/layout/AuthCard";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

const schema = z
  .object({
    password: z.string().min(10, "Use at least 10 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
type Values = z.infer<typeof schema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const { session, loading } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit({ password }: Values) {
    setServerError(null);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setServerError("Could not update the password. The link may have expired; request a new one.");
      return;
    }
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) return <AuthCard title="Set a new password"><p className="text-sm text-muted">Checking your reset link…</p></AuthCard>;

  // The recovery link signs the user in via the URL; without a session the link is invalid or expired.
  if (!session) {
    return (
      <AuthCard title="Link invalid or expired">
        <p className="text-sm text-muted">This password reset link is no longer valid.</p>
        <p className="mt-4 text-sm"><Link href="/forgot-password" className="text-brand hover:underline">Request a new link</Link></p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Set a new password" subtitle="Choose a strong password of at least 10 characters for your SYNJAL account.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <PasswordField label="New password (min 10 characters)" autoComplete="new-password" error={errors.password?.message} {...register("password")} />
        <PasswordField label="Confirm password" autoComplete="new-password" error={errors.confirm?.message} {...register("confirm")} />
        {serverError && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{serverError}</p>}
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? "Saving…" : "Update password"}
        </Button>
      </form>
      <p className="mt-4 text-sm"><Link href="/login" className="text-brand hover:underline">Back to sign in</Link></p>
    </AuthCard>
  );
}
