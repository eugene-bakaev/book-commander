"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/app/(app)/customers/actions";

type Props = {
  label: string;
  placeholder: string;
  saveLabel: string;
  testIdPrefix: string;
  autoComplete?: string;
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  onSaved: () => void;
  onCancel: () => void;
};

export function InlineCreatePanel({
  label,
  placeholder,
  saveLabel,
  testIdPrefix,
  autoComplete = "off",
  action,
  onSaved,
  onCancel,
}: Props) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setError(null);
    if (!name.trim()) {
      setError(t("nameRequired"));
      return;
    }
    setPending(true);
    try {
      const fd = new FormData();
      fd.set("name", name);
      const result = await action(null, fd);
      if (!result.ok) {
        setError(t(result.errorCode, result.errorParams ?? {}));
        return;
      }
      setName("");
      onSaved();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rounded-md border bg-muted/30 p-2">
      <Label htmlFor={`${testIdPrefix}-name`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`${testIdPrefix}-name`}
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        data-testid={`${testIdPrefix}-name`}
      />
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      <div className="mt-2 flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setName("");
            setError(null);
            onCancel();
          }}
        >
          {tCommon("cancel")}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={pending}
          data-testid={`${testIdPrefix}-save`}
        >
          {pending ? tCommon("saving") : saveLabel}
        </Button>
      </div>
    </div>
  );
}
