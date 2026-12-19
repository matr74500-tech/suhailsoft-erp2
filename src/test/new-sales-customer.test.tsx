import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NewSalesCustomerDialog } from "@/components/NewSalesCustomerDialog";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  selectCustomer: vi.fn(),
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({ canAction: () => true, session: { user: { id: "operator" } } }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mock.rpc,
    from: () => ({
      select: () => ({
        eq: (column: string, id: string) => ({
          eq: () => ({ maybeSingle: () => mock.selectCustomer(id, column) }),
        }),
      }),
    }),
  },
}));

it("selects the verified customer after a save without a returned ID", async () => {
  mock.rpc.mockResolvedValue({ data: null, error: null });
  mock.selectCustomer.mockImplementation((id: string) =>
    Promise.resolve({ data: { id, name: "عميل جديد", phone: "777", code: null, balance_yer: 0 } }),
  );
  const onCreated = vi.fn();
  render(<NewSalesCustomerDialog open onOpenChange={vi.fn()} onCreated={onCreated} />);
  fireEvent.change(screen.getByLabelText("اسم العميل"), { target: { value: "عميل جديد" } });
  fireEvent.change(screen.getByLabelText("رقم الهاتف"), { target: { value: "777" } });
  fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));

  await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
  const id = mock.rpc.mock.calls[0]?.[1]._id;
  expect(mock.rpc).toHaveBeenCalledTimes(1);
  expect(mock.selectCustomer).toHaveBeenCalledWith(id, "id");
  expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id, name: "عميل جديد" }));
});

it("recovers the server-assigned customer by operation ID without creating it twice", async () => {
  mock.rpc.mockClear().mockResolvedValue({ data: null, error: null });
  mock.selectCustomer.mockReset().mockImplementation((id: string, column: string) =>
    Promise.resolve({
      data:
        column === "operation_id" && id === mock.rpc.mock.calls[0]?.[1]._operation_id
          ? { id: "server-customer", name: "عميل جديد", phone: "777", code: null, balance_yer: 0 }
          : null,
    }),
  );
  const onCreated = vi.fn();
  render(<NewSalesCustomerDialog open onOpenChange={vi.fn()} onCreated={onCreated} />);
  fireEvent.change(screen.getByLabelText("اسم العميل"), { target: { value: "عميل جديد" } });
  fireEvent.change(screen.getByLabelText("رقم الهاتف"), { target: { value: "777" } });
  fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
  await waitFor(() =>
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "server-customer" })),
  );
  expect(mock.rpc).toHaveBeenCalledTimes(1);
});
