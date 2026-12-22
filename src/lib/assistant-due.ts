type Customer = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  balance_yer: number;
  credit_limit_yer: number;
  last_sale_at: string | null;
};
type Invoice = {
  customer_id: string | null;
  due_date: string | null;
  total_yer: number;
  paid_amount: number;
  exchange_rate_to_yer: number;
};

/** Candidates for review; later receipts and returns are not allocated to invoices. */
export function dueCustomersForReview(customers: Customer[], invoices: Invoice[], today: string) {
  const dates = new Map<string, string>();
  for (const invoice of invoices) {
    if (!invoice.customer_id || !invoice.due_date || invoice.due_date >= today) continue;
    if (invoice.total_yer <= invoice.paid_amount * invoice.exchange_rate_to_yer) continue;
    const previous = dates.get(invoice.customer_id);
    if (!previous || invoice.due_date < previous) dates.set(invoice.customer_id, invoice.due_date);
  }
  return customers.flatMap((customer) => {
    const dueDate = dates.get(customer.id);
    if (!dueDate || customer.balance_yer <= 0) return [];
    const days = Math.floor(
      (Date.parse(today + "T00:00:00Z") - Date.parse(dueDate + "T00:00:00Z")) / 86400000,
    );
    if (!Number.isFinite(days) || days <= 0) return [];
    return [
      {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        balanceYer: customer.balance_yer,
        creditLimitYer: customer.credit_limit_yer,
        lastSaleAt: customer.last_sale_at,
        oldestDueDate: dueDate,
        daysOverdue: days,
      },
    ];
  });
}
