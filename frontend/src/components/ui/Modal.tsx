import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { scaleIn } from "../../lib/motion";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** Use most of the viewport width (search + filters, photo editors). */
  wide?: boolean;
}

export function Modal({ isOpen, onClose, title, children, wide = false }: ModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  // Keep the latest onClose in a ref so the open/close effect does NOT
  // depend on its identity. Otherwise a parent re-render (e.g. changing a
  // category select, which refetches sub-categories) would give a new
  // onClose, tear down the effect, call dialog.close() and wrongly close
  // the modal mid-interaction.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    previousFocusRef.current = document.activeElement as HTMLElement;
    dialog.showModal();
    const focusable = dialog.querySelector<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    focusable?.focus();

    // Escape closes the modal, BUT not when it is merely dismissing an
    // open <select> dropdown (target is the SELECT). Listening on the
    // dialog (not document) and skipping SELECT targets prevents picking
    // a category option from closing the whole modal.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (target && target.tagName === "SELECT") return;
      event.preventDefault();
      onCloseRef.current();
    };
    dialog.addEventListener("keydown", onKeyDown);

    const opener = previousFocusRef.current;
    return () => {
      dialog.removeEventListener("keydown", onKeyDown);
      dialog.close();
      opener?.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const titleId = "modal-title";

  // The native `close` event is queued asynchronously. Under React StrictMode (dev)
  // a modal mounted already open runs showModal -> close() -> showModal, and the
  // stale event of that first close() arrives while the dialog is open again.
  // Treat it as noise; only a dialog that really is closed asks the parent to close.
  const handleClose = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    if (event.currentTarget.open) return;
    onClose();
  };

  const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      className={`rounded-lg border-none p-0 shadow-xl backdrop:bg-black/50 ${wide ? "w-[min(96vw,84rem)] max-w-none" : ""}`}
      onCancel={handleCancel}
      onClose={handleClose}
    >
      <motion.div className="min-w-80 p-6" variants={scaleIn} initial="hidden" animate="visible">
        <div className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label={t("ui.close")}
            className="rounded-md p-1 text-content-muted hover:text-content focus:outline-none focus:ring-2 focus:ring-accent"
          >
            ✕
          </button>
        </div>
        {children}
      </motion.div>
    </dialog>
  );
}
