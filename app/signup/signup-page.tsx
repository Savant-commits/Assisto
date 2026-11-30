"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { emailSchema } from "@/lib/email-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectLabel, SelectTrigger } from "@/components/ui/select";
import { usePhoneVerificationRequired } from "@/components/phone-verification-required-context";
import { PageHeading } from "@/components/page-heading";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

const schema = z.object({
  full_name: z.string().min(2, "Enter your name"),
  email: emailSchema,
  password: z.string().min(8, "At least 8 characters"),
  phone: z.string().min(6, "Enter a phone number"),
  city: z.enum(["Cuddalore", "Chidambaram"]),
});

type FormValues = z.infer<typeof schema>;

export default function SignupPage() {
  const phoneVerificationRequired = usePhoneVerificationRequired();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = safeRedirectPath(searchParams.get("next"));
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: "", email: "", password: "", phone: "", city: "Cuddalore" },
  });

  async function onSubmit(values: FormValues) {
    setFormError(null);
    const supabase = createClient();
    const email = values.email.trim().toLowerCase();
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");

    const { data, error } = await supabase.auth.signUp({
      email,
      password: values.password,
      options: {
        emailRedirectTo: `${siteUrl}/auth/confirm?next=${encodeURIComponent(redirectTo)}`,
        data: { full_name: values.full_name, phone: values.phone, city: values.city },
      },
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    if (!data.user) {
      setFormError("Something went wrong. Please try again.");
      return;
    }

    if (!data.session) {
      router.push(`/check-email?email=${encodeURIComponent(email)}&next=${encodeURIComponent(redirectTo)}`);
      return;
    }

    // Create the profile row, updating it only if a trigger already created it.
    const { error: insertError } = await supabase.from("profiles").insert({
      id: data.user.id,
      full_name: values.full_name,
      role: "customer",
      phone: values.phone,
      city: values.city,
      email,
    });

    let profileError = insertError;
    if (insertError?.code === "23505") {
      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          full_name: values.full_name,
          phone: values.phone,
          city: values.city,
          email,
        })
        .eq("id", data.user.id);
      profileError = updateError;
    }

    if (profileError) {
      setFormError(profileError.message);
      return;
    }

    // Email confirmation is off (or already satisfied) — session is live.
    // Use full reload so server components see the session immediately.
    window.location.assign(redirectTo);
  }

  return (
    <div className="mx-auto w-full max-w-sm px-4 pt-0 pb-16">
      <PageHeading title="Create your account" />
      <p className="mb-7 text-muted-foreground">
        A few details are all you need to get started.
      </p>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 rounded-2xl border border-input bg-card p-5 sm:p-6">
          <FormField
            control={form.control}
            name="full_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Full name</FormLabel>
                <FormControl>
                  <Input autoComplete="name" className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="Your name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="email" className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="you@example.com" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Mobile number</FormLabel>
                <FormControl>
                  <Input autoComplete="tel" inputMode="tel" className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="Mobile number" {...field} />
                </FormControl>
                {phoneVerificationRequired && (
                  <p className="text-xs text-muted-foreground">You will verify it with a code before you can send enquiries.</p>
                )}
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="city"
            render={({ field, fieldState }) => (
              <FormItem>
                <Select
                  name={field.name}
                  items={[
                    { label: "Cuddalore", value: "Cuddalore" },
                    { label: "Chidambaram", value: "Chidambaram" },
                  ]}
                  value={field.value}
                  onValueChange={(value) => field.onChange(value ?? "Cuddalore")}
                >
                  <SelectLabel className={fieldState.error ? "text-destructive" : undefined}>City / area</SelectLabel>
                  <FormControl>
                    <SelectTrigger
                      ref={field.ref}
                      onBlur={field.onBlur}
                      className="min-h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="Cuddalore">Cuddalore</SelectItem>
                    <SelectItem value="Chidambaram">Chidambaram</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <Input type="password" autoComplete="new-password" className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="At least 8 characters" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {formError && <p className="rounded-xl border border-input bg-background px-4 py-3 text-sm text-destructive" role="alert">{formError}</p>}

          <Button type="submit" className="min-h-12 w-full rounded-xl" disabled={form.formState.isSubmitting}>
            Create account
          </Button>
        </form>
      </Form>

      <p className="mt-7 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={`/login?next=${encodeURIComponent(redirectTo)}`} className="text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Log in
        </Link>
      </p>
    </div>
  );
}
