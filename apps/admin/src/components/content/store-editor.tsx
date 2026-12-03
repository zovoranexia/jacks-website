"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, patch } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { ImageUpload } from "../image-upload";
import { TranslationNote } from "../settings/common";
import { fromTValue, toTValue, TranslationTabs, type TField, type TValue } from "../translation-tabs";
import { Button } from "../ui/button";
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/data";
import { Field, Input, ToggleField } from "../ui/form";
import { HoursEditor, toDayHours, validateHours } from "./hours-editor";

export interface StoreLocation {
  id: string; code: string; name: string; addressLine: string; latitude: string | null; longitude: string | null; phone: string | null; email: string | null;
  mapUrl: string | null; imageUrl: string | null; isPickupPoint: boolean; isActive: boolean;
  translations: { locale: string; description: string | null; pickupNotes: string | null }[];
  hours: { dayOfWeek: number; opensAt: string | null; closesAt: string | null; isClosed: boolean }[];
}

const FIELDS: TField[] = [
  { key: "description", label: "About the store", type: "textarea", rows: 3, maxLength: 1000 },
  { key: "pickupNotes", label: "Pickup notes", type: "textarea", rows: 3, maxLength: 500, hint: "Shown to customers choosing in-store pickup, e.g. where to collect." },
];
const LAT_RE = /^-?\d{1,2}(\.\d{1,6})?$/;
const LNG_RE = /^-?\d{1,3}(\.\d{1,6})?$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function StoreEditor({ store }: { store: StoreLocation }) {
  const qc = useQueryClient();
  const [name, setName] = useState(store.name);
  const [address, setAddress] = useState(store.addressLine);
  const [phone, setPhone] = useState(store.phone ?? "");
  const [email, setEmail] = useState(store.email ?? "");
  const [mapUrl, setMapUrl] = useState(store.mapUrl ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(store.imageUrl);
  const [lat, setLat] = useState(store.latitude ?? "");
  const [lng, setLng] = useState(store.longitude ?? "");
  const [pickup, setPickup] = useState(store.isPickupPoint);
  const [active, setActive] = useState(store.isActive);
  const [tr, setTr] = useState<TValue>(() => toTValue(store.translations, FIELDS));
  const [hours, setHours] = useState(() => toDayHours(store.hours));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hourErrors, setHourErrors] = useState<Record<number, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => patch(`/admin/store-locations/${store.id}`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["store-locations"] });
      toast.success("Store details saved");
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the store"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    if (name.trim().length < 2) err.name = "At least 2 characters";
    if (address.trim().length < 3) err.address = "At least 3 characters";
    if (email.trim() && !EMAIL_RE.test(email.trim())) err.email = "Enter a valid email address";
    if (mapUrl.trim() && !/^https?:\/\//i.test(mapUrl.trim())) err.mapUrl = "Use a full link starting with https://";
    if (lat.trim() && !LAT_RE.test(lat.trim())) err.lat = "Decimal degrees, e.g. -8.5588";
    if (lng.trim() && !LNG_RE.test(lng.trim())) err.lng = "Decimal degrees, e.g. 125.5736";
    const he = validateHours(hours);
    setErrors(err);
    setHourErrors(he);
    setServerError(null);
    if (Object.keys(err).length || Object.keys(he).length) {
      toast.error("Please fix the highlighted fields");
      return;
    }
    save.mutate({
      name: name.trim(), addressLine: address.trim(), phone: phone.trim() || null, email: email.trim() || null, mapUrl: mapUrl.trim() || null, imageUrl,
      latitude: lat.trim() || null, longitude: lng.trim() || null, isPickupPoint: pickup, isActive: active,
      translations: fromTValue(tr, FIELDS),
      hours: hours.map((h) => ({ dayOfWeek: h.dayOfWeek, isClosed: h.isClosed, opensAt: h.isClosed ? null : h.opensAt, closesAt: h.isClosed ? null : h.closesAt })),
    });
  };

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-6">
      <Card>
        <CardHeader><div><CardTitle>Store details</CardTitle><CardDescription>Shown on the storefront&apos;s store locator and at checkout for pickup.</CardDescription></div></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Store name" required htmlFor="st-name" error={errors.name}><Input id="st-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} /></Field>
            <Field label="Phone" htmlFor="st-phone"><Input id="st-phone" type="tel" value={phone} maxLength={32} onChange={(e) => setPhone(e.target.value)} placeholder="+670 …" /></Field>
            <Field label="Address" required htmlFor="st-addr" error={errors.address} className="sm:col-span-2"><Input id="st-addr" value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} aria-invalid={!!errors.address} /></Field>
            <Field label="Email" htmlFor="st-email" error={errors.email}><Input id="st-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} /></Field>
            <Field label="Map link" htmlFor="st-map" error={errors.mapUrl} hint="A Google Maps (or similar) link."><Input id="st-map" value={mapUrl} maxLength={500} onChange={(e) => setMapUrl(e.target.value)} placeholder="https://maps.google.com/…" aria-invalid={!!errors.mapUrl} /></Field>
            <Field label="Latitude" htmlFor="st-lat" error={errors.lat}><Input id="st-lat" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} aria-invalid={!!errors.lat} /></Field>
            <Field label="Longitude" htmlFor="st-lng" error={errors.lng}><Input id="st-lng" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} aria-invalid={!!errors.lng} /></Field>
          </div>
          <div className="max-w-md space-y-1.5">
            <p className="text-sm font-medium">Store photo</p>
            <ImageUpload value={imageUrl} onChange={setImageUrl} label="Upload store photo" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <ToggleField id="st-pickup" label="Pickup point" hint="Customers can choose to collect orders here." checked={pickup} onCheckedChange={setPickup} />
            <ToggleField id="st-active" label="Active" hint="Inactive stores are hidden from the storefront." checked={active} onCheckedChange={setActive} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-1.5 pt-5">
          <TranslationTabs idPrefix="st" value={tr} onChange={setTr} fields={FIELDS} />
          <TranslationNote />
        </CardContent>
      </Card>

      <Card><CardContent className="pt-5"><HoursEditor value={hours} onChange={setHours} errors={hourErrors} /></CardContent></Card>

      {serverError && <Alert kind="error">{serverError}</Alert>}
      <div className="sticky bottom-0 -mx-1 flex justify-end border-t bg-background/90 px-1 py-3 backdrop-blur">
        <Button type="submit" loading={save.isPending}>Save store</Button>
      </div>
    </form>
  );
}
