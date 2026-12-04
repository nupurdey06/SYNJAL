"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/layout/AuthCard";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { supabase } from "@/lib/supabase";

const schema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email address"),
});
type Values = z.infer<typeof schema>;

export default function ActivateAccessPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit({ email }: Values) {
    setErrorMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error && error.status === 429) {
      setErrorMsg("Too many requests. Wait a few minutes and try again.");
      return;
    }
    setSentTo(email);
  }

  return (
    <AuthCard title="Activate account" subtitle="Accounts are created by admins. Enter your invited email to set a password.">
      {sentTo ? (
        <div className="space-y-4">
          <p role="status" className="rounded-lg bg-success-soft px-3 py-2.5 text-sm text-forest">
            If <span className="font-medium">{sentTo}</span> is provisioned, a setup link has been sent.
          </p>
          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setSentTo(null);
                reset({ email: sentTo });
              }}
              className="font-medium text-muted hover:text-ink"
            >
              Try another email
            </button>
            <Link href="/login" className="font-medium text-brand hover:underline">
              Back to sign in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field
            label="Official email"
            type="email"
            placeholder="name@odisha.gov.in"
            autoComplete="username"
            error={errors.email?.message}
            {...register("email")}
          />
          {errorMsg && (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
              {errorMsg}
            </p>
          )}
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? "Sending…" : "Send setup link"}
          </Button>
          <div className="flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
            <span>Provisioned by admin only</span>
            <Link href="/login" className="font-medium text-brand hover:underline">
              Back to sign in
            </Link>
          </div>
        </form>
      )}
    </AuthCard>
  );
}
