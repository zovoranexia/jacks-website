export const STAFF_ROLES = ["SUPER_ADMIN", "STORE_MANAGER", "FINANCE_STAFF", "FULFILLMENT_STAFF"] as const;
export const ALL_ROLES = ["CUSTOMER", ...STAFF_ROLES] as const;
export type RoleValue = (typeof ALL_ROLES)[number];
export type StaffRoleValue = (typeof STAFF_ROLES)[number];

export const isStaffRole = (role: string): role is StaffRoleValue =>
  (STAFF_ROLES as readonly string[]).includes(role);
