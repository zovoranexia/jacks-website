import {
  BadgeDollarSign, Banknote, Boxes, FileText, Globe2, Image as ImageIcon, LayoutDashboard, Megaphone, Package, ScrollText, Settings2, ShoppingBag,
  Star, Store, Tag, Tags, Truck, Users, Zap, type LucideIcon,
} from "lucide-react";
import type { StaffUser } from "./stores";

type Role = StaffUser["role"];
const ALL: Role[] = ["SUPER_ADMIN", "STORE_MANAGER", "FINANCE_STAFF", "FULFILLMENT_STAFF"];
const SA: Role[] = ["SUPER_ADMIN"];
const SM: Role[] = ["SUPER_ADMIN", "STORE_MANAGER"];
const FIN: Role[] = ["SUPER_ADMIN", "FINANCE_STAFF"];

export interface NavItem { href: string; label: string; icon: LucideIcon; roles: Role[] }
export interface NavSection { title: string; items: NavItem[] }

/** Menu entries mirror the API's role checks: a role never sees a link that would 403. */
export const NAV: NavSection[] = [
  { title: "Overview", items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard, roles: ALL }] },
  {
    title: "Sales",
    items: [
      { href: "/orders", label: "Orders", icon: ShoppingBag, roles: ALL },
      { href: "/payments", label: "Payments", icon: Banknote, roles: ["SUPER_ADMIN", "STORE_MANAGER", "FINANCE_STAFF"] },
    ],
  },
  {
    title: "Catalog",
    items: [
      { href: "/catalog/products", label: "Products", icon: Package, roles: SM },
      { href: "/catalog/categories", label: "Categories", icon: Tags, roles: SM },
      { href: "/catalog/brands", label: "Brands", icon: Tag, roles: SM },
      { href: "/catalog/inventory", label: "Inventory", icon: Boxes, roles: ["SUPER_ADMIN", "STORE_MANAGER", "FULFILLMENT_STAFF"] },
    ],
  },
  {
    title: "Marketing",
    items: [
      { href: "/marketing/discounts", label: "Discount codes", icon: BadgeDollarSign, roles: SM },
      { href: "/marketing/flash-sales", label: "Flash sales", icon: Zap, roles: SM },
      { href: "/marketing/rewards", label: "Rewards Club", icon: Star, roles: SM },
    ],
  },
  {
    title: "Storefront",
    items: [
      { href: "/content/announcements", label: "Announcement bar", icon: Megaphone, roles: SM },
      { href: "/content/banners", label: "Hero banners", icon: ImageIcon, roles: SM },
      { href: "/content/store", label: "Store & hours", icon: Store, roles: SM },
      { href: "/content/pages", label: "Pages", icon: FileText, roles: SM },
    ],
  },
  {
    title: "Settings",
    items: [
      { href: "/settings/payments", label: "Payments & bank", icon: Settings2, roles: FIN },
      { href: "/settings/shipping", label: "Delivery fees", icon: Truck, roles: SM },
      { href: "/settings/languages", label: "Languages", icon: Globe2, roles: SM },
      { href: "/users", label: "Users", icon: Users, roles: SA },
      { href: "/audit", label: "Audit log", icon: ScrollText, roles: SA },
    ],
  },
];

export const visibleNav = (role: Role) =>
  NAV.map((s) => ({ ...s, items: s.items.filter((i) => i.roles.includes(role)) })).filter((s) => s.items.length);

/**
 * Is this route open to the role? "/" must match exactly — as a prefix it would match every route and grant
 * every role access to everything. Unlisted routes (e.g. a 404) are allowed through; the API enforces roles anyway.
 */
export const canSee = (role: Role, href: string) => {
  const items = NAV.flatMap((s) => s.items);
  const match = items.filter((i) => (i.href === "/" ? href === "/" : href === i.href || href.startsWith(`${i.href}/`))).sort((a, b) => b.href.length - a.href.length)[0];
  return match ? match.roles.includes(role) : true;
};
