"use client";

import { useState } from "react";
import { toast } from "@/lib/toast-bus";
import { Modal } from "./Modal";
import { PasswordForm } from "./PasswordForm";
import { SheetBar } from "./ui/SheetBar";

export function ChangePasswordSheet({
  open,
  email,
  onClose,
}: {
  open: boolean;
  email: string;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // Stays open while saving, so the answer is always seen.
  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Modal open={open} onClose={close} sheet>
      <SheetBar title="Change Password" onClose={close} closeLabel="Cancel" closeDisabled={busy} />
      <div className="px-4 pb-8 pt-2 lg:px-6">
        <PasswordForm
          email={email}
          askCurrent
          submitLabel="Change Password"
          onBusyChange={setBusy}
          onDone={() => {
            onClose();
            toast("success", "Password changed.");
          }}
        />
      </div>
    </Modal>
  );
}
