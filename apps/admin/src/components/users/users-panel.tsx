"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { get } from "@/lib/client-api";
import { diliTime } from "@/lib/format";
import { useAuth } from "@/lib/stores";
import { QueryBoundary, SearchInput, useDebounced } from "../settings/common";
import { Button } from "../ui/button";
import { Badge, EmptyState, Pagination, Table, TBody, TD, TH, THead, TR } from "../ui/data";
import { Select } from "../ui/form";
import { ROLE_LABEL, RoleBadge, STAFF_ROLE_LIST, type AdminUser } from "./user-dialogs";

interface Meta { total: number; page: number; pageSize: number; totalPages: number }
const PAGE = 20;

export function UsersPanel({ kind, onEdit }: { kind: "staff" | "customers"; onEdit: (u: AdminUser) => void }) {
  const me = useAuth((s) => s.user?.id);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [role, setRole] = useState<string>("ALL");
  const [status, setStatus] = useState<"" | "true" | "false">("");
  const [page, setPage] = useState(1);

  const reset = () => setPage(1);
  const common = `${q ? `&q=${encodeURIComponent(q)}` : ""}${status ? `&isActive=${status}` : ""}`;

  const list = useQuery({
    queryKey: ["admin-users", kind, { q, role, status, page }],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<{ items: AdminUser[]; meta: Meta }> => {
      if (kind === "customers") return get(`/admin/users?role=CUSTOMER&page=${page}&pageSize=${PAGE}${common}`);
      // The API filters by a single role, so "all staff" is four requests merged here.
      const roles = role === "ALL" ? [...STAFF_ROLE_LIST] : [role];
      const parts = await Promise.all(roles.map((r) => get<{ items: AdminUser[]; meta: Meta }>(`/admin/users?role=${r}&page=1&pageSize=100${common}`)));
      const items = parts.flatMap((p) => p.items).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { items, meta: { total: items.length, page, pageSize: PAGE, totalPages: Math.max(1, Math.ceil(items.length / PAGE)) } };
    },
  });

  // staff are paged client-side; customers server-side
  const view = useMemo(() => {
    if (!list.data) return undefined;
    if (kind === "customers") return list.data;
    return { ...list.data, items: list.data.items.slice((page - 1) * PAGE, page * PAGE) };
  }, [list.data, kind, page]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 p-4">
        <SearchInput label={`Search ${kind}`} placeholder="Search name, email or phone" value={search} onChange={(v) => { setSearch(v); reset(); }} />
        {kind === "staff" && (
          <Select aria-label="Filter by role" value={role} onChange={(e) => { setRole(e.target.value); reset(); }} className="w-full sm:w-52">
            <option value="ALL">All roles</option>
            {STAFF_ROLE_LIST.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
        )}
        <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); reset(); }} className="w-full sm:w-40">
          <option value="">Any status</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </Select>
      </div>
      <QueryBoundary
        q={{ isPending: list.isPending, isError: list.isError, error: list.error, data: view, refetch: list.refetch }} isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title={q || status ? "No users match these filters" : kind === "staff" ? "No staff accounts" : "No customers yet"} hint={q || status ? "Clear the search or filters." : undefined} />}
      >
        {(d) => (
          <>
            <Table>
              <THead>
                <TR><TH>Name</TH><TH>Email</TH>{kind === "staff" ? <TH>Role</TH> : <TH>Phone</TH>}<TH>Status</TH><TH>Last login (Dili time)</TH><TH>Joined</TH><TH><span className="sr-only">Actions</span></TH></TR>
              </THead>
              <TBody>
                {d.items.map((u) => (
                  <TR key={u.id}>
                    <TD className="font-medium">{u.firstName} {u.lastName}{u.id === me && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}</TD>
                    <TD className="text-muted-foreground">{u.email}</TD>
                    {kind === "staff" ? <TD><RoleBadge role={u.role} /></TD> : <TD className="text-muted-foreground">{u.phone ?? "—"}</TD>}
                    <TD><Badge tone={u.isActive ? "green" : "red"}>{u.isActive ? "Active" : "Inactive"}</Badge></TD>
                    <TD className="whitespace-nowrap text-xs">{u.lastLoginAt ? diliTime(u.lastLoginAt) : "Never"}</TD>
                    <TD className="whitespace-nowrap text-xs">{diliTime(u.createdAt)}</TD>
                    <TD><div className="flex justify-end"><Button variant="ghost" size="icon" aria-label={`Edit ${u.firstName} ${u.lastName}`} onClick={() => onEdit(u)}><Pencil /></Button></div></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={page} totalPages={kind === "customers" ? d.meta.totalPages : Math.max(1, Math.ceil(d.meta.total / PAGE))} total={d.meta.total} onPage={setPage} />
          </>
        )}
      </QueryBoundary>
    </div>
  );
}
