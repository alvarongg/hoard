import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { Modal } from "./Modal";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "ui.close": "Close",
      };
      return translations[key] ?? key;
    },
  }),
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal =
    HTMLDialogElement.prototype.showModal ||
    function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  HTMLDialogElement.prototype.close =
    HTMLDialogElement.prototype.close ||
    function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
});

describe("Modal", () => {
  it("renders nothing when closed", () => {
    render(
      <Modal isOpen={false} onClose={vi.fn()} title="Test">
        Content
      </Modal>,
    );
    expect(screen.queryByText("Content")).not.toBeInTheDocument();
  });

  it("renders content when open", () => {
    render(
      <Modal isOpen={true} onClose={vi.fn()} title="Test Modal">
        Modal content
      </Modal>,
    );
    expect(screen.getByText("Modal content")).toBeInTheDocument();
  });

  it("renders title as heading", () => {
    render(
      <Modal isOpen={true} onClose={vi.fn()} title="My Title">
        Content
      </Modal>,
    );
    expect(screen.getByRole("heading", { name: "My Title" })).toBeInTheDocument();
  });

  it("has aria-modal attribute on dialog", () => {
    render(
      <Modal isOpen={true} onClose={vi.fn()} title="Test">
        Content
      </Modal>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
  });

  it("has aria-labelledby linking to title", () => {
    render(
      <Modal isOpen={true} onClose={vi.fn()} title="Test">
        Content
      </Modal>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-labelledby", "modal-title");
  });

  it("renders close button with aria-label", () => {
    render(
      <Modal isOpen={true} onClose={vi.fn()} title="Test">
        Content
      </Modal>,
    );
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("calls onClose when close button is clicked", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <Modal isOpen={true} onClose={onClose} title="Test">
        Content
      </Modal>,
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("calls onClose when Escape is pressed", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <Modal isOpen={true} onClose={onClose} title="Test">
        Content
      </Modal>,
    );
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("moves focus into the dialog on open", () => {
    render(
      <Modal isOpen={true} onClose={vi.fn()} title="Test">
        <button>Inside</button>
      </Modal>,
    );
    // The first focusable (the close button) receives focus.
    expect(document.activeElement).not.toBe(document.body);
    expect(
      screen.getByRole("dialog").contains(document.activeElement),
    ).toBe(true);
  });

  it("returns focus to the opener when closed", () => {
    const opener = document.createElement("button");
    opener.textContent = "Open";
    document.body.appendChild(opener);
    opener.focus();
    expect(document.activeElement).toBe(opener);

    const { rerender } = render(
      <Modal isOpen={true} onClose={vi.fn()} title="Test">
        Content
      </Modal>,
    );
    rerender(
      <Modal isOpen={false} onClose={vi.fn()} title="Test">
        Content
      </Modal>,
    );
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <Modal isOpen={true} onClose={vi.fn()} title="Accessible Modal">
        Content
      </Modal>,
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("native close event", () => {
    const showModal = HTMLDialogElement.prototype.showModal;
    const close = HTMLDialogElement.prototype.close;
    beforeAll(() => {
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      };
      HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
        if (!this.hasAttribute("open")) return;
        this.removeAttribute("open");
        setTimeout(() => this.dispatchEvent(new Event("close")), 0);
      };
    });
    afterAll(() => {
      HTMLDialogElement.prototype.showModal = showModal;
      HTMLDialogElement.prototype.close = close;
    });

    it("does not report a close when mounted open under StrictMode", async () => {
      const onClose = vi.fn();
      render(
        <StrictMode>
          <Modal isOpen onClose={onClose} title="Test">
            Content
          </Modal>
        </StrictMode>,
      );
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toHaveAttribute("open");
    });

    it("reports a close when the dialog really closes", async () => {
      const onClose = vi.fn();
      render(
        <Modal isOpen onClose={onClose} title="Test">
          Content
        </Modal>,
      );
      const dialog = screen.getByRole("dialog");
      dialog.removeAttribute("open");
      act(() => {
        dialog.dispatchEvent(new Event("close"));
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
