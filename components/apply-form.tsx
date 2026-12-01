"use client";

import React, { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { friendlyDbError } from "@/lib/db-errors";
import { useAuthGate } from "@/components/auth/auth-sheet";
import { PhoneGateDialog } from "@/components/phone-gate-dialog";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CityField } from "@/components/location-city-field";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import LoadingSpinner from "@/components/loading-spinner";
import { usePhoneVerificationRequired } from "@/components/phone-verification-required-context";
import { isProvider as hasProviderRow } from "@/lib/is-provider";
import { cityValueSchema } from "@/lib/locations/city-options";
import { getLatestApplication } from "@/lib/applications/latest";

const schema = z.object({
  business_name: z.string().optional(),
  professional_type: z.string().min(2, "e.g. Electrician, Civil Engineer, Interior Designer"),
  years_experience: z.coerce.number().min(0).max(60),
  bio: z.string().min(30, "Tell customers who you are and what you do — at least a few sentences"),
  city: cityValueSchema,
  areas_covered: z.string().optional(),
  service_ids: z.array(z.string().uuid()).min(1, "Select at least one service"),
});

type FormValues = z.output<typeof schema>;
type FormInput = z.input<typeof schema>;

type ExistingApplication = {
  id: string;
  status: string;
  rejection_reason?: string | null;
  business_name: string | null;
  professional_type: string;
  years_experience: number;
  bio: string;
  city: string;
  areas_covered: string | null;
  service_ids: string[] | null;
};

type ServiceCategory = { id: string; name: string; sort_order: number | null };
type Service = { id: string; name: string; category_id: string | null };

function logLookupError(label: string, error: { message: string; code?: string; details?: string; hint?: string }) {
  console.error(label, {
    message: error.message,
    code: error.code,
    details: error.details,
    hint: error.hint,
  });
}

