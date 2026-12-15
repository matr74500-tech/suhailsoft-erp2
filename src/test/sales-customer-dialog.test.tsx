import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rpc: vi.fn(), error: vi.fn(), allowed: true }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: state.rpc } }));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({ canAction: () => state.allowed, session: { user: { id: "user-1" } } }),
}));
vi.mock("sonner", () => ({ toast: { error: state.error, success: vi.fn() } }));

import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";

function openDialog() {
  const created = vi.fn();
  const onOpenChange = vi.fn();
  render(<NewSalesCustomerDialog open onOpenChange={onOpenChange} onCreated={created} />);
  fireEvent.change(screen.getByLabelText("اسم العميل"), { target: { value: " أحمد " } });
  fireEvent.change(screen.getByLabelText("رقم الهاتف"), { target: { value: "777123456" } });
  return { created, onOpenChange };
}

describe("sales customer creation", () => {
  beforeEach(() => {
    state.rpc.mockReset();
    state.error.mockReset();
    state.allowed = true;
  });

  it("selects a customer only after the server confirms the save", async () => {
    state.rpc.mockImplementation(async (_name, args) => ({ data: args._id, error: null }));
    const { created, onOpenChange } = openDialog();
    fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
    await waitFor(() =>
      expect(created).toHaveBeenCalledWith(
        expect.objectContaining({ name: "أحمد", phone: "777123456" }),
      ),
    );
    expect(state.rpc).toHaveBeenCalledWith(
      "save_customer_offline",
      expect.objectContaining({ _name: "أحمد", _phone: "777123456" }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("retries an uncertain network result with the same operation and does not select early", async () => {
    state.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "TypeError: Failed to fetch" },
    });
    state.rpc.mockImplementationOnce(async (_name, args) => ({ data: args._id, error: null }));
    const { created } = openDialog();
    fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
    await screen.findByText(/أعد المحاولة بالبيانات نفسها/);
    expect(created).not.toHaveBeenCalled();
    expect(screen.getByLabelText("اسم العميل")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    expect(state.rpc.mock.calls[1]![1]).toEqual(state.rpc.mock.calls[0]![1]);
  });

  it("does not save or select while offline", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const { created } = openDialog();
      fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
      expect(state.error).toHaveBeenCalledWith(expect.stringContaining("اتصالاً بالإنترنت"));
      expect(state.rpc).not.toHaveBeenCalled();
      expect(created).not.toHaveBeenCalled();
    } finally {
      online.mockRestore();
    }
  });
});
