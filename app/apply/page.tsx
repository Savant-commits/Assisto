import ApplyForm from "@/components/apply-form";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import ProviderCredentialsManager, {
  type CredentialTypeOption,
  type ProviderCredentialItem,
} from "@/components/provider-credentials-manager";
import { createClient } from "@/lib/supabase/server";
import { isProvider } from "@/lib/is-provider";
import { getLatestApplication } from "@/lib/applications/latest";

type CredentialTypeRow = CredentialTypeOption;

export default async function ApplyPage() {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError && !isAuthSessionMissingError(userError)) {
    console.error("apply page auth lookup failed", {
      message: userError.message,
      details: "details" in userError ? userError.details : undefined,
      hint: "hint" in userError ? userError.hint : undefined,
      code: userError.code,
    });
  }

  if (!userData.user) {
    return <ApplyForm />;
  }

  const userId = userData.user.id;
  const { data: application, error: applicationError } = await getLatestApplication(supabase, userId);

  if (applicationError) {
    console.error("apply page application lookup failed", {
      message: applicationError.message,
      details: applicationError.details,
      hint: applicationError.hint,
      code: applicationError.code,
    });
  }

  let provider = false;
  try {
    provider = await isProvider(supabase, userId);
  } catch (error) {
    console.error("apply page provider lookup failed", error);
  }

  if (application?.status === "approved" && !provider) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 pb-12">
        <section className="rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-soft">
          <h1 className="font-display text-xl">Your application is approved</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We’re finishing setting up your provider account. There’s nothing else you need to do right now.
          </p>
        </section>
      </div>
    );
  }

  let credentialTypes: CredentialTypeOption[] = [];
  let credentials: ProviderCredentialItem[] = [];
  const shouldShowCredentials = !!provider || application?.status === "pending";
  if (shouldShowCredentials) {
    const [typesResult, credentialsResult] = await Promise.all([
      supabase
        .from("credential_types")
        .select("id,slug,label,issuing_body,requires_number,number_label,requires_details,requires_issuer,details_label,issuer_label,hint,sort_order,is_active")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("provider_credentials")
        .select("id,credential_type_id,details,credential_number,issuer,file_path,status,review_notes,created_at,credential_types(label,issuing_body)")
        .eq("provider_id", userId)
        .order("created_at", { ascending: false }),
    ]);

    if (typesResult.error) {
      console.error("apply page credential types query failed", {
        message: typesResult.error.message,
        details: typesResult.error.details,
        hint: typesResult.error.hint,
        code: typesResult.error.code,
      });
    }
    if (credentialsResult.error) {
      console.error("apply page credentials query failed", {
        message: credentialsResult.error.message,
        details: credentialsResult.error.details,
        hint: credentialsResult.error.hint,
        code: credentialsResult.error.code,
      });
    }
    credentialTypes = (typesResult.data ?? []) as CredentialTypeRow[];
    credentials = (credentialsResult.data ?? []) as ProviderCredentialItem[];
  }

  return (
    <>
      <ApplyForm />
      {shouldShowCredentials && (
        <div className="mx-auto w-full max-w-xl px-4 pb-12">
          <section id="credentials" className="space-y-5 rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-soft sm:p-6">
            <div>
              <h2 className="mb-1 font-display text-2xl">Your credentials</h2>
              <p className="text-sm text-muted-foreground">
                Optional. Upload documents such as a business registration, an association membership card or a skill certificate. Assisto checks them, and verified ones show on your profile. If you have just applied, we will look at them during your verification call.
              </p>
            </div>
            <ProviderCredentialsManager userId={userId} credentialTypes={credentialTypes} credentials={credentials} />
          </section>
        </div>
      )}
    </>
  );
}
