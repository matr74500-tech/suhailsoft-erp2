export type BankAccount = {
  id: string;
  code: string;
  name_ar: string;
};

export type ReconciliationLine = {
  date: string;
  ref: string | null;
  desc: string | null;
  debit: number;
  credit: number;
};

export type ReconciliationResult = {
  account_id: string;
  statement_date: string;
  statement_balance: number;
  book_balance: number;
  status: "completed" | "open";
};

export type BalanceSheetItem = {
  id: string;
  code: string;
  name_ar: string;
  account_type: "asset" | "liability" | "equity";
  balance: number;
};
