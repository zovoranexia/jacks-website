import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";

/** CMS links may be internal paths (locale-aware) or full URLs (opened normally). */
export function SmartLink({ href, children, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  if (/^https?:\/\//i.test(href)) {
    return (
      <a href={href} rel="noopener noreferrer" {...(rest as object)}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href.startsWith("/") ? href : `/${href}`} {...rest}>
      {children}
    </Link>
  );
}
