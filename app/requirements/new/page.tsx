"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { friendlyDbError } from "@/lib/db-errors";
import ServiceCombobox from "@/components/service-combobox";
import { useAuthGate } from "@/components/auth/auth-sheet";
import { usePhoneVerificationRequired } from "@/components/phone-verification-required-context";
import { PhoneGateDialog } from "@/components/phone-gate-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectLabel, SelectTrigger } from "@/components/ui/select";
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
  title: z.string().min(5, "Give it a short, clear title"),
  description: z.string().min(20, "Add a bit more detail so professionals understand the job"),
  city: z.enum(["Cuddalore", "Chidambaram"]),
  budget_range: z.string().optional(),
  // `service` holds a selected service slug when chosen; free text allowed.
  service: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

export default function NewRequirementPage() {
  const router = useRouter();
  const { isAuthenticated, requireAuth } = useAuthGate();
  const phoneVerificationRequired = usePhoneVerificationRequired();
  const [isPhoneGateOpen, setIsPhoneGateOpen] = useState(false);
  const [pendingValues, setPendingValues] = useState<FormValues | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { title: "", description: "", city: "Cuddalore", budget_range: "", service: "" },
  });

  useEffect(() => {
    if (!isAuthenticated) {
      router.replace("/login?redirect=%2Frequirements%2Fnew");
    }
  }, [isAuthenticated, router]);

  // no client-side category list needed — ServiceCombobox handles services

  async function createRequirement(values: FormValues) {
    setSubmitError(null);
    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();

    if (!userData.user) {
      router.push(`/login?redirect=/requirements/new`);
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("phone_verified_at")
      .eq("id", userData.user.id)
      .single();
    if (phoneVerificationRequired && !profile?.phone_verified_at) {
      setPendingValues(values);
      setIsPhoneGateOpen(true);
      return;
    }

    // Resolve service -> category_id if possible
    let categoryId: number | null = null;
    let serviceSlug: string | undefined = undefined;
    if (values.service) {
      const { data: svc } = await supabase
        .from("services")
        .select("id,slug,name,category_id, service_categories ( slug )")
        .eq("slug", values.service)
        .maybeSingle();
      if (svc) {
        categoryId = svc.category_id || null;
        serviceSlug = svc.slug;
      } else {
        // typed free text, leave categoryId null
        serviceSlug = values.service;
      }
    }

    const { data, error } = await supabase
      .from("customer_requirements")
      .insert({
        title: values.title,
        description: values.description,
        city: values.city,
        budget_range: values.budget_range,
        category_id: categoryId,
        customer_id: userData.user.id,
      })
      .select("id")
      .single();
      
    if (error) {
      if (error.message === "PHONE_NOT_VERIFIED" && phoneVerificationRequired) {
        setPendingValues(values);
        setIsPhoneGateOpen(true);
        return;
      }
      console.error("requirements insert error", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
      });
      setSubmitError(friendlyDbError(error, "Failed to post requirement"));
      return;
    }

    if (data) {
      // Build redirect URL: include service, category (resolved), and city if present
      const params = new URLSearchParams();
      if (serviceSlug) params.set("service", serviceSlug);
      if (values.city) params.set("city", values.city);
      // If we resolved a category via the service, include its slug if available
      if (values.service && categoryId) {
        // Attempt to resolve the category slug server-side by fetching it
        const { data: catRow } = await supabase.from("service_categories").select("slug").eq("id", categoryId).maybeSingle();
        if (catRow?.slug) params.set("category", catRow.slug);
      }
      params.set("requirement", data.id);
      router.push(`/discover?${params.toString()}`);
    }
  }

  function onSubmit(values: FormValues) {
    requireAuth(() => void createRequirement(values), "to create a requirement");
  }

  function handlePhoneVerified() {
    setIsPhoneGateOpen(false);
    const values = pendingValues;
    setPendingValues(null);
    if (values) void onSubmit(values);
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-0 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <PageHeading title="What do you need done?" description="Describe the job and we’ll find the right professionals." />
      <p className="mb-7 leading-relaxed text-muted-foreground">
        Describe the job in your own words, with any details that will help professionals understand what you need.
      </p>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-soft sm:p-6">
          <div>
            <h2 className="font-display text-2xl">Describe the job</h2>
            <p className="mt-1 text-sm text-muted-foreground">Include the details you think are useful.</p>
          </div>
          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem>
                <FormLabel>What do you need?</FormLabel>
                <FormControl>
                  <Input maxLength={150} className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="e.g. Interior work for a 2BHK flat" {...field} />
                </FormControl>
                {(field.value?.length ?? 0) > 120 && (
                  <p className="text-right text-xs text-muted-foreground">{field.value.length}/150</p>
                )}
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Tell us more</FormLabel>
                <FormControl>
                  <Textarea maxLength={2000} rows={5} className="min-h-28 rounded-xl px-3 py-3 focus-visible:ring-2" placeholder="Rooms, timeline, style, anything relevant" {...field} />
                </FormControl>
                {(field.value?.length ?? 0) > 1600 && (
                  <p className="text-right text-xs text-muted-foreground">{field.value.length}/2000</p>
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
                  <SelectLabel className={fieldState.error ? "text-destructive" : undefined}>Location</SelectLabel>
                  <FormControl>
                    <SelectTrigger
                      ref={field.ref}
                      onBlur={field.onBlur}
                      className="min-h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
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
            name="service"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Service (optional)</FormLabel>
                <FormControl>
                  <ServiceCombobox
                      ref={field.ref}
                    value={field.value}
                    onChange={(v) => field.onChange(v)}
                    initialSlug={field.value}
                    inputClassName="min-h-11 rounded-xl px-3 pr-8 focus-visible:ring-2"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="budget_range"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Budget range (optional)</FormLabel>
                <FormControl>
                  <Input maxLength={100} className="min-h-11 rounded-xl px-3 focus-visible:ring-2" placeholder="e.g. ₹1L - ₹2L" {...field} />
                </FormControl>
                {(field.value?.length ?? 0) > 80 && (
                  <p className="text-right text-xs text-muted-foreground">{field.value?.length ?? 0}/100</p>
                )}
                <FormMessage />
              </FormItem>
            )}
          />

          {submitError && <p className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{submitError}</p>}
          <Button type="submit" className="min-h-12 w-full rounded-xl" disabled={form.formState.isSubmitting}>
            Find professionals
          </Button>
        </form>
      </Form>
      <PhoneGateDialog
        isOpen={isPhoneGateOpen}
        onClose={() => setIsPhoneGateOpen(false)}
        onVerified={handlePhoneVerified}
      />
    </div>
  );
}
