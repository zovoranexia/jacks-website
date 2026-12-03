"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { post } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { TranslationTabs, englishError, fromTValue, type TField, type TValue } from "@/components/translation-tabs";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/data";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import { qk } from "./hooks";
import { errorMessage } from "./query-error";
import { attrName, CODE_RE, HEX_RE, slugify, type Attribute, type AttributeValue } from "./types";

const FIELDS: TField[] = [{ key: "label", label: "Label", required: true, maxLength: 80 }];

/** Create a new value (e.g. a new colour) for an attribute without leaving the product form. */
export function AttributeValueDialog({ attribute, onClose, onCreated }: { attribute: Attribute | null; onClose: () => void; onCreated?: (valueCode: string) => void }) {
  return (
    <Dialog open={!!attribute} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>{attribute && <Body key={attribute.id} attribute={attribute} onClose={onClose} onCreated={onCreated} />}</DialogContent>
    </Dialog>
  );
}

function Body({ attribute, onClose, onCreated }: { attribute: Attribute; onClose: () => void; onCreated?: (code: string) => void }) {
  const qc = useQueryClient();
  const isColor = attribute.type === "COLOR";
  const [tr, setTr] = useState<TValue>({ en: {} });
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [hex, setHex] = useState("#000000");
  const [touched, setTouched] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const enLabel = tr.en?.label ?? "";
  const effectiveCode = codeTouched ? code : slugify(enLabel).slice(0, 40);
  const codeError = !effectiveCode ? "A code is required" : !CODE_RE.test(effectiveCode) ? "Use lowercase letters, numbers, - or _" : undefined;
  const hexError = isColor && !HEX_RE.test(hex) ? "Use a 6-digit hex colour like #1f7a4d" : undefined;
  const labelError = englishError(tr, FIELDS);

  const m = useMutation({
    mutationFn: () => post<AttributeValue>(`/admin/attributes/${attribute.code}/values`, {
      code: effectiveCode,
      ...(isColor ? { hex } : {}),
      sortOrder: Math.max(-1, ...attribute.values.map((v) => v.sortOrder)) + 1,
      translations: fromTValue(tr, FIELDS),
    }),
    onSuccess: (v) => {
      toast.success(`Added ${attrName(attribute).toLowerCase()} "${enLabel.trim()}"`);
      // show the new option immediately (so it can be auto-selected), then reconcile with the server
      qc.setQueryData<Attribute[]>(qk.attributes, (old) => old?.map((a) => (a.code === attribute.code ? { ...a, values: [...a.values, v] } : a)));
      void qc.invalidateQueries({ queryKey: qk.attributes });
      onCreated?.(v.code);
      onClose();
    },
    onError: (e) => setApiError(errorMessage(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // this form lives inside a portal but React bubbles synthetic events to the product form
    setTouched(true);
    setApiError(null);
    if (!labelError && !codeError && !hexError) m.mutate();
  };

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>New {attrName(attribute).toLowerCase()} option</DialogTitle>
        <DialogDescription>Adds an option to the “{attrName(attribute)}” list so it can be picked on any variant. Add translations so customers see it in their language.</DialogDescription>
      </DialogHeader>

      <TranslationTabs value={tr} onChange={setTr} fields={FIELDS} idPrefix="av" />
      {touched && labelError && <p role="alert" className="text-xs font-medium text-destructive">{labelError}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" htmlFor="av-code" required hint="Internal identifier, e.g. “sage-green”. Can't be changed later." error={touched ? codeError : undefined}>
          <Input id="av-code" maxLength={40} value={effectiveCode} onChange={(e) => { setCodeTouched(true); setCode(e.target.value.toLowerCase()); }} aria-invalid={touched && !!codeError} />
        </Field>
        {isColor && (
          <Field label="Colour" htmlFor="av-hex" required error={touched ? hexError : undefined}>
            <div className="flex items-center gap-2">
              <input type="color" aria-label="Pick colour" value={HEX_RE.test(hex) ? hex : "#000000"} onChange={(e) => setHex(e.target.value)} className="h-9 w-12 cursor-pointer rounded-md border border-input bg-background p-1" />
              <Input id="av-hex" value={hex} maxLength={7} onChange={(e) => setHex(e.target.value)} className="font-mono" aria-invalid={touched && !!hexError} />
            </div>
          </Field>
        )}
      </div>

      {apiError && <Alert kind="error" title="Couldn't add this option">{apiError}</Alert>}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={m.isPending}>Add option</Button>
      </DialogFooter>
    </form>
  );
}
