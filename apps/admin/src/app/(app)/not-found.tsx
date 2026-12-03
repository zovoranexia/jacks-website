import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md space-y-3 text-center">
      <p className="text-6xl font-extrabold text-brand">404</p>
      <h1 className="text-xl font-bold">Page not found</h1>
      <Button asChild><Link href="/">Back to dashboard</Link></Button>
    </div>
  );
}