export default function ApplyForm() {
  const phoneVerificationRequired = usePhoneVerificationRequired();
  const router = useRouter();
  const { isAuthenticated, requireAuth } = useAuthGate();
  const form = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      business_name: "",
      professional_type: "",
      years_experience: 0,
      bio: "",
      city: "Chidambaram",
      areas_covered: "",
      service_ids: [],
    },
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPhoneGateOpen, setIsPhoneGateOpen] = useState(false);
  const [pendingValues, setPendingValues] = useState<FormValues | null>(null);

  const [existingApp, setExistingApp] = useState<ExistingApplication | null>(null);
  const [retryingRejectedApplication, setRetryingRejectedApplication] = useState(false);
  const [isProvider, setIsProvider] = useState(false);
  const [loading, setLoading] = useState(true);
  const [serviceCategories, setServiceCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [servicesLoading, setServicesLoading] = useState(true);
  const [servicesError, setServicesError] = useState<string | null>(null);
  const [servicesRetry, setServicesRetry] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function load() {
      const supabase = createClient();
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        if (mounted) setLoading(false);
        return;
      }

      const userId = userData.user.id;

      // Check existing application
      const { data: app, error: appError } = await getLatestApplication(supabase, userId);
      if (appError) logLookupError("apply: existing application lookup failed", appError);

      // Check if already a provider
      let provider = false;
      try {
        provider = await hasProviderRow(supabase, userId);
      } catch (error) {
        logLookupError("apply: duplicate provider lookup failed", error instanceof Error ? error : new Error(String(error)));
      }

      if (!mounted) return;
      setExistingApp(app);
      setIsProvider(provider);
      setLoading(false);
    }

    load();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    async function loadServices() {
      setServicesLoading(true);
      setServicesError(null);
      try {
        const supabase = createClient();
        const [serviceResult, categoryResult] = await Promise.all([
          supabase.from("services").select("id,name,category_id").order("name"),
          supabase.from("service_categories").select("id,name,sort_order").order("sort_order").order("name"),
        ]);

        if (!mounted) return;
        if (serviceResult.error || categoryResult.error) {
          const error = serviceResult.error ?? categoryResult.error;
          if (error) logLookupError("apply: service list lookup failed", error);
          setServicesError("Could not load services. Please try again.");
          setServicesLoading(false);
          return;
        }

        setServices((serviceResult.data ?? []) as Service[]);
        setServiceCategories((categoryResult.data ?? []) as ServiceCategory[]);
        setServicesLoading(false);
      } catch (error: unknown) {
        if (!mounted) return;
        const lookupError = error instanceof Error ? error : { message: String(error) };
        logLookupError("apply: service list lookup failed", lookupError);
        setServicesError("Could not load services. Please try again.");
        setServicesLoading(false);
      }
    }

    void loadServices();
    return () => {
      mounted = false;
    };
  }, [servicesRetry]);

  async function submitApplication(values: FormValues) {
    if (isSubmitting) return;
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const supabase = createClient();
      const { data: userData } = await supabase.auth.getUser();

      if (!userData.user) {
        router.push("/login?next=%2Fapply");
        return;
      }

      const userId = userData.user.id;
      let phoneVerified = false;
      if (phoneVerificationRequired) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("phone_verified_at")
          .eq("id", userId)
          .single();
        phoneVerified = !!profile?.phone_verified_at;
        if (!phoneVerified) {
          setPendingValues(values);
          setIsPhoneGateOpen(true);
          return;
        }
      }

      // Prevent duplicates: check existing application or provider
      const { data: existing, error: existingError } = await getLatestApplication(supabase, userId);
      if (existingError) logLookupError("apply: duplicate application lookup failed", existingError);
      let provider = false;
      try {
        provider = await hasProviderRow(supabase, userId);
      } catch (error) {
        logLookupError("apply: duplicate provider lookup failed", error instanceof Error ? error : new Error(String(error)));
      }
      if (existing?.status === "pending") {
        setExistingApp(existing);
        router.push("/apply/submitted?notice=already-pending");
        return;
      }
      if (existing?.status === "approved") {
        setSubmitError("Your application is approved and your provider account is being set up.");
        return;
      }
      if (provider) {
        setSubmitError("Your account is already a provider.");
        setIsProvider(true);
        return;
      }

      const { error } = await supabase
        .from("provider_applications")
        .insert({
          ...values,
          user_id: userId,
          status: "pending",
          service_ids: values.service_ids,
          areas_covered: values.areas_covered?.trim() || null,
          service_area_notes: null,
        })
        .select("id,status")
        .single();

      if (error) {
        if (error.message === "PHONE_NOT_VERIFIED" && phoneVerificationRequired && !phoneVerified) {
          setPendingValues(values);
          setIsPhoneGateOpen(true);
          return;
        }
        if (error.code === "23505") {
          router.push("/apply/submitted?notice=already-pending");
          return;
        }
        console.error("apply: insert error", {
          message: error.message,
          code: error.code,
          details: error.details,
          hint: error.hint,
        });
        setSubmitError(friendlyDbError(error, "An unexpected error occurred"));
      } else {
        router.push("/apply/submitted");
      }
    } catch (error) {
      console.error("apply: submission failed", error);
      const friendlyError = error instanceof Error ? error : { message: String(error) };
      setSubmitError(friendlyDbError(friendlyError, "An unexpected error occurred"));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function onSubmit(values: FormValues) {
    if (isAuthenticated) {
      await submitApplication(values);
      return;
    }
    requireAuth(() => void submitApplication(values), "to apply as a professional");
  }

  function handlePhoneVerified() {
    setIsPhoneGateOpen(false);
    const values = pendingValues;
    setPendingValues(null);
    if (values) void onSubmit(values);
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-0 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <PageHeading title="Apply to join Assisto" description="Join Assisto as a professional." />
      <p className="mb-8 max-w-prose leading-relaxed text-muted-foreground">
        Showcase your work and connect with customers looking for your skills. It&apos;s free to join.
      </p>

      {loading ? (
        <div className="py-20">
          <LoadingSpinner size={8} />
        </div>
      ) : isProvider ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="font-display text-xl">Your account is already a provider.</h2>
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">Provider</span>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">Your profile is live on the platform.</p>
        </div>
      ) : existingApp && !(existingApp.status === "rejected" && retryingRejectedApplication) ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="font-display text-xl">Application status: {existingApp.status}</h2>
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${existingApp.status === "rejected" ? "bg-destructive/10 text-destructive" : existingApp.status === "pending" ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
              {existingApp.status}
            </span>
          </div>
          {existingApp.status === "rejected" && (
            <>
              <div className="mt-3 rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{existingApp.rejection_reason || "No reason provided."}</div>
              <Button
                type="button"
                className="mt-5 min-h-11 rounded-xl"
                onClick={() => {
                  form.reset({
                    business_name: existingApp.business_name ?? "",
                    professional_type: existingApp.professional_type,
                    years_experience: existingApp.years_experience,
                    bio: existingApp.bio,
                    city: existingApp.city,
                    areas_covered: existingApp.areas_covered ?? "",
                    service_ids: existingApp.service_ids ?? [],
                  });
                  setRetryingRejectedApplication(true);
                }}
              >
                Apply again
              </Button>
            </>
          )}
          {existingApp.status === "pending" && (
            <>
              <div className="mt-3 text-sm text-muted-foreground">Your application is under review (usually within 24 hours).</div>
              <Link href="/apply/submitted" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full border border-border px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">
                View application
              </Link>
            </>
          )}
          {existingApp.status === "approved" && (
            <div className="mt-3 text-sm text-muted-foreground">Your application is approved and your provider account is being set up.</div>
          )}
        </div>
      ) : (
        <>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <section aria-labelledby="about-work-heading" className="space-y-5 rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-soft sm:p-6">
            <div>
              <h2 id="about-work-heading" className="font-display text-2xl">About your work</h2>
              <p className="mt-1 text-sm text-muted-foreground">Share what you do and the experience you bring.</p>
            </div>
            <FormField
              control={form.control}
              name="professional_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>What do you do?</FormLabel>
                  <FormControl>
                    <Input className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="e.g. Electrician, Civil Engineer, Interior Designer" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="business_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Business name (optional)</FormLabel>
                  <FormControl>
                    <Input className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="If you operate under a business name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="years_experience"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Years of experience</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={0}
                      max={60}
                      className="min-h-11 rounded-xl px-3 focus-visible:ring-2"
                      {...field}
                      value={typeof field.value === "number" || typeof field.value === "string" ? field.value : ""}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="bio"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>About you / your work</FormLabel>
                  <FormControl>
                    <Textarea rows={5} className="min-h-28 rounded-xl px-3 py-3 focus-visible:ring-2" placeholder="What you do, the kind of work you take on, notable projects" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            </section>
            <section aria-labelledby="where-work-heading" className="space-y-5 rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-soft sm:p-6">
            <div>
              <h2 id="where-work-heading" className="font-display text-2xl">Where you work</h2>
              <p className="mt-1 text-sm text-muted-foreground">Choose your primary location and note nearby areas you serve.</p>
            </div>
            <CityField control={form.control} name="city" label="Primary location" />

            <FormField
              control={form.control}
              name="areas_covered"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Areas you cover (optional)</FormLabel>
                  <FormControl>
                    <Input className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="e.g. Also travel to nearby villages within 15km" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            </section>
            <section aria-labelledby="services-heading" className="space-y-5 rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-soft sm:p-6">
            <div>
              <h2 id="services-heading" className="font-display text-2xl">Your services</h2>
              <p className="mt-1 text-sm text-muted-foreground">Select all the services you offer.</p>
            </div>
            <FormField
              control={form.control}
              name="service_ids"
              render={({ field }) => {
                const selectedIds = field.value ?? [];
                const uncategorizedServices = services.filter(
                  (service) => !service.category_id || !serviceCategories.some((category) => category.id === service.category_id)
                );
                const firstRenderedServiceId = serviceCategories
                  .flatMap((category) => services.filter((service) => service.category_id === category.id))
                  .concat(uncategorizedServices)[0]?.id;

                return (
                  <FormItem>
                    <FormLabel>Services (select all that apply)</FormLabel>
                    {servicesLoading ? (
                      <p className="text-sm text-muted-foreground">Loading services…</p>
                    ) : servicesError ? (
                      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-background p-3">
                        <p className="text-sm text-destructive" role="alert">{servicesError}</p>
                        <Button type="button" variant="outline" size="sm" className="min-h-11 rounded-xl" onClick={() => setServicesRetry((attempt) => attempt + 1)}>
                          Retry
                        </Button>
                      </div>
                    ) : services.length === 0 ? (
                      <p className="rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">No services are available right now.</p>
                    ) : (
                      <div className="max-h-80 space-y-4 overflow-auto rounded-2xl border border-border bg-background p-3 sm:p-4">
                          {serviceCategories.map((category) => {
                            const categoryServices = services.filter((service) => service.category_id === category.id);
                            if (!categoryServices.length) return null;
                            return (
                              <fieldset key={category.id}>
                                <legend className="mb-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{category.name}</legend>
                                <div className="grid grid-cols-1 gap-1">
                                  {categoryServices.map((service) => (
                                    <label key={service.id} className={`group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors motion-reduce:transition-none focus-within:ring-2 focus-within:ring-ring ${selectedIds.includes(service.id) ? "border-primary/30 bg-primary/10 text-foreground" : "border-transparent text-foreground hover:border-border hover:bg-muted/50"}`}>
                                      {service.id === firstRenderedServiceId ? (
                                        <FormControl>
                                          <input
                                            type="checkbox"
                                            checked={selectedIds.includes(service.id)}
                                            className="size-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            onChange={(event) => field.onChange(
                                              event.target.checked
                                                ? [...selectedIds, service.id]
                                                : selectedIds.filter((id) => id !== service.id)
                                            )}
                                          />
                                        </FormControl>
                                      ) : (
                                        <input
                                          type="checkbox"
                                          checked={selectedIds.includes(service.id)}
                                          className="size-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          onChange={(event) => field.onChange(
                                            event.target.checked
                                              ? [...selectedIds, service.id]
                                              : selectedIds.filter((id) => id !== service.id)
                                          )}
                                        />
                                      )}
                                      <span>{service.name}</span>
                                    </label>
                                  ))}
                                </div>
                              </fieldset>
                            );
                          })}
                          {uncategorizedServices.length > 0 && (
                            <fieldset>
                                <legend className="mb-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Other services</legend>
                              <div className="grid grid-cols-1 gap-1">
                                {uncategorizedServices.map((service) => (
                                  <label key={service.id} className={`group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors motion-reduce:transition-none focus-within:ring-2 focus-within:ring-ring ${selectedIds.includes(service.id) ? "border-primary/30 bg-primary/10 text-foreground" : "border-transparent text-foreground hover:border-border hover:bg-muted/50"}`}>
                                    {service.id === firstRenderedServiceId ? (
                                      <FormControl>
                                        <input
                                          type="checkbox"
                                          checked={selectedIds.includes(service.id)}
                                          className="size-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          onChange={(event) => field.onChange(
                                            event.target.checked
                                              ? [...selectedIds, service.id]
                                              : selectedIds.filter((id) => id !== service.id)
                                          )}
                                        />
                                      </FormControl>
                                    ) : (
                                      <input
                                        type="checkbox"
                                        checked={selectedIds.includes(service.id)}
                                        className="size-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        onChange={(event) => field.onChange(
                                          event.target.checked
                                            ? [...selectedIds, service.id]
                                            : selectedIds.filter((id) => id !== service.id)
                                        )}
                                      />
                                    )}
                                    <span>{service.name}</span>
                                  </label>
                                ))}
                              </div>
                            </fieldset>
                          )}
                      </div>
                    )}
                    <FormMessage />
                  </FormItem>
                );
              }}
            />
            </section>

            {submitError && <p className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{submitError}</p>}

            <p className="text-sm text-muted-foreground">
              {phoneVerificationRequired
                ? "After you apply, someone from Assisto will call you on your verified number to confirm your details."
                : "After you apply, someone from Assisto will call you to confirm your details."}
            </p>
            <Button type="submit" className="min-h-12 w-full rounded-xl" disabled={form.formState.isSubmitting || isSubmitting || servicesLoading || !!servicesError || services.length === 0}>
              {isSubmitting ? "Submitting…" : "Submit application"}
            </Button>
            </form>
          </Form>
          <PhoneGateDialog
            isOpen={isPhoneGateOpen}
            onClose={() => setIsPhoneGateOpen(false)}
            onVerified={handlePhoneVerified}
          />
        </>
      )}
    </div>
  );
}
