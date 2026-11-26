"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ExternalLink, Loader2, Plug } from "lucide-react";
import { ActionForm, CheckboxCard, Field, PasswordInput, SelectInput, SubmitButton, TextInput } from "@/components/app/form";
import { buttonClass } from "@/components/app/buttons";
import { StatusBadge } from "@/components/app/status-badge";
import { checkAiKeyAction, saveAiSettingsAction } from "@/features/ai/ai.actions";
import { AI_PROVIDERS, DEFAULT_MODEL, PROVIDER_NAME, type AiProvider } from "@/features/ai/ai-rules";

type Values = {
  hasKey: Record<AiProvider, boolean>;
  keyHint: Record<AiProvider, string | null>;
  model: Record<AiProvider, string | null>;
  defaultProvider: AiProvider;
};

const WHERE: Record<AiProvider, { href: string; label: string; note: string }> = {
  openai: { href: "https://platform.openai.com/api-keys", label: "platform.openai.com", note: "Create a secret key under API keys. Requests are sent with storage turned off." },
  gemini: {
    href: "https://aistudio.google.com/apikey",
    label: "aistudio.google.com",
    note: "Create a key in Google AI Studio on a project with billing turned on: on the free tier Google may use requests to improve its products.",
  },
};

function CheckKeyButton({ provider }: { provider: AiProvider }) {
  const [pending, setPending] = useState(false);
  async function run() {
    setPending(true);
    const result = await checkAiKeyAction({ provider });
    setPending(false);
    if (!result.ok) return void toast.error(result.error);
    if (result.data.ok) toast.success(result.data.detail);
    else toast.error(result.data.detail);
  }
  return (
    <button type="button" onClick={run} disabled={pending} className={buttonClass("secondary", "sm")}>
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />} Check {PROVIDER_NAME[provider]} key
    </button>
  );
}

export function AiSettingsForm({ values, canStoreSecrets }: { values: Values; canStoreSecrets: boolean }) {
  return (
    // Remounted when the saved settings change, so a pasted key does not stay in the field.
    <ActionForm key={JSON.stringify(values)} action={saveAiSettingsAction} successMessage="AI settings saved">
      <div className="grid gap-5 lg:grid-cols-2">
        {AI_PROVIDERS.map((p) => {
          const name = PROVIDER_NAME[p];
          const has = values.hasKey[p];
          return (
            <section key={p} aria-label={name} className="space-y-4 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{name}</h3>
                  {has ? <StatusBadge tone="success">Connected · {values.keyHint[p]}</StatusBadge> : <StatusBadge>Not connected</StatusBadge>}
                </div>
                {has && <CheckKeyButton provider={p} />}
              </div>
              <p className="text-xs text-zinc-500">
                {WHERE[p].note}{" "}
                <a href={WHERE[p].href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 font-medium text-(--accent-text) hover:underline">
                  {WHERE[p].label} <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </p>
              <Field
                label={`${name} API key`}
                name={`${p}Key`}
                hint={has ? "A key is stored (encrypted). Leave blank to keep it, or paste a new one to replace it." : canStoreSecrets ? "Stored encrypted; never shown again." : "The server has no encryption key, so a key cannot be stored."}
              >
                <PasswordInput name={`${p}Key`} autoComplete="off" spellCheck={false} placeholder={has ? "••••••••••••" : ""} disabled={!canStoreSecrets} />
              </Field>
              <Field label={`${name} model`} name={`${p}Model`} hint={`Leave blank for ${DEFAULT_MODEL[p]}. It must read images.`}>
                <TextInput name={`${p}Model`} defaultValue={values.model[p] ?? ""} placeholder={DEFAULT_MODEL[p]} className="font-mono" />
              </Field>
              {has && <CheckboxCard name={p === "openai" ? "removeOpenaiKey" : "removeGeminiKey"} value="on" label={`Remove the ${name} key`} description="Takes effect when you save. Nothing is read with it afterwards." />}
            </section>
          );
        })}
      </div>
      <Field label="Offer first" name="defaultProvider" hint="With both connected, each person can choose the other; their choice is remembered on their computer. If one fails, the other reads the photo.">
        <SelectInput
          name="defaultProvider"
          defaultValue={values.defaultProvider}
          options={AI_PROVIDERS.map((p) => ({ value: p, label: PROVIDER_NAME[p] }))}
        />
      </Field>
      <div className="flex justify-end">
        <SubmitButton>Save</SubmitButton>
      </div>
    </ActionForm>
  );
}
