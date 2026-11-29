"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ResendConfirmation from "@/components/resend-confirmation";
import { PageHeading } from "@/components/page-heading";

export default function CheckEmailPage() {
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";

  return (
    <div className="mx-auto w-full max-w-sm px-4 pt-0 pb-20">
      <section className="rounded-2xl border border-input bg-card p-6 text-center sm:p-7">
        <PageHeading title="Check your email" className="text-center" />
        <p className="text-muted-foreground">
          We sent a link to <span className="font-medium text-foreground">{email || "your email address"}</span>. Open it to confirm your email and finish creating your account.
        </p>
        {email && <ResendConfirmation email={email} />}
        <p className="mt-7 text-sm text-muted-foreground">
          <Link href="/signup" className="text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Use a different email</Link>
        </p>
      </section>
    </div>
  );
}
