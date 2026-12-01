"use client";

import { useMemo, useState } from "react";
import { Button, Chip, Tabs } from "@heroui/react";
import { CheckCircle2, XCircle } from "lucide-react";
import { ApprovalRequest, ApprovalStatus, AuditEntry, UserRole } from "@/lib/types";
import {
  EmptyPanel,
  MetricCard,
  PanelCard,
  StatusChip,
  TablePagination,
  usePagination,
} from "@/components/ui";
import { Table } from "@heroui/react";

type Props = {
  approvals: ApprovalRequest[];
  currentRole: UserRole;
  auditLog: AuditEntry[];
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
};

const PAGE_SIZE = 25;

const CAN_APPROVE: Record<UserRole, boolean> = {
  Administrator: true,
  Management: true,
  "Pricing Manager": true,
  "Purchasing Staff": false,
  "Inventory Staff": false,
  Viewer: false,
};

const TABS: { id: ApprovalStatus | "All"; label: string }[] = [
  { id: "Pending", label: "Pending" },
  { id: "Approved", label: "Approved" },
  { id: "Rejected", label: "Rejected" },
  { id: "All", label: "All" },
];

export function ApprovalsView({ approvals, currentRole, auditLog, onApprove, onReject }: Props) {
  const canApprove = CAN_APPROVE[currentRole];
  const [tab, setTab] = useState<ApprovalStatus | "All">("Pending");

  const counts = useMemo(() => ({
    Pending: approvals.filter((a) => a.status === "Pending").length,
    Approved: approvals.filter((a) => a.status === "Approved").length,
    Rejected: approvals.filter((a) => a.status === "Rejected").length,
  }), [approvals]);

  const filtered = useMemo(() => {
    if (tab === "All") return approvals;
    return approvals.filter((a) => a.status === tab);
  }, [approvals, tab]);

  const approvalsPaging = usePagination(filtered, PAGE_SIZE);
  const auditPaging = usePagination(auditLog, PAGE_SIZE);

  return (
    <div className="flex flex-col gap-5">
      <PanelCard
        title="Human Approval Queue"
        description="Financially significant changes (price updates, product merges, bundle breaks, stock corrections, PO submissions, promotions) require authorisation before taking effect."
        actions={
          <Chip size="sm" variant="soft" color={canApprove ? "success" : "default"}>
            Role: {currentRole} · {canApprove ? "Can Approve" : "Read / Request Only"}
          </Chip>
        }
      >
        <div className="mb-4 grid grid-cols-3 gap-3">
          <MetricCard label="Pending Approvals" value={counts.Pending} tone={counts.Pending > 0 ? "warning" : "default"} />
          <MetricCard label="Approved" value={counts.Approved} tone="success" />
          <MetricCard label="Rejected" value={counts.Rejected} tone="danger" />
        </div>

        <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(k as ApprovalStatus | "All")} className="w-full">
          <div className="tabs-scroller -mx-1 px-1 pb-1">
            <Tabs.ListContainer>
              <Tabs.List aria-label="Approval filters" className="min-w-max">
                {TABS.map((t) => (
                  <Tabs.Tab key={t.id} id={t.id}>
                    {t.label}
                    {t.id !== "All" && <Chip size="sm" className="ms-1.5" variant="soft">{counts[t.id]}</Chip>}
                    <Tabs.Indicator />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.ListContainer>
          </div>
        </Tabs>

        <div className="mt-4 overflow-x-auto">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Approval requests" className="min-w-[1000px]">
                <Table.Header>
                  <Table.Column>TIME</Table.Column>
                  <Table.Column isRowHeader>ACTION TYPE</Table.Column>
                  <Table.Column>ITEM / SCOPE</Table.Column>
                  <Table.Column>PREVIOUS → NEW</Table.Column>
                  <Table.Column>REASON &amp; REQUESTER</Table.Column>
                  <Table.Column>STATUS</Table.Column>
                  <Table.Column>DECISION</Table.Column>
                </Table.Header>
                <Table.Body renderEmptyState={() => <EmptyPanel title="No approval requests in this view." description="Submit price changes, merges, bundle breaks, stock corrections, POs, or promotions to review them here." />}>
                  {approvalsPaging.paged.map((a) => (
                    <Table.Row key={a.id} id={a.id}>
                      <Table.Cell className="mono text-[11px] text-muted">{a.timestamp}</Table.Cell>
                      <Table.Cell className="font-semibold">{a.actionType}</Table.Cell>
                      <Table.Cell>{a.itemName}</Table.Cell>
                      <Table.Cell>
                        <span className="block text-[11px] text-muted">{a.previousValue}</span>
                        <span className="block font-semibold text-foreground">→ {a.newValue}</span>
                      </Table.Cell>
                      <Table.Cell>
                        <span className="block max-w-xs text-xs text-foreground">{a.reason}</span>
                        <span className="mt-0.5 block text-[11px] text-muted">By {a.requestedBy}</span>
                      </Table.Cell>
                      <Table.Cell><StatusChip status={a.status} /></Table.Cell>
                      <Table.Cell>
                        {a.status === "Pending" ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              isDisabled={!canApprove}
                              onPress={() => onApprove(a.id)}
                              aria-label={canApprove ? "Approve and apply" : "Current role cannot approve"}
                            >
                              <CheckCircle2 className="size-3.5" aria-hidden /> Approve
                            </Button>
                            <Button variant="danger-soft" size="sm" isDisabled={!canApprove} onPress={() => onReject(a.id)}>
                              <XCircle className="size-3.5" aria-hidden /> Reject
                            </Button>
                          </div>
                        ) : (
                          <Chip size="sm" variant="soft" color="default">Finalised</Chip>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
            <Table.Footer>
              <TablePagination page={approvalsPaging.page} pageCount={approvalsPaging.pageCount} total={approvalsPaging.total} pageSize={PAGE_SIZE} onPageChange={approvalsPaging.setPage} />
            </Table.Footer>
          </Table>
        </div>
      </PanelCard>

      <PanelCard
        title="Audit Trail"
        description="Traceable history retaining previous value, new value, user role, timestamp, reason, and approval status."
      >
        <div className="overflow-x-auto">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Audit trail" className="min-w-[900px]">
                <Table.Header>
                  <Table.Column>TIME</Table.Column>
                  <Table.Column>ROLE</Table.Column>
                  <Table.Column>MODULE</Table.Column>
                  <Table.Column isRowHeader>ACTION</Table.Column>
                  <Table.Column>ITEM</Table.Column>
                  <Table.Column>CHANGE / REASON</Table.Column>
                </Table.Header>
                <Table.Body renderEmptyState={() => <EmptyPanel title="No audit events recorded yet." />}>
                  {auditPaging.paged.map((e) => (
                    <Table.Row key={e.id} id={e.id}>
                      <Table.Cell className="mono text-[11px] text-muted">{e.timestamp}</Table.Cell>
                      <Table.Cell className="text-xs">{e.userRole}</Table.Cell>
                      <Table.Cell className="text-xs">{e.module}</Table.Cell>
                      <Table.Cell className="font-semibold">{e.action}</Table.Cell>
                      <Table.Cell className="max-w-[220px] truncate">{e.itemName}</Table.Cell>
                      <Table.Cell className="max-w-sm text-xs text-muted">
                        {e.previousValue && e.newValue ? `${e.previousValue} → ${e.newValue}` : e.reason ?? "—"}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
            <Table.Footer>
              <TablePagination page={auditPaging.page} pageCount={auditPaging.pageCount} total={auditPaging.total} pageSize={PAGE_SIZE} onPageChange={auditPaging.setPage} />
            </Table.Footer>
          </Table>
        </div>
      </PanelCard>
    </div>
  );
}
