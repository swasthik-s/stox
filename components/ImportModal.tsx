"use client";

import { Button, Modal, Table } from "@heroui/react";
import { formatMoney } from "@/lib/retail-math";
import { Item } from "@/lib/types";

type Props = {
  preview: Item[];
  onClose: () => void;
  onConfirm: () => void;
};

export function ImportModal({ preview, onClose, onConfirm }: Props) {
  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) onClose(); }} variant="blur">
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-[1000px]">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Review import</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            <p className="mb-3 text-sm text-muted">
              {preview.length.toLocaleString()} rows detected · barcode values preserved as text
            </p>
            <div className="overflow-x-auto rounded-xl border border-separator">
              <Table variant="secondary">
                <Table.ScrollContainer>
                  <Table.Content aria-label="Import preview" className="min-w-[700px]">
                    <Table.Header>
                      <Table.Column>BARCODE</Table.Column>
                      <Table.Column isRowHeader>ITEM NAME</Table.Column>
                      <Table.Column>CATEGORY</Table.Column>
                      <Table.Column>STOCK</Table.Column>
                      <Table.Column>COST</Table.Column>
                      <Table.Column>PRICE</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {preview.slice(0, 50).map((i) => (
                        <Table.Row key={i.id} id={i.id}>
                          <Table.Cell className="mono text-xs">{i.barcode}</Table.Cell>
                          <Table.Cell className="font-medium">{i.name}</Table.Cell>
                          <Table.Cell>{i.category || "—"}</Table.Cell>
                          <Table.Cell className="nums">{i.stock ?? "—"}</Table.Cell>
                          <Table.Cell className="nums">{formatMoney(i.cost)}</Table.Cell>
                          <Table.Cell className="nums">{formatMoney(i.price)}</Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
              </Table>
            </div>
            {preview.length > 50 && (
              <p className="mt-2 text-xs text-muted">Showing first 50 of {preview.length.toLocaleString()} rows.</p>
            )}
          </Modal.Body>
          <Modal.Footer className="flex-wrap">
            <span className="mr-auto text-[11px] text-muted">Preview only. Data is loaded into your browser session.</span>
            <Button slot="close" variant="tertiary" onPress={onClose}>Cancel</Button>
            <Button slot="close" onPress={onConfirm}>Use preview data</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
