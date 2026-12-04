"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/layout/AuthCard";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { PasswordField } from "@/components/ui/PasswordField";
import { devSignIn } from "@/hooks/useDevSession";
import { DEV_LOGIN } from "@/lib/dev-auth";
import { safeNextPath } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

const schema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});
type LoginValues = z.infer<typeof schema>;

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { authenticated } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const nextPath = safeNextPath(params.get("next"));
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (authenticated) router.replace(nextPath);
  }, [authenticated, nextPath, router]);

  async function onSubmit(values: LoginValues) {
    setServerError(null);
    if (DEV_LOGIN) {
      if (values.email.trim().toLowerCase() !== DEV_LOGIN.email || values.password !== DEV_LOGIN.password) {
        setServerError("Invalid email or password.");
        return;
      }
      devSignIn();
      router.replace(nextPath);
      return;
    }
    const { error } = await supabase.auth.signInWithPassword(values);
    if (error) {
      setServerError("Invalid email or password.");
      return;
    }
    router.replace(nextPath);
  }

  return (
    <AuthCard title="Sign in" subtitle="Use your official email and password.">
      {params.get("reason") === "expired" && (
        <p role="status" className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-xs text-[#8a5a0b] dark:text-warning">
          Session expired. Please sign in again.
        </p>
      )}
      {params.get("reason") === "deactivated" && (
        <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
          Account deactivated. Contact your administrator.
        </p>
      )}
      {DEV_LOGIN && (
        <p role="note" className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-xs text-[#8a5a0b] dark:text-warning">
          Dev login: {DEV_LOGIN.email} / {DEV_LOGIN.password}
        </p>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field
          label="Email"
          type="email"
          placeholder="name@odisha.gov.in"
          autoComplete="username"
          error={errors.email?.message}
          {...register("email")}
        />
        <PasswordField
          id="login-password"
          label="Password"
          labelAction={
            <Link href="/forgot-password" className="text-xs text-brand hover:underline">
              Forgot password?
            </Link>
          }
          autoComplete="current-password"
          error={errors.password?.message}
          {...register("password")}
        />
        {serverError && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
            {serverError}
          </p>
        )}
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
        <span>Have an invite?</span>
        <Link href="/signup" className="font-medium text-brand hover:underline">
          Activate account
        </Link>
      </div>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
