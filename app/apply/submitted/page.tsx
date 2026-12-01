import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { getPhoneVerificationRequired } from "@/lib/phone-verification-required";
import { PageHeading } from "@/components/page-heading";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isProvider } from "@/lib/is-provider";
import { getLatestApplication } from "@/lib/applications/latest";

export default async function ApplySubmittedPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    redirect("/login?next=%2Fapply%2Fsubmitted");
  }

  const userId = userData.user.id;
  let provider = false;
  try {
    provider = await isProvider(supabase, userId);
  } catch (error) {
    console.error("apply submitted provider lookup failed", error);
  }

  if (provider) {
    redirect("/profile/provider");
  }

  const { data: application, error: applicationError } = await getLatestApplication(supabase, userId);

  if (applicationError) {
    console.error("apply submitted application lookup failed", {
      message: applicationError.message,
      details: applicationError.details,
      hint: applicationError.hint,
      code: applicationError.code,
    });
  }

  if (!application || application.status !== "pending") {
    redirect("/apply");
  }

  const phoneVerificationRequired = await getPhoneVerificationRequired();

  return (
    <div className="mx-auto flex w-full max-w-xl justify-center px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6">
      <section className="w-full rounded-2xl border border-border bg-card p-6 text-center text-card-foreground shadow-soft sm:p-8">
        <div aria-hidden="true" className="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
          <CircleCheck className="size-7" />
        </div>
        <PageHeading title="Application received" className="mb-4 pt-0" />
        <p className="leading-relaxed text-muted-foreground">
          {phoneVerificationRequired
            ? "We’ll review your details and call you on the phone number you verified to confirm your application. Please keep your phone on. Once you are approved, your profile goes live and customers in your area can find you."
            : "We’ll review your details and call you to confirm your application. Please keep your phone on. Once you are approved, your profile goes live and customers in your area can find you."}
        </p>
        {notice === "already-pending" && (
          <p role="status" className="mt-4 rounded-xl border border-border bg-muted px-4 py-3 text-sm text-foreground">
            You already have an application under review. We’ll continue reviewing that application.
          </p>
        )}
        <Link href="/apply#credentials" className="mt-7 inline-flex min-h-11 items-center justify-center rounded-full border border-border px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">
          Add your credentials
        </Link>
      </section>
    </div>
  );
}
