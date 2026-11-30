import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ContactUnlock } from "@/components/contact-unlock";
import { one } from "@/lib/relations";
import { PageHeading } from "@/components/page-heading";

function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function statusBadge(status: string) {
  const cls =
    status === "accepted" || status === "confirmed"
      ? "bg-green-100 text-green-800"
      : status === "declined" || status === "cancelled"
      ? "bg-red-100 text-red-800"
      : status === "completed"
      ? "bg-blue-100 text-blue-800"
      : "bg-gray-100 text-gray-800";
  return <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${cls}`}>{status}</span>;
}

type Relation<T> = T | T[] | null;
type ProjectProfile = { full_name: string | null };
type ProjectProvider = { id: string; business_name: string | null };
type ProjectEnquiry = {
  id: string;
  enquiry_code: string;
  status: string;
  scheduled_start_at: string | null;
  is_asap: boolean | null;
  contact_unlocked_at: string | null;
  customer_id: string;
  provider_id: string;
  customer_completed_at: string | null;
  provider_completed_at: string | null;
  profiles: Relation<ProjectProfile>;
  providers: Relation<ProjectProvider>;
};

type ProjectDetail = {
  id: string;
  project_code: string;
  enquiry_id: string;
  enquiries: Relation<ProjectEnquiry>;
};

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    redirect("/login?next=/projects/" + encodeURIComponent(id));
  }

  // Fetch project with enquiry and related data
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select(
      `id,project_code,enquiry_id,enquiries(id,enquiry_code,status,scheduled_start_at,is_asap,contact_unlocked_at,customer_id,provider_id,customer_completed_at,provider_completed_at,profiles!enquiries_customer_id_fkey(full_name),providers(id,business_name))`
    )
    .eq("id", id)
    .single<ProjectDetail>();

  if (projectError || !project) {
    redirect("/");
  }

  const enquiry = one(project.enquiries);
  if (!enquiry) {
    redirect("/");
  }
  const customerProfile = one(enquiry.profiles);
  const provider = one(enquiry.providers);

  // Check admin status
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userData.user.id).single();
  const isAdmin = profile?.role === "admin";

  // Access control: must be customer, provider, or admin
  const isCustomer = enquiry.customer_id === userData.user.id;
  const isProvider = enquiry.provider_id === userData.user.id;

  if (!isAdmin && !isCustomer && !isProvider) {
    redirect("/");
  }

  function scheduleLine(enq: { is_asap?: boolean | null; scheduled_start_at?: string | null }) {
    if (enq.is_asap) return "When: ASAP";
    if (enq.scheduled_start_at) return `Scheduled: ${formatDateTime(enq.scheduled_start_at)}`;
    return null;
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-[calc(env(safe-area-inset-top)_+_1.5rem)] pb-10">
      <div className="mb-6">
        <Link href="/enquiries" className="text-sm text-blue-600 underline">
          ← Back to enquiries
        </Link>
      </div>

      <div className="rounded-lg border p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <PageHeading title={project.project_code} description={`Enquiry: ${enquiry.enquiry_code}`} className="mb-0 pt-0" />
          </div>
          <div>{statusBadge(enquiry.status)}</div>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-muted-foreground">Customer</h2>
            <p className="mt-1">{customerProfile?.full_name || "Unknown"}</p>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-muted-foreground">Provider</h2>
            <Link href={`/providers/${provider?.id ?? ""}`} className="mt-1 text-blue-600 underline">
              {provider?.business_name || "Unknown"}
            </Link>
          </div>

          {scheduleLine(enquiry) && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground">Schedule</h2>
              <p className="mt-1 text-sm">{scheduleLine(enquiry)}</p>
            </div>
          )}

          {enquiry.contact_unlocked_at && (
            <div>
              <h2 className="text-sm font-semibold text-muted-foreground">Contact Info</h2>
              <p className="mt-1 text-xs text-muted-foreground">Unlocked {formatDateTime(enquiry.contact_unlocked_at)}</p>
            </div>
          )}

          {enquiry.status === "confirmed" && isProvider && (
            <div className="mt-6 space-y-4 border-t pt-6">
              <ContactUnlock profileId={enquiry.customer_id} showUnavailable />
              <div>
                <p className="text-sm text-muted-foreground">Mark work complete from your <Link href="/enquiries" className="text-blue-600 underline">Enquiries page</Link>.</p>
              </div>
            </div>
          )}

          {enquiry.status === "confirmed" && isCustomer && (
            <div className="mt-6 border-t pt-6">
              <p className="text-sm text-muted-foreground">Mark work complete from your <Link href="/enquiries" className="text-blue-600 underline">Enquiries page</Link>.</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-10">
        <Link href={`/enquiries?chat=${id}`} className="text-sm text-blue-600 underline">
          Open chat
        </Link>
      </div>
    </div>
  );
}
