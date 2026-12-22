import { expect, it, vi } from "vitest";

const { rpc, select } = vi.hoisted(() => ({ rpc: vi.fn(), select: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from: () => ({ select }) } }));

import {
  getEmailSMSSettings,
  notifySalePostedEmailSMS,
  saveEmailSMSSettings,
} from "@/lib/email-sms-notifications";

it("uses the saved channels and template after a sale and saves email/SMS together", async () => {
  select.mockReturnValue({
    in: async () => ({
      error: null,
      data: [
        {
          document_type: "email_notifications",
          share_methods: { sale_posted: { enabled: true, template: "Invoice {{invoiceNumber}}" } },
        },
        {
          document_type: "sms_notifications",
          share_methods: { sale_posted: { enabled: false, template: "Do not send" } },
        },
      ],
    }),
  });
  rpc.mockResolvedValue({ error: null });
  const settings = await getEmailSMSSettings();
  const onOpenEmailUrl = vi.fn();
  const onOpenSmsUrl = vi.fn();

  await notifySalePostedEmailSMS({
    invoice: { id: "sale", number: "42" },
    customer: { id: "customer", email: "buyer@example.invalid", phone: "12345" },
    shopName: "Example",
    settings,
    onOpenEmailUrl,
    onOpenSmsUrl,
  });

  expect(onOpenEmailUrl).toHaveBeenCalledOnce();
  const url = new URL(onOpenEmailUrl.mock.calls[0]?.[0] as string);
  expect(url.searchParams.get("body")).toBe("Invoice 42");
  expect(url.searchParams.get("subject")).toBe("إشعار من Example");
  expect(onOpenSmsUrl).not.toHaveBeenCalled();
  await saveEmailSMSSettings(settings);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("save_customer_notification_settings", {
    _channels: {
      email_notifications: expect.objectContaining({
        sale_posted: { enabled: true, template: "Invoice {{invoiceNumber}}" },
      }),
      sms_notifications: expect.objectContaining({
        sale_posted: { enabled: false, template: "Do not send" },
      }),
    },
  });
});
