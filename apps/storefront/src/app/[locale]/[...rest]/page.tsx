import { notFound } from "next/navigation";

// Any unknown URL under a locale renders the localized 404 (see ../not-found.tsx).
export default function CatchAll() {
  notFound();
}
