import { ShieldCheck, Sparkles } from "lucide-react";
import { PageHeader, PageShell, Panel } from "@/components/app/page";
import { requireClinic } from "@/lib/auth/clinic-session";
import { withClinic } from "@/lib/db";
import { isEncryptionConfigured } from "@/lib/crypto";
import { getAiSettings } from "@/features/ai/ai-config.service";
import { AiSettingsForm } from "./AiSettingsForm";

export const metadata = { title: "AI services" };

export default async function AiSettingsPage() {
  const ctx = await requireClinic({ permission: "settings:manage", module: "pharmacy" });
  const settings = await withClinic({ clinicId: ctx.clinicId, userId: ctx.userId }, (tx) => getAiSettings(tx, ctx.clinicId));

  return (
    <PageShell width="default">
      <PageHeader
        icon={Sparkles}
        eyebrow="Administration"
        title="AI services"
        description="Connect your clinic's own OpenAI or Google Gemini account. The pharmacy uses it to read photos and screenshots of supplier bills and stock lists into rows that staff check before saving. Your clinic's key is used only for your clinic, and your provider bills you directly."
      />

      <div className="flex items-start gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300">
        <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-(--accent-text)" aria-hidden />
        <p>
          Keys are stored encrypted and never shown again, only their last 4 characters. Only medicine lists and supplier bills are sent; staff are asked not to photograph anything with patient details. Every
          change here is recorded in the audit log, without the key.
        </p>
      </div>

      <Panel title="Connections">
        <AiSettingsForm canStoreSecrets={isEncryptionConfigured()} values={{ hasKey: settings.hasKey, keyHint: settings.keyHint, model: settings.model, defaultProvider: settings.defaultProvider }} />
      </Panel>
    </PageShell>
  );
}
