export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      service_types: {
        Row: {
          id: string;
          name: string;
          category: string | null;
          default_price: number;
          material_policy: string;
          active: boolean;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      service_orders: {
        Row: {
          id: string;
          number: number;
          service_type_id: string | null;
          service_name: string;
          customer_id: string | null;
          received_by: string;
          performers: string[];
          quantity: number;
          revenue: number;
          material_cost: number;
          has_inventory: boolean;
          labor_cost: number;
          other_cost: number;
          net_profit: number;
          currency_code: string;
          rate_to_yer: number;
          payment_method: string;
          wallet_id: string | null;
          status: string;
          service_date: string;
          notes: string;
          revision: number;
          posting_id: string | null;
          created_by: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      service_order_materials: {
        Row: {
          id: string;
          order_id: string;
          product_id: string | null;
          warehouse_id: string | null;
          description: string;
          quantity: number;
          unit_cost: number;
          total_cost: number;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      service_order_operations: {
        Row: {
          id: string;
          order_id: string;
          actor_id: string;
          request: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          actor_id: string;
          request: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          actor_id?: string;
          request?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_order_operations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "service_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      accounts: {
        Row: {
          account_type: string;
          allowed_party_type: string | null;
          code: string;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          id: string;
          is_active: boolean;
          is_group: boolean;
          is_system: boolean;
          level: number;
          name_ar: string;
          name_en: string;
          normal_balance: string;
          notes: string | null;
          parent_id: string | null;
          requires_cost_center: boolean;
          requires_party: boolean;
          sort_order: number;
          sub_type: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_type: string;
          allowed_party_type?: string | null;
          code: string;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          id?: string;
          is_active?: boolean;
          is_group?: boolean;
          is_system?: boolean;
          level?: number;
          name_ar: string;
          name_en: string;
          normal_balance: string;
          notes?: string | null;
          parent_id?: string | null;
          requires_cost_center?: boolean;
          requires_party?: boolean;
          sort_order?: number;
          sub_type?: string | null;
          updated_at?: string;
        };
        Update: {
          account_type?: string;
          allowed_party_type?: string | null;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          id?: string;
          is_active?: boolean;
          is_group?: boolean;
          is_system?: boolean;
          level?: number;
          name_ar?: string;
          name_en?: string;
          normal_balance?: string;
          notes?: string | null;
          parent_id?: string | null;
          requires_cost_center?: boolean;
          requires_party?: boolean;
          sort_order?: number;
          sub_type?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accounts_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accounts_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "accounts_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
        ];
      };
      app_settings: {
        Row: {
          active_marketing_slogan_index: number;
          address: string | null;
          backup_max_bytes: number;
          business_activity: string | null;
          business_name: string | null;
          contact_numbers: string | null;
          id: number;
          inactive_customer_days: number | null;
          logo_url: string | null;
          marketing_slogans: NonNullable<Json>;
          payment_methods: NonNullable<Json>;
          phone: string | null;
          shop_name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active_marketing_slogan_index?: number;
          address?: string | null;
          backup_max_bytes?: number;
          business_activity?: string | null;
          business_name?: string | null;
          contact_numbers?: string | null;
          id?: number;
          inactive_customer_days?: number | null;
          logo_url?: string | null;
          marketing_slogans?: NonNullable<Json>;
          payment_methods?: NonNullable<Json>;
          phone?: string | null;
          shop_name?: string;
          updated_at?: string;
        };
        Update: {
          active_marketing_slogan_index?: number;
          address?: string | null;
          backup_max_bytes?: number;
          business_activity?: string | null;
          business_name?: string | null;
          contact_numbers?: string | null;
          id?: number;
          inactive_customer_days?: number | null;
          logo_url?: string | null;
          marketing_slogans?: NonNullable<Json>;
          payment_methods?: NonNullable<Json>;
          phone?: string | null;
          shop_name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: string;
          ip_address: unknown;
          new_data: Json | null;
          old_data: Json | null;
          reason: string | null;
          record_id: string | null;
          table_name: string;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: unknown;
          new_data?: Json | null;
          old_data?: Json | null;
          reason?: string | null;
          record_id?: string | null;
          table_name: string;
          user_agent?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: unknown;
          new_data?: Json | null;
          old_data?: Json | null;
          reason?: string | null;
          record_id?: string | null;
          table_name?: string;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      backup_allowed_tables: {
        Row: {
          allowed: boolean;
          created_at: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          allowed?: boolean;
          created_at?: string;
          table_name: string;
        };
        Update: {
          allowed?: boolean;
          created_at?: string;
          table_name?: string;
        };
        Relationships: [];
      };
      backups: {
        Row: {
          allowed_tables: string[];
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          size_bytes: number;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          allowed_tables?: string[];
          created_at?: string;
          data: NonNullable<Json>;
          id?: string;
          size_bytes?: number;
          user_id?: string | null;
        };
        Update: {
          allowed_tables?: string[];
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          size_bytes?: number;
          user_id?: string | null;
        };
        Relationships: [];
      };
      bank_reconciliations: {
        Row: {
          account_id: string;
          book_balance: number;
          created_at: string;
          difference: number | null;
          id: string;
          statement_balance: number;
          statement_date: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          book_balance: number;
          created_at?: string;
          difference?: never;
          id?: string;
          statement_balance: number;
          statement_date: string;
          status?: string;
        };
        Update: {
          account_id?: string;
          book_balance?: number;
          created_at?: string;
          difference?: never;
          id?: string;
          statement_balance?: number;
          statement_date?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bank_reconciliations_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bank_reconciliations_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bank_reconciliations_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
        ];
      };
      barcode_label_settings: {
        Row: {
          created_at: string;
          custom_price: number | null;
          id: string;
          label_height_mm: number;
          label_width_mm: number;
          labels_per_page: number;
          phone: string;
          price_category: string | null;
          price_source: string;
          printer_type: string | null;
          product_name_field: string;
          shop_name: string;
          show_barcode_image: boolean;
          show_logo: boolean;
          show_qr_code: boolean;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          custom_price?: number | null;
          id?: string;
          label_height_mm?: number;
          label_width_mm?: number;
          labels_per_page?: number;
          phone?: string;
          price_category?: string | null;
          price_source?: string;
          printer_type?: string | null;
          product_name_field?: string;
          shop_name?: string;
          show_barcode_image?: boolean;
          show_logo?: boolean;
          show_qr_code?: boolean;
          title?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          custom_price?: number | null;
          id?: string;
          label_height_mm?: number;
          label_width_mm?: number;
          labels_per_page?: number;
          phone?: string;
          price_category?: string | null;
          price_source?: string;
          printer_type?: string | null;
          product_name_field?: string;
          shop_name?: string;
          show_barcode_image?: boolean;
          show_logo?: boolean;
          show_qr_code?: boolean;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      branches: {
        Row: {
          address: string | null;
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      budgets: {
        Row: {
          account_id: string;
          amount: number;
          created_at: string;
          fiscal_year_id: string;
          id: string;
          period_number: number | null;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          amount: number;
          created_at?: string;
          fiscal_year_id: string;
          id?: string;
          period_number?: number | null;
        };
        Update: {
          account_id?: string;
          amount?: number;
          created_at?: string;
          fiscal_year_id?: string;
          id?: string;
          period_number?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "budgets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "budgets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "budgets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
          {
            foreignKeyName: "budgets_fiscal_year_id_fkey";
            columns: ["fiscal_year_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_years";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_shifts: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          counted: Json | null;
          created_at: string;
          difference: Json | null;
          expected: Json | null;
          id: string;
          notes: string | null;
          opened_at: string;
          opened_by: string | null;
          opening: NonNullable<Json>;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          counted?: Json | null;
          created_at?: string;
          difference?: Json | null;
          expected?: Json | null;
          id?: string;
          notes?: string | null;
          opened_at?: string;
          opened_by?: string | null;
          opening?: NonNullable<Json>;
          status?: string;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          counted?: Json | null;
          created_at?: string;
          difference?: Json | null;
          expected?: Json | null;
          id?: string;
          notes?: string | null;
          opened_at?: string;
          opened_by?: string | null;
          opening?: NonNullable<Json>;
          status?: string;
        };
        Relationships: [];
      };
      cash_transactions: {
        Row: {
          affects_drawer: boolean;
          amount: number;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          id: string;
          payment_method: string;
          rate_to_yer: number;
          source_id: string;
          source_type: string;
        };
        ComputedFields: never;
        Insert: {
          affects_drawer?: boolean;
          amount: number;
          created_at?: string;
          created_by?: string | null;
          currency_code: string;
          id?: string;
          payment_method: string;
          rate_to_yer: number;
          source_id: string;
          source_type: string;
        };
        Update: {
          affects_drawer?: boolean;
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          id?: string;
          payment_method?: string;
          rate_to_yer?: number;
          source_id?: string;
          source_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_transactions_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      categories: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          next_seq: number;
          prefix: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          next_seq?: number;
          prefix?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          next_seq?: number;
          prefix?: string;
        };
        Relationships: [];
      };
      cost_centers: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name_ar: string;
          name_en: string;
          parent_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name_ar: string;
          name_en: string;
          parent_id?: string | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name_ar?: string;
          name_en?: string;
          parent_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cost_centers_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "cost_centers";
            referencedColumns: ["id"];
          },
        ];
      };
      currencies: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          is_base: boolean;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          is_base?: boolean;
          name: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          is_base?: boolean;
          name?: string;
        };
        Relationships: [];
      };
      custom_fields: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          name: string;
          options: string[];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind?: string;
          name: string;
          options?: string[];
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          options?: string[];
        };
        Relationships: [];
      };
      customer_import_staging: {
        Row: {
          balance_yer: number | null;
          customer_type: string | null;
          name: string | null;
          notes: string | null;
          phone: string | null;
        };
        ComputedFields: never;
        Insert: {
          balance_yer?: number | null;
          customer_type?: string | null;
          name?: string | null;
          notes?: string | null;
          phone?: string | null;
        };
        Update: {
          balance_yer?: number | null;
          customer_type?: string | null;
          name?: string | null;
          notes?: string | null;
          phone?: string | null;
        };
        Relationships: [];
      };
      customer_legacy_entries: {
        Row: {
          created_at: string;
          credit_yer: number;
          customer_id: string;
          debit_yer: number;
          description: string;
          entry_date: string;
          id: string;
          legacy_id: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          credit_yer?: number;
          customer_id: string;
          debit_yer?: number;
          description?: string;
          entry_date: string;
          id?: string;
          legacy_id?: number | null;
        };
        Update: {
          created_at?: string;
          credit_yer?: number;
          customer_id?: string;
          debit_yer?: number;
          description?: string;
          entry_date?: string;
          id?: string;
          legacy_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "customer_legacy_entries_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_payment_plans: {
        Row: {
          created_at: string;
          created_by: string | null;
          customer_id: string;
          due_date: string;
          id: string;
          installments_count: number;
          status: string;
          total_amount_yer: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          customer_id: string;
          due_date: string;
          id?: string;
          installments_count?: number;
          status?: string;
          total_amount_yer: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          customer_id?: string;
          due_date?: string;
          id?: string;
          installments_count?: number;
          status?: string;
          total_amount_yer?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_payment_plans_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          active: boolean;
          address: string;
          balance_yer: number;
          branch_id: string | null;
          code: string | null;
          commercial_register: string;
          created_at: string;
          credit_limit_yer: number;
          customer_type: string;
          email: string;
          id: string;
          inactive_alert_enabled: boolean;
          last_sale_at: string | null;
          name: string;
          notes: string;
          operation_id: string | null;
          phone: string;
          sales_rep_id: string | null;
          secondary_phone: string | null;
          tax_number: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          address?: string;
          balance_yer?: number;
          branch_id?: string | null;
          code?: string | null;
          commercial_register?: string;
          created_at?: string;
          credit_limit_yer?: number;
          customer_type?: string;
          email?: string;
          id?: string;
          inactive_alert_enabled?: boolean;
          last_sale_at?: string | null;
          name: string;
          notes?: string;
          operation_id?: string | null;
          phone?: string;
          sales_rep_id?: string | null;
          secondary_phone?: string | null;
          tax_number?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          address?: string;
          balance_yer?: number;
          branch_id?: string | null;
          code?: string | null;
          commercial_register?: string;
          created_at?: string;
          credit_limit_yer?: number;
          customer_type?: string;
          email?: string;
          id?: string;
          inactive_alert_enabled?: boolean;
          last_sale_at?: string | null;
          name?: string;
          notes?: string;
          operation_id?: string | null;
          phone?: string;
          sales_rep_id?: string | null;
          secondary_phone?: string | null;
          tax_number?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customers_sales_rep_id_fkey";
            columns: ["sales_rep_id"];
            isOneToOne: false;
            referencedRelation: "sales_representatives";
            referencedColumns: ["id"];
          },
        ];
      };
      daily_cash_closings: {
        Row: {
          business_date: string;
          closed_at: string;
          closed_by: string | null;
          counted_amount: number;
          currency_code: string;
          difference: number;
          expected_amount: number;
          notes: string | null;
          opening_amount: number;
        };
        ComputedFields: never;
        Insert: {
          business_date: string;
          closed_at?: string;
          closed_by?: string | null;
          counted_amount: number;
          currency_code: string;
          difference: number;
          expected_amount: number;
          notes?: string | null;
          opening_amount: number;
        };
        Update: {
          business_date?: string;
          closed_at?: string;
          closed_by?: string | null;
          counted_amount?: number;
          currency_code?: string;
          difference?: number;
          expected_amount?: number;
          notes?: string | null;
          opening_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "daily_cash_closings_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      delivery_note_items: {
        Row: {
          line_discount_yer: number;
          note: string | null;
          unit_name: string | null;
          delivery_id: string;
          id: string;
          price_tier: string;
          product_id: string;
          quantity: number;
          total_yer: number;
          unit_price_yer: number;
        };
        ComputedFields: never;
        Insert: {
          line_discount_yer?: number;
          note?: string | null;
          unit_name?: string | null;
          delivery_id: string;
          id?: string;
          price_tier?: string;
          product_id: string;
          quantity: number;
          total_yer?: number;
          unit_price_yer?: number;
        };
        Update: {
          line_discount_yer?: number;
          note?: string | null;
          unit_name?: string | null;
          delivery_id?: string;
          id?: string;
          price_tier?: string;
          product_id?: string;
          quantity?: number;
          total_yer?: number;
          unit_price_yer?: number;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_note_items_delivery_id_fkey";
            columns: ["delivery_id"];
            isOneToOne: false;
            referencedRelation: "delivery_notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_note_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_notes: {
        Row: {
          created_at: string;
          currency_code: string;
          customer_id: string | null;
          customer_name: string;
          delivery_address: string;
          delivery_date: string | null;
          driver_name: string;
          exchange_rate_to_yer: number;
          id: string;
          notes: string;
          number: number;
          sales_rep_id: string | null;
          source_invoice_id: string | null;
          status: string;
          subtotal_yer: number;
          total_qty: number;
          vehicle_no: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string;
          delivery_address?: string;
          delivery_date?: string | null;
          driver_name?: string;
          exchange_rate_to_yer?: number;
          id?: string;
          notes?: string;
          number?: number;
          sales_rep_id?: string | null;
          source_invoice_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          total_qty?: number;
          vehicle_no?: string;
          warehouse_id: string;
        };
        Update: {
          created_at?: string;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string;
          delivery_address?: string;
          delivery_date?: string | null;
          driver_name?: string;
          exchange_rate_to_yer?: number;
          id?: string;
          notes?: string;
          number?: number;
          sales_rep_id?: string | null;
          source_invoice_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          total_qty?: number;
          vehicle_no?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_notes_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_notes_sales_rep_id_fkey";
            columns: ["sales_rep_id"];
            isOneToOne: false;
            referencedRelation: "sales_representatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_notes_source_invoice_id_fkey";
            columns: ["source_invoice_id"];
            isOneToOne: false;
            referencedRelation: "sales_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_notes_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      document_number_sequences: {
        Row: {
          document_type: string;
          id: string;
          last_value: number;
          scope_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          document_type: string;
          id?: string;
          last_value?: number;
          scope_key?: string;
          updated_at?: string;
        };
        Update: {
          document_type?: string;
          id?: string;
          last_value?: number;
          scope_key?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      document_numbering_settings: {
        Row: {
          allow_manual_edit: boolean;
          branch_label: string;
          created_at: string;
          document_type: string;
          id: string;
          include_branch: boolean;
          include_month: boolean;
          include_user: boolean;
          include_year: boolean;
          pad_length: number;
          prefix: string;
          reset_policy: string;
          start_number: number;
          suffix: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          allow_manual_edit?: boolean;
          branch_label?: string;
          created_at?: string;
          document_type: string;
          id?: string;
          include_branch?: boolean;
          include_month?: boolean;
          include_user?: boolean;
          include_year?: boolean;
          pad_length?: number;
          prefix?: string;
          reset_policy?: string;
          start_number?: number;
          suffix?: string;
          updated_at?: string;
        };
        Update: {
          allow_manual_edit?: boolean;
          branch_label?: string;
          created_at?: string;
          document_type?: string;
          id?: string;
          include_branch?: boolean;
          include_month?: boolean;
          include_user?: boolean;
          include_year?: boolean;
          pad_length?: number;
          prefix?: string;
          reset_policy?: string;
          start_number?: number;
          suffix?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      employee_permissions: {
        Row: {
          actions: string[];
          fields: string[];
          pages: string[];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          actions?: string[];
          fields?: string[];
          pages?: string[];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          actions?: string[];
          fields?: string[];
          pages?: string[];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      exchange_rates: {
        Row: {
          created_at: string;
          created_by: string | null;
          currency_code: string;
          effective_at: string;
          from_currency: string | null;
          id: string;
          rate: number | null;
          rate_date: string | null;
          rate_to_yer: number;
          source: string | null;
          to_currency: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          currency_code: string;
          effective_at?: string;
          from_currency?: string | null;
          id?: string;
          rate?: number | null;
          rate_date?: string | null;
          rate_to_yer: number;
          source?: string | null;
          to_currency?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          effective_at?: string;
          from_currency?: string | null;
          id?: string;
          rate?: number | null;
          rate_date?: string | null;
          rate_to_yer?: number;
          source?: string | null;
          to_currency?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "exchange_rates_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      fiscal_periods: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          created_at: string;
          end_date: string;
          fiscal_year_id: string;
          id: string;
          name: string;
          notes: string | null;
          period_number: number;
          reopen_reason: string | null;
          reopened_at: string | null;
          reopened_by: string | null;
          start_date: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          end_date: string;
          fiscal_year_id: string;
          id?: string;
          name: string;
          notes?: string | null;
          period_number: number;
          reopen_reason?: string | null;
          reopened_at?: string | null;
          reopened_by?: string | null;
          start_date: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          end_date?: string;
          fiscal_year_id?: string;
          id?: string;
          name?: string;
          notes?: string | null;
          period_number?: number;
          reopen_reason?: string | null;
          reopened_at?: string | null;
          reopened_by?: string | null;
          start_date?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fiscal_periods_fiscal_year_id_fkey";
            columns: ["fiscal_year_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_years";
            referencedColumns: ["id"];
          },
        ];
      };
      fiscal_years: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          closing_entry_id: string | null;
          code: string;
          created_at: string;
          end_date: string;
          id: string;
          is_current: boolean;
          name: string;
          notes: string | null;
          start_date: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          closing_entry_id?: string | null;
          code: string;
          created_at?: string;
          end_date: string;
          id?: string;
          is_current?: boolean;
          name: string;
          notes?: string | null;
          start_date: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          closing_entry_id?: string | null;
          code?: string;
          created_at?: string;
          end_date?: string;
          id?: string;
          is_current?: boolean;
          name?: string;
          notes?: string | null;
          start_date?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      fixed_assets: {
        Row: {
          account_id: string | null;
          accumulated_depreciation: number;
          code: string;
          cost: number;
          created_at: string;
          id: string;
          name: string;
          purchased_at: string;
          useful_life_months: number;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          accumulated_depreciation?: number;
          code: string;
          cost: number;
          created_at?: string;
          id?: string;
          name: string;
          purchased_at: string;
          useful_life_months: number;
        };
        Update: {
          account_id?: string | null;
          accumulated_depreciation?: number;
          code?: string;
          cost?: number;
          created_at?: string;
          id?: string;
          name?: string;
          purchased_at?: string;
          useful_life_months?: number;
        };
        Relationships: [
          {
            foreignKeyName: "fixed_assets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fixed_assets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fixed_assets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
        ];
      };
      general_expenses: {
        Row: {
          amount: number;
          cash_transaction_id: string | null;
          category: string;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          description: string | null;
          expense_date: string;
          expense_type: string;
          id: string;
          number: number;
          rate_to_yer: number;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          cash_transaction_id?: string | null;
          category: string;
          created_at?: string;
          created_by?: string | null;
          currency_code: string;
          description?: string | null;
          expense_date?: string;
          expense_type?: string;
          id?: string;
          number?: number;
          rate_to_yer: number;
        };
        Update: {
          amount?: number;
          cash_transaction_id?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          description?: string | null;
          expense_date?: string;
          expense_type?: string;
          id?: string;
          number?: number;
          rate_to_yer?: number;
        };
        Relationships: [
          {
            foreignKeyName: "general_expenses_cash_transaction_id_fkey";
            columns: ["cash_transaction_id"];
            isOneToOne: false;
            referencedRelation: "cash_transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "general_expenses_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      general_ledger: {
        Row: {
          account_code: string;
          created_at: string;
          created_by: string | null;
          credit: number;
          currency_code: string;
          debit: number;
          description: string;
          exchange_rate: number;
          id: string;
          source_date: string;
          source_key: string;
          source_table: string;
        };
        ComputedFields: never;
        Insert: {
          account_code: string;
          created_at?: string;
          created_by?: string | null;
          credit?: number;
          currency_code?: string;
          debit?: number;
          description: string;
          exchange_rate?: number;
          id?: string;
          source_date?: string;
          source_key: string;
          source_table: string;
        };
        Update: {
          account_code?: string;
          created_at?: string;
          created_by?: string | null;
          credit?: number;
          currency_code?: string;
          debit?: number;
          description?: string;
          exchange_rate?: number;
          id?: string;
          source_date?: string;
          source_key?: string;
          source_table?: string;
        };
        Relationships: [
          {
            foreignKeyName: "general_ledger_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      home_shortcuts: {
        Row: {
          created_at: string;
          icon: string;
          id: string;
          is_visible: boolean;
          label: string;
          page_path: string;
          sort_order: number;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          icon?: string;
          id?: string;
          is_visible?: boolean;
          label?: string;
          page_path: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          icon?: string;
          id?: string;
          is_visible?: boolean;
          label?: string;
          page_path?: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      journal_entries: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          description: string;
          entry_date: string;
          entry_number: string | null;
          entry_type: string;
          exchange_rate: number;
          fiscal_period_id: string;
          fiscal_year_id: string;
          id: string;
          idempotency_key: string | null;
          posted_at: string | null;
          posted_by: string | null;
          reference_no: string | null;
          requires_second_approval: boolean;
          reversal_of_id: string | null;
          reversal_reason: string | null;
          reversed_by_id: string | null;
          source_id: string | null;
          source_number: string | null;
          source_type: string | null;
          status: string;
          total_credit_base: number;
          total_credit_foreign: number;
          total_debit_base: number;
          total_debit_foreign: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code: string;
          description: string;
          entry_date: string;
          entry_number?: string | null;
          entry_type: string;
          exchange_rate?: number;
          fiscal_period_id: string;
          fiscal_year_id: string;
          id?: string;
          idempotency_key?: string | null;
          posted_at?: string | null;
          posted_by?: string | null;
          reference_no?: string | null;
          requires_second_approval?: boolean;
          reversal_of_id?: string | null;
          reversal_reason?: string | null;
          reversed_by_id?: string | null;
          source_id?: string | null;
          source_number?: string | null;
          source_type?: string | null;
          status?: string;
          total_credit_base?: number;
          total_credit_foreign?: number;
          total_debit_base?: number;
          total_debit_foreign?: number;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          description?: string;
          entry_date?: string;
          entry_number?: string | null;
          entry_type?: string;
          exchange_rate?: number;
          fiscal_period_id?: string;
          fiscal_year_id?: string;
          id?: string;
          idempotency_key?: string | null;
          posted_at?: string | null;
          posted_by?: string | null;
          reference_no?: string | null;
          requires_second_approval?: boolean;
          reversal_of_id?: string | null;
          reversal_reason?: string | null;
          reversed_by_id?: string | null;
          source_id?: string | null;
          source_number?: string | null;
          source_type?: string | null;
          status?: string;
          total_credit_base?: number;
          total_credit_foreign?: number;
          total_debit_base?: number;
          total_debit_foreign?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "journal_entries_fiscal_period_id_fkey";
            columns: ["fiscal_period_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_periods";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_entries_fiscal_year_id_fkey";
            columns: ["fiscal_year_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_years";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_entries_reversal_of_id_fkey";
            columns: ["reversal_of_id"];
            isOneToOne: true;
            referencedRelation: "journal_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_entries_reversed_by_id_fkey";
            columns: ["reversed_by_id"];
            isOneToOne: true;
            referencedRelation: "journal_entries";
            referencedColumns: ["id"];
          },
        ];
      };
      journal_entry_sequences: {
        Row: {
          fiscal_year_id: string;
          last_number: number;
          prefix: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          fiscal_year_id: string;
          last_number?: number;
          prefix?: string;
          updated_at?: string;
        };
        Update: {
          fiscal_year_id?: string;
          last_number?: number;
          prefix?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "journal_entry_sequences_fiscal_year_id_fkey";
            columns: ["fiscal_year_id"];
            isOneToOne: true;
            referencedRelation: "fiscal_years";
            referencedColumns: ["id"];
          },
        ];
      };
      journal_lines: {
        Row: {
          account_id: string;
          branch_id: string | null;
          cost_center_id: string | null;
          created_at: string;
          credit_base: number;
          credit_foreign: number;
          currency_code: string | null;
          debit_base: number;
          debit_foreign: number;
          description: string | null;
          exchange_rate: number | null;
          id: string;
          journal_entry_id: string;
          line_no: number;
          party_id: string | null;
          party_type: string | null;
          project_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          branch_id?: string | null;
          cost_center_id?: string | null;
          created_at?: string;
          credit_base?: number;
          credit_foreign?: number;
          currency_code?: string | null;
          debit_base?: number;
          debit_foreign?: number;
          description?: string | null;
          exchange_rate?: number | null;
          id?: string;
          journal_entry_id: string;
          line_no: number;
          party_id?: string | null;
          party_type?: string | null;
          project_id?: string | null;
        };
        Update: {
          account_id?: string;
          branch_id?: string | null;
          cost_center_id?: string | null;
          created_at?: string;
          credit_base?: number;
          credit_foreign?: number;
          currency_code?: string | null;
          debit_base?: number;
          debit_foreign?: number;
          description?: string | null;
          exchange_rate?: number | null;
          id?: string;
          journal_entry_id?: string;
          line_no?: number;
          party_id?: string | null;
          party_type?: string | null;
          project_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_lines_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_lines_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
          {
            foreignKeyName: "journal_lines_journal_entry_id_fkey";
            columns: ["journal_entry_id"];
            isOneToOne: false;
            referencedRelation: "journal_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "journal_lines_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      loyalty_program: {
        Row: {
          id: number;
          enabled: boolean;
          points_per_yer: number;
          min_points: number;
          yer_per_point: number;
          max_discount_percent: number;
        };
        Insert: Partial<Database["public"]["Tables"]["loyalty_program"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["loyalty_program"]["Row"]>;
        Relationships: [];
      };
      loyalty_rewards: {
        Row: {
          id: string;
          name: string;
          description: string;
          points_cost: number;
          type: string;
          value: number;
          active: boolean;
        };
        Insert: Omit<Database["public"]["Tables"]["loyalty_rewards"]["Row"], "id"> & {
          id?: string;
        };
        Update: Partial<Database["public"]["Tables"]["loyalty_rewards"]["Row"]>;
        Relationships: [];
      };
      notification_preferences: {
        Row: { user_id: string; kind: string; enabled: boolean };
        Insert: { user_id?: string; kind: string; enabled: boolean };
        Update: { user_id?: string; kind?: string; enabled?: boolean };
        Relationships: [];
      };
      offline_operation_receipts: {
        Row: {
          created_at: string;
          note: string | null;
          operation_id: string;
          operation_kind: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          note?: string | null;
          operation_id: string;
          operation_kind: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          note?: string | null;
          operation_id?: string;
          operation_kind?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      offline_rpc_allowlist: {
        Row: {
          allowed: boolean;
          created_at: string;
          rpc_name: string;
        };
        ComputedFields: never;
        Insert: {
          allowed?: boolean;
          created_at?: string;
          rpc_name: string;
        };
        Update: {
          allowed?: boolean;
          created_at?: string;
          rpc_name?: string;
        };
        Relationships: [];
      };
      offline_rpc_failures: {
        Row: {
          attempts: number;
          last_attempted_at: string;
          operation_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          last_attempted_at?: string;
          operation_id: string;
        };
        Update: {
          attempts?: number;
          last_attempted_at?: string;
          operation_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offline_rpc_failures_operation_id_fkey";
            columns: ["operation_id"];
            isOneToOne: true;
            referencedRelation: "offline_operation_receipts";
            referencedColumns: ["operation_id"];
          },
        ];
      };
      payment_allocations: {
        Row: {
          allocation_type: string;
          amount: number;
          created_at: string;
          id: string;
          invoice_id: string;
          payment_method: string | null;
          reference_no: string | null;
          voucher_id: string | null;
          wallet_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          allocation_type?: string;
          amount: number;
          created_at?: string;
          id?: string;
          invoice_id: string;
          payment_method?: string | null;
          reference_no?: string | null;
          voucher_id?: string | null;
          wallet_id?: string | null;
        };
        Update: {
          allocation_type?: string;
          amount?: number;
          created_at?: string;
          id?: string;
          invoice_id?: string;
          payment_method?: string | null;
          reference_no?: string | null;
          voucher_id?: string | null;
          wallet_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_allocations_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "sales_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_allocations_voucher_id_fkey";
            columns: ["voucher_id"];
            isOneToOne: false;
            referencedRelation: "vouchers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_allocations_wallet_id_fkey";
            columns: ["wallet_id"];
            isOneToOne: false;
            referencedRelation: "wallets_";
            referencedColumns: ["id"];
          },
        ];
      };
      price_categories: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          multiplier: number;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          multiplier?: number;
          name: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          multiplier?: number;
          name?: string;
        };
        Relationships: [];
      };
      print_settings: {
        Row: {
          accent_color: string;
          copies: number;
          created_at: string;
          document_type: string;
          font_family: string;
          font_size: number;
          footer_text: string | null;
          id: string;
          margin_bottom: number;
          margin_left: number;
          margin_right: number;
          margin_top: number;
          marketing_mode: string;
          orientation: string;
          paper_size: string;
          primary_color: string;
          printer_type: string | null;
          secondary_color: string;
          show_barcode: boolean;
          show_cashier_name: boolean;
          show_customer_balance: boolean;
          show_customer_info: boolean;
          show_date_time: boolean;
          show_discount: boolean;
          show_footer: boolean;
          show_items_table: boolean;
          show_logo: boolean;
          show_payment_method: boolean;
          show_qr_code: boolean;
          show_shop_address: boolean;
          show_shop_name: boolean;
          show_shop_phone: boolean;
          show_tasqit: boolean;
          show_tax: boolean;
          show_totals: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accent_color?: string;
          copies?: number;
          created_at?: string;
          document_type?: string;
          font_family?: string;
          font_size?: number;
          footer_text?: string | null;
          id?: string;
          margin_bottom?: number;
          margin_left?: number;
          margin_right?: number;
          margin_top?: number;
          marketing_mode?: string;
          orientation?: string;
          paper_size?: string;
          primary_color?: string;
          printer_type?: string | null;
          secondary_color?: string;
          show_barcode?: boolean;
          show_cashier_name?: boolean;
          show_customer_balance?: boolean;
          show_customer_info?: boolean;
          show_date_time?: boolean;
          show_discount?: boolean;
          show_footer?: boolean;
          show_items_table?: boolean;
          show_logo?: boolean;
          show_payment_method?: boolean;
          show_qr_code?: boolean;
          show_shop_address?: boolean;
          show_shop_name?: boolean;
          show_shop_phone?: boolean;
          show_tasqit?: boolean;
          show_tax?: boolean;
          show_totals?: boolean;
          updated_at?: string;
        };
        Update: {
          accent_color?: string;
          copies?: number;
          created_at?: string;
          document_type?: string;
          font_family?: string;
          font_size?: number;
          footer_text?: string | null;
          id?: string;
          margin_bottom?: number;
          margin_left?: number;
          margin_right?: number;
          margin_top?: number;
          marketing_mode?: string;
          orientation?: string;
          paper_size?: string;
          primary_color?: string;
          printer_type?: string | null;
          secondary_color?: string;
          show_barcode?: boolean;
          show_cashier_name?: boolean;
          show_customer_balance?: boolean;
          show_customer_info?: boolean;
          show_date_time?: boolean;
          show_discount?: boolean;
          show_footer?: boolean;
          show_items_table?: boolean;
          show_logo?: boolean;
          show_payment_method?: boolean;
          show_qr_code?: boolean;
          show_shop_address?: boolean;
          show_shop_name?: boolean;
          show_shop_phone?: boolean;
          show_tasqit?: boolean;
          show_tax?: boolean;
          show_totals?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      product_free_prices: {
        Row: {
          default_price: number;
          free_price: number;
          price_category_id: string;
          price_difference: number;
          product_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          default_price: number;
          free_price: number;
          price_category_id: string;
          price_difference?: number;
          product_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          default_price?: number;
          free_price?: number;
          price_category_id?: string;
          price_difference?: number;
          product_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "product_free_prices_price_category_id_fkey";
            columns: ["price_category_id"];
            isOneToOne: false;
            referencedRelation: "price_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_free_prices_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_suppliers: {
        Row: {
          is_primary: boolean;
          last_cost: number;
          priority: number;
          product_id: string;
          supplier_id: string;
          supplier_sku: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          is_primary?: boolean;
          last_cost?: number;
          priority?: number;
          product_id: string;
          supplier_id: string;
          supplier_sku?: string | null;
          updated_at?: string;
        };
        Update: {
          is_primary?: boolean;
          last_cost?: number;
          priority?: number;
          product_id?: string;
          supplier_id?: string;
          supplier_sku?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_suppliers_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_suppliers_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      product_units: {
        Row: {
          created_at: string;
          factor: number;
          is_base: boolean;
          product_id: string;
          sort_order: number;
          unit_name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          factor?: number;
          is_base?: boolean;
          product_id: string;
          sort_order?: number;
          unit_name: string;
        };
        Update: {
          created_at?: string;
          factor?: number;
          is_base?: boolean;
          product_id?: string;
          sort_order?: number;
          unit_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_units_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          attributes: NonNullable<Json>;
          barcode: string | null;
          branch_id: string | null;
          category_id: string | null;
          code: string | null;
          cost: number;
          created_at: string;
          custom_barcode: string | null;
          description: string | null;
          expiry_date: string | null;
          id: string;
          image_url: string | null;
          major_unit: string | null;
          model_no: string | null;
          name: string;
          pack_capacity: number;
          price: number;
          price_bulk: number;
          price_half: number;
          price_special: number;
          price_wholesale: number;
          reorder_level: number;
          reorder_qty: number;
          shelf: string | null;
          supplier: string | null;
          unit: string;
          updated_at: string;
          warehouse_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          attributes?: NonNullable<Json>;
          barcode?: string | null;
          branch_id?: string | null;
          category_id?: string | null;
          code?: string | null;
          cost?: number;
          created_at?: string;
          custom_barcode?: string | null;
          description?: string | null;
          expiry_date?: string | null;
          id?: string;
          image_url?: string | null;
          major_unit?: string | null;
          model_no?: string | null;
          name: string;
          pack_capacity?: number;
          price?: number;
          price_bulk?: number;
          price_half?: number;
          price_special?: number;
          price_wholesale?: number;
          reorder_level?: number;
          reorder_qty?: number;
          shelf?: string | null;
          supplier?: string | null;
          unit?: string;
          updated_at?: string;
          warehouse_id?: string | null;
        };
        Update: {
          attributes?: NonNullable<Json>;
          barcode?: string | null;
          branch_id?: string | null;
          category_id?: string | null;
          code?: string | null;
          cost?: number;
          created_at?: string;
          custom_barcode?: string | null;
          description?: string | null;
          expiry_date?: string | null;
          id?: string;
          image_url?: string | null;
          major_unit?: string | null;
          model_no?: string | null;
          name?: string;
          pack_capacity?: number;
          price?: number;
          price_bulk?: number;
          price_half?: number;
          price_special?: number;
          price_wholesale?: number;
          reorder_level?: number;
          reorder_qty?: number;
          shelf?: string | null;
          supplier?: string | null;
          unit?: string;
          updated_at?: string;
          warehouse_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "products_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          branch_id: string | null;
          created_at: string;
          full_name: string | null;
          id: string;
          sale_warehouse_preference: Json | null;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          branch_id?: string | null;
          created_at?: string;
          full_name?: string | null;
          id: string;
          sale_warehouse_preference?: Json | null;
          username: string;
        };
        Update: {
          branch_id?: string | null;
          created_at?: string;
          full_name?: string | null;
          id?: string;
          sale_warehouse_preference?: Json | null;
          username?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
        ];
      };
      projects: {
        Row: {
          code: string;
          created_at: string;
          end_date: string | null;
          id: string;
          is_active: boolean;
          name_ar: string;
          name_en: string;
          start_date: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          end_date?: string | null;
          id?: string;
          is_active?: boolean;
          name_ar: string;
          name_en: string;
          start_date?: string | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          end_date?: string | null;
          id?: string;
          is_active?: boolean;
          name_ar?: string;
          name_en?: string;
          start_date?: string | null;
        };
        Relationships: [];
      };
      purchase_invoices: {
        Row: {
          created_at: string;
          id: string;
          number: number;
          operation_id: string | null;
          supplier: string | null;
          total: number;
          user_id: string | null;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          number?: number;
          operation_id?: string | null;
          supplier?: string | null;
          total?: number;
          user_id?: string | null;
          warehouse_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          number?: number;
          operation_id?: string | null;
          supplier?: string | null;
          total?: number;
          user_id?: string | null;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_invoices_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_items: {
        Row: {
          cost: number;
          id: string;
          invoice_id: string;
          product_id: string;
          quantity: number;
        };
        ComputedFields: never;
        Insert: {
          cost?: number;
          id?: string;
          invoice_id: string;
          product_id: string;
          quantity: number;
        };
        Update: {
          cost?: number;
          id?: string;
          invoice_id?: string;
          product_id?: string;
          quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_items_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "purchase_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string;
          quantity: number;
          unit_cost: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          order_id: string;
          product_id: string;
          quantity: number;
          unit_cost: number;
        };
        Update: {
          id?: string;
          order_id?: string;
          product_id?: string;
          quantity?: number;
          unit_cost?: number;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_orders: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          notes: string | null;
          number: number;
          purchase_invoice_id: string | null;
          received_at: string | null;
          status: string;
          submitted_at: string | null;
          supplier_id: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          number?: number;
          purchase_invoice_id?: string | null;
          received_at?: string | null;
          status?: string;
          submitted_at?: string | null;
          supplier_id: string;
          warehouse_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          number?: number;
          purchase_invoice_id?: string | null;
          received_at?: string | null;
          status?: string;
          submitted_at?: string | null;
          supplier_id?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_orders_purchase_invoice_id_fkey";
            columns: ["purchase_invoice_id"];
            isOneToOne: false;
            referencedRelation: "purchase_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      quotation_items: {
        Row: {
          line_discount_yer: number;
          note: string | null;
          unit_name: string | null;
          id: string;
          price_tier: string;
          product_id: string;
          quantity: number;
          quotation_id: string;
          total_yer: number;
          unit_price_yer: number;
        };
        ComputedFields: never;
        Insert: {
          line_discount_yer?: number;
          note?: string | null;
          unit_name?: string | null;
          id?: string;
          price_tier?: string;
          product_id: string;
          quantity: number;
          quotation_id: string;
          total_yer?: number;
          unit_price_yer?: number;
        };
        Update: {
          line_discount_yer?: number;
          note?: string | null;
          unit_name?: string | null;
          id?: string;
          price_tier?: string;
          product_id?: string;
          quantity?: number;
          quotation_id?: string;
          total_yer?: number;
          unit_price_yer?: number;
        };
        Relationships: [
          {
            foreignKeyName: "quotation_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotation_items_quotation_id_fkey";
            columns: ["quotation_id"];
            isOneToOne: false;
            referencedRelation: "quotations";
            referencedColumns: ["id"];
          },
        ];
      };
      quotations: {
        Row: {
          converted_invoice_id: string | null;
          created_at: string;
          currency_code: string;
          customer_id: string | null;
          customer_name: string;
          discount_yer: number;
          exchange_rate_to_yer: number;
          id: string;
          notes: string;
          number: number;
          quotation_date: string | null;
          sales_rep_id: string | null;
          status: string;
          subtotal_yer: number;
          tax_yer: number;
          terms: string;
          total_yer: number;
          valid_until: string | null;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          converted_invoice_id?: string | null;
          created_at?: string;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string;
          discount_yer?: number;
          exchange_rate_to_yer?: number;
          id?: string;
          notes?: string;
          number?: number;
          quotation_date?: string | null;
          sales_rep_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          terms?: string;
          total_yer?: number;
          valid_until?: string | null;
          warehouse_id: string;
        };
        Update: {
          converted_invoice_id?: string | null;
          created_at?: string;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string;
          discount_yer?: number;
          exchange_rate_to_yer?: number;
          id?: string;
          notes?: string;
          number?: number;
          quotation_date?: string | null;
          sales_rep_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          terms?: string;
          total_yer?: number;
          valid_until?: string | null;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quotations_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotations_sales_rep_id_fkey";
            columns: ["sales_rep_id"];
            isOneToOne: false;
            referencedRelation: "sales_representatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotations_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      reconciliation_runs: {
        Row: {
          details: Json | null;
          discrepancies_count: number;
          id: string;
          run_at: string;
          run_by: string | null;
          scope: string;
          status: string;
          total_discrepancy_amount: number;
        };
        ComputedFields: never;
        Insert: {
          details?: Json | null;
          discrepancies_count?: number;
          id?: string;
          run_at?: string;
          run_by?: string | null;
          scope: string;
          status?: string;
          total_discrepancy_amount?: number;
        };
        Update: {
          details?: Json | null;
          discrepancies_count?: number;
          id?: string;
          run_at?: string;
          run_by?: string | null;
          scope?: string;
          status?: string;
          total_discrepancy_amount?: number;
        };
        Relationships: [];
      };
      recurring_journal_lines: {
        Row: {
          account_id: string;
          cost_center_id: string | null;
          created_at: string;
          credit_base: number;
          debit_base: number;
          description: string | null;
          id: string;
          line_no: number;
          party_id: string | null;
          party_type: string | null;
          project_id: string | null;
          recurring_journal_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          cost_center_id?: string | null;
          created_at?: string;
          credit_base?: number;
          debit_base?: number;
          description?: string | null;
          id?: string;
          line_no: number;
          party_id?: string | null;
          party_type?: string | null;
          project_id?: string | null;
          recurring_journal_id: string;
        };
        Update: {
          account_id?: string;
          cost_center_id?: string | null;
          created_at?: string;
          credit_base?: number;
          debit_base?: number;
          description?: string | null;
          id?: string;
          line_no?: number;
          party_id?: string | null;
          party_type?: string | null;
          project_id?: string | null;
          recurring_journal_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recurring_journal_lines_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recurring_journal_lines_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recurring_journal_lines_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
          {
            foreignKeyName: "recurring_journal_lines_cost_center_id_fkey";
            columns: ["cost_center_id"];
            isOneToOne: false;
            referencedRelation: "cost_centers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recurring_journal_lines_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recurring_journal_lines_recurring_journal_id_fkey";
            columns: ["recurring_journal_id"];
            isOneToOne: false;
            referencedRelation: "recurring_journals";
            referencedColumns: ["id"];
          },
        ];
      };
      recurring_journals: {
        Row: {
          created_at: string;
          created_by: string | null;
          currency_code: string;
          description: string | null;
          end_date: string | null;
          entry_type: string;
          exchange_rate: number;
          fiscal_period_id: string | null;
          fiscal_year_id: string | null;
          frequency: string;
          id: string;
          name: string;
          next_run_date: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          description?: string | null;
          end_date?: string | null;
          entry_type?: string;
          exchange_rate?: number;
          fiscal_period_id?: string | null;
          fiscal_year_id?: string | null;
          frequency: string;
          id?: string;
          name: string;
          next_run_date: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          description?: string | null;
          end_date?: string | null;
          entry_type?: string;
          exchange_rate?: number;
          fiscal_period_id?: string | null;
          fiscal_year_id?: string | null;
          frequency?: string;
          id?: string;
          name?: string;
          next_run_date?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recurring_journals_fiscal_period_id_fkey";
            columns: ["fiscal_period_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_periods";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recurring_journals_fiscal_year_id_fkey";
            columns: ["fiscal_year_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_years";
            referencedColumns: ["id"];
          },
        ];
      };
      reorder_requests: {
        Row: {
          branch_id: string | null;
          created_at: string;
          id: string;
          product_id: string;
          quantity: number;
          received_at: string | null;
          status: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          branch_id?: string | null;
          created_at?: string;
          id?: string;
          product_id: string;
          quantity: number;
          received_at?: string | null;
          status?: string;
          warehouse_id: string;
        };
        Update: {
          branch_id?: string | null;
          created_at?: string;
          id?: string;
          product_id?: string;
          quantity?: number;
          received_at?: string | null;
          status?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reorder_requests_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reorder_requests_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reorder_requests_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      rep_commissions: {
        Row: {
          commission_amount: number;
          created_at: string;
          created_by: string | null;
          id: string;
          notes: string | null;
          paid: boolean;
          paid_at: string | null;
          paid_by: string | null;
          period_month: string;
          rep_id: string;
          sale_invoice_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          commission_amount: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          paid?: boolean;
          paid_at?: string | null;
          paid_by?: string | null;
          period_month?: string;
          rep_id: string;
          sale_invoice_id?: string | null;
        };
        Update: {
          commission_amount?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          paid?: boolean;
          paid_at?: string | null;
          paid_by?: string | null;
          period_month?: string;
          rep_id?: string;
          sale_invoice_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "rep_commissions_rep_id_fkey";
            columns: ["rep_id"];
            isOneToOne: false;
            referencedRelation: "sales_representatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rep_commissions_sale_invoice_id_fkey";
            columns: ["sale_invoice_id"];
            isOneToOne: false;
            referencedRelation: "sales_invoices";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_defaults: {
        Row: {
          auto_add_on_scan: boolean;
          auto_print_receipt: boolean;
          created_at: string;
          default_currency_code: string;
          default_discount: number;
          default_payment_method: string;
          default_tax: number;
          default_tier: string;
          id: string;
          page_type: string;
          print_printer_type: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto_add_on_scan?: boolean;
          auto_print_receipt?: boolean;
          created_at?: string;
          default_currency_code?: string;
          default_discount?: number;
          default_payment_method?: string;
          default_tax?: number;
          default_tier?: string;
          id?: string;
          page_type?: string;
          print_printer_type?: string | null;
          updated_at?: string;
        };
        Update: {
          auto_add_on_scan?: boolean;
          auto_print_receipt?: boolean;
          created_at?: string;
          default_currency_code?: string;
          default_discount?: number;
          default_payment_method?: string;
          default_tax?: number;
          default_tier?: string;
          id?: string;
          page_type?: string;
          print_printer_type?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_defaults_default_currency_code_fkey";
            columns: ["default_currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      sales_invoices: {
        Row: {
          affects_drawer: boolean;
          backdate_reason: string | null;
          branch_id: string | null;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          customer_id: string | null;
          customer_name: string | null;
          discount_yer: number;
          display_number: string | null;
          document_date: string;
          due_date: string | null;
          exchange_rate_to_yer: number;
          id: string;
          idempotency_key: string | null;
          invoice_date: string | null;
          is_backdated: boolean;
          notes: string | null;
          number: number;
          operation_id: string | null;
          paid_amount: number;
          payment_method: string;
          posted_at: string | null;
          reference_no: string;
          sales_rep_id: string | null;
          sales_rep_name: string | null;
          status: string;
          subtotal_yer: number;
          tax_yer: number;
          total_yer: number;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          affects_drawer?: boolean;
          backdate_reason?: string | null;
          branch_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code: string;
          customer_id?: string | null;
          customer_name?: string | null;
          discount_yer?: number;
          display_number?: string | null;
          document_date?: string;
          due_date?: string | null;
          exchange_rate_to_yer: number;
          id?: string;
          idempotency_key?: string | null;
          invoice_date?: string | null;
          is_backdated?: boolean;
          notes?: string | null;
          number?: number;
          operation_id?: string | null;
          paid_amount?: number;
          payment_method?: string;
          posted_at?: string | null;
          reference_no?: string;
          sales_rep_id?: string | null;
          sales_rep_name?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          total_yer?: number;
          warehouse_id: string;
        };
        Update: {
          affects_drawer?: boolean;
          backdate_reason?: string | null;
          branch_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string | null;
          discount_yer?: number;
          display_number?: string | null;
          document_date?: string;
          due_date?: string | null;
          exchange_rate_to_yer?: number;
          id?: string;
          idempotency_key?: string | null;
          invoice_date?: string | null;
          is_backdated?: boolean;
          notes?: string | null;
          number?: number;
          operation_id?: string | null;
          paid_amount?: number;
          payment_method?: string;
          posted_at?: string | null;
          reference_no?: string;
          sales_rep_id?: string | null;
          sales_rep_name?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          total_yer?: number;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_invoices_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_invoices_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "sales_invoices_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_invoices_sales_rep_id_fkey";
            columns: ["sales_rep_id"];
            isOneToOne: false;
            referencedRelation: "sales_representatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_invoices_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_line_snapshots: {
        Row: { line_id: string; shelf: string | null; unit_cost: number };
        ComputedFields: never;
        Insert: { line_id: string; shelf?: string | null; unit_cost: number };
        Update: { line_id?: string; shelf?: string | null; unit_cost?: number };
        Relationships: [
          {
            foreignKeyName: "sale_line_snapshots_line_id_fkey";
            columns: ["line_id"];
            isOneToOne: true;
            referencedRelation: "sales_items";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_items: {
        Row: {
          conversion_factor: number | null;
          bonus_qty: number;
          id: string;
          invoice_id: string;
          line_discount_yer: number;
          line_tax_yer: number;
          note: string | null;
          price_tier: string;
          product_id: string;
          quantity: number;
          total_yer: number;
          unit_name: string | null;
          unit_price_yer: number;
          warehouse_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          conversion_factor?: number | null;
          bonus_qty?: number;
          id?: string;
          invoice_id: string;
          line_discount_yer?: number;
          line_tax_yer?: number;
          note?: string | null;
          price_tier?: string;
          product_id: string;
          quantity: number;
          total_yer: number;
          unit_name?: string | null;
          unit_price_yer: number;
          warehouse_id?: string | null;
        };
        Update: {
          conversion_factor?: number | null;
          bonus_qty?: number;
          id?: string;
          invoice_id?: string;
          line_discount_yer?: number;
          line_tax_yer?: number;
          note?: string | null;
          price_tier?: string;
          product_id?: string;
          quantity?: number;
          total_yer?: number;
          unit_name?: string | null;
          unit_price_yer?: number;
          warehouse_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_items_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "sales_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_items_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_order_items: {
        Row: {
          line_discount_yer: number;
          note: string | null;
          unit_name: string | null;
          id: string;
          order_id: string;
          price_tier: string;
          product_id: string;
          quantity: number;
          total_yer: number;
          unit_price_yer: number;
        };
        ComputedFields: never;
        Insert: {
          line_discount_yer?: number;
          note?: string | null;
          unit_name?: string | null;
          id?: string;
          order_id: string;
          price_tier?: string;
          product_id: string;
          quantity: number;
          total_yer?: number;
          unit_price_yer?: number;
        };
        Update: {
          line_discount_yer?: number;
          note?: string | null;
          unit_name?: string | null;
          id?: string;
          order_id?: string;
          price_tier?: string;
          product_id?: string;
          quantity?: number;
          total_yer?: number;
          unit_price_yer?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sales_order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "sales_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_orders: {
        Row: {
          converted_invoice_id: string | null;
          created_at: string;
          currency_code: string;
          customer_id: string | null;
          customer_name: string;
          delivery_date: string | null;
          discount_yer: number;
          exchange_rate_to_yer: number;
          id: string;
          notes: string;
          number: number;
          order_date: string | null;
          sales_rep_id: string | null;
          status: string;
          subtotal_yer: number;
          tax_yer: number;
          terms: string;
          total_yer: number;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          converted_invoice_id?: string | null;
          created_at?: string;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string;
          delivery_date?: string | null;
          discount_yer?: number;
          exchange_rate_to_yer?: number;
          id?: string;
          notes?: string;
          number?: number;
          order_date?: string | null;
          sales_rep_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          terms?: string;
          total_yer?: number;
          warehouse_id: string;
        };
        Update: {
          converted_invoice_id?: string | null;
          created_at?: string;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string;
          delivery_date?: string | null;
          discount_yer?: number;
          exchange_rate_to_yer?: number;
          id?: string;
          notes?: string;
          number?: number;
          order_date?: string | null;
          sales_rep_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          terms?: string;
          total_yer?: number;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_orders_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_orders_sales_rep_id_fkey";
            columns: ["sales_rep_id"];
            isOneToOne: false;
            referencedRelation: "sales_representatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_orders_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_representatives: {
        Row: {
          active: boolean;
          code: number;
          commission_rate: number;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code?: number;
          commission_rate?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: number;
          commission_rate?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      sales_return_items: {
        Row: {
          condition: string;
          disposition: string;
          id: string;
          original_invoice_id: string | null;
          original_line_id: string | null;
          price_tier: string;
          product_id: string;
          quantity: number;
          return_id: string;
          total_yer: number;
          unit_price_yer: number;
        };
        ComputedFields: never;
        Insert: {
          condition?: string;
          disposition?: string;
          id?: string;
          original_invoice_id?: string | null;
          original_line_id?: string | null;
          price_tier?: string;
          product_id: string;
          quantity: number;
          return_id: string;
          total_yer: number;
          unit_price_yer: number;
        };
        Update: {
          condition?: string;
          disposition?: string;
          id?: string;
          original_invoice_id?: string | null;
          original_line_id?: string | null;
          price_tier?: string;
          product_id?: string;
          quantity?: number;
          return_id?: string;
          total_yer?: number;
          unit_price_yer?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sales_return_items_original_invoice_id_fkey";
            columns: ["original_invoice_id"];
            isOneToOne: false;
            referencedRelation: "sales_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_return_items_original_line_id_fkey";
            columns: ["original_line_id"];
            isOneToOne: false;
            referencedRelation: "sales_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_return_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_return_items_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "sales_returns";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_returns: {
        Row: {
          affects_drawer: boolean;
          backdate_reason: string | null;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          customer_id: string | null;
          customer_name: string | null;
          discount_yer: number;
          display_number: string | null;
          document_date: string;
          due_date: string | null;
          exchange_rate_to_yer: number;
          id: string;
          invoice_date: string | null;
          invoice_id: string | null;
          is_backdated: boolean;
          notes: string | null;
          number: number;
          operation_id: string;
          paid_amount: number;
          payment_method: string;
          posted_at: string | null;
          reference_no: string;
          refund_kind: string;
          sales_rep_id: string | null;
          status: string;
          subtotal_yer: number;
          tax_yer: number;
          total_yer: number;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          affects_drawer?: boolean;
          backdate_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code: string;
          customer_id?: string | null;
          customer_name?: string | null;
          discount_yer?: number;
          display_number?: string | null;
          document_date?: string;
          due_date?: string | null;
          exchange_rate_to_yer: number;
          id?: string;
          invoice_date?: string | null;
          invoice_id?: string | null;
          is_backdated?: boolean;
          notes?: string | null;
          number?: number;
          operation_id: string;
          paid_amount?: number;
          payment_method?: string;
          posted_at?: string | null;
          reference_no?: string;
          refund_kind?: string;
          sales_rep_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          total_yer?: number;
          warehouse_id: string;
        };
        Update: {
          affects_drawer?: boolean;
          backdate_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          customer_id?: string | null;
          customer_name?: string | null;
          discount_yer?: number;
          display_number?: string | null;
          document_date?: string;
          due_date?: string | null;
          exchange_rate_to_yer?: number;
          id?: string;
          invoice_date?: string | null;
          invoice_id?: string | null;
          is_backdated?: boolean;
          notes?: string | null;
          number?: number;
          operation_id?: string;
          paid_amount?: number;
          payment_method?: string;
          posted_at?: string | null;
          reference_no?: string;
          refund_kind?: string;
          sales_rep_id?: string | null;
          status?: string;
          subtotal_yer?: number;
          tax_yer?: number;
          total_yer?: number;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_returns_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "sales_returns_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_returns_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "sales_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_returns_sales_rep_id_fkey";
            columns: ["sales_rep_id"];
            isOneToOne: false;
            referencedRelation: "sales_representatives";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_returns_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_settings: {
        Row: {
          apply_to_new_invoice: boolean;
          apply_to_quick_sales: boolean;
          auto_add_on_scan: boolean;
          created_at: string;
          default_currency_code: string | null;
          default_customer_id: string | null;
          default_payment_method: string | null;
          default_warehouse_id: string | null;
          id: string;
          is_currency_required: boolean;
          is_customer_required: boolean;
          is_payment_method_required: boolean;
          is_warehouse_required: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          apply_to_new_invoice?: boolean;
          apply_to_quick_sales?: boolean;
          auto_add_on_scan?: boolean;
          created_at?: string;
          default_currency_code?: string | null;
          default_customer_id?: string | null;
          default_payment_method?: string | null;
          default_warehouse_id?: string | null;
          id?: string;
          is_currency_required?: boolean;
          is_customer_required?: boolean;
          is_payment_method_required?: boolean;
          is_warehouse_required?: boolean;
          updated_at?: string;
        };
        Update: {
          apply_to_new_invoice?: boolean;
          apply_to_quick_sales?: boolean;
          auto_add_on_scan?: boolean;
          created_at?: string;
          default_currency_code?: string | null;
          default_customer_id?: string | null;
          default_payment_method?: string | null;
          default_warehouse_id?: string | null;
          id?: string;
          is_currency_required?: boolean;
          is_customer_required?: boolean;
          is_payment_method_required?: boolean;
          is_warehouse_required?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_settings_default_currency_code_fkey";
            columns: ["default_currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "sales_settings_default_customer_id_fkey";
            columns: ["default_customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_settings_default_warehouse_id_fkey";
            columns: ["default_warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      scanner_settings: {
        Row: {
          auto_execute: boolean;
          beep_on_scan: boolean;
          created_at: string;
          id: string;
          page_path: string;
          scanner_action: string;
          target_page: string | null;
          updated_at: string;
          vibrate_on_scan: boolean;
        };
        ComputedFields: never;
        Insert: {
          auto_execute?: boolean;
          beep_on_scan?: boolean;
          created_at?: string;
          id?: string;
          page_path: string;
          scanner_action?: string;
          target_page?: string | null;
          updated_at?: string;
          vibrate_on_scan?: boolean;
        };
        Update: {
          auto_execute?: boolean;
          beep_on_scan?: boolean;
          created_at?: string;
          id?: string;
          page_path?: string;
          scanner_action?: string;
          target_page?: string | null;
          updated_at?: string;
          vibrate_on_scan?: boolean;
        };
        Relationships: [];
      };
      share_settings: {
        Row: {
          auto_share: boolean;
          created_at: string;
          default_message: string | null;
          document_type: string;
          id: string;
          require_confirmation: boolean;
          share_methods: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto_share?: boolean;
          created_at?: string;
          default_message?: string | null;
          document_type?: string;
          id?: string;
          require_confirmation?: boolean;
          share_methods?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          auto_share?: boolean;
          created_at?: string;
          default_message?: string | null;
          document_type?: string;
          id?: string;
          require_confirmation?: boolean;
          share_methods?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
      shelf_stock: {
        Row: {
          product_id: string;
          quantity: number;
          shelf: string;
          updated_at: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          product_id: string;
          quantity?: number;
          shelf: string;
          updated_at?: string;
          warehouse_id: string;
        };
        Update: {
          product_id?: string;
          quantity?: number;
          shelf?: string;
          updated_at?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shelf_stock_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shelf_stock_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      stock: {
        Row: {
          branch_id: string | null;
          product_id: string;
          quantity: number;
          updated_at: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          branch_id?: string | null;
          product_id: string;
          quantity?: number;
          updated_at?: string;
          warehouse_id: string;
        };
        Update: {
          branch_id?: string | null;
          product_id?: string;
          quantity?: number;
          updated_at?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_minimums: {
        Row: {
          min_qty: number;
          product_id: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          min_qty?: number;
          product_id: string;
          warehouse_id: string;
        };
        Update: {
          min_qty?: number;
          product_id?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_minimums_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_minimums_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          branch_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          note: string | null;
          operation_id: string | null;
          product_id: string;
          quantity: number;
          user_id: string | null;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          branch_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          note?: string | null;
          operation_id?: string | null;
          product_id: string;
          quantity: number;
          user_id?: string | null;
          warehouse_id: string;
        };
        Update: {
          branch_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          operation_id?: string | null;
          product_id?: string;
          quantity?: number;
          user_id?: string | null;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_return_items: {
        Row: {
          id: string;
          product_id: string;
          quantity: number;
          supplier_return_id: string;
          unit_cost: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          product_id: string;
          quantity: number;
          supplier_return_id: string;
          unit_cost: number;
        };
        Update: {
          id?: string;
          product_id?: string;
          quantity?: number;
          supplier_return_id?: string;
          unit_cost?: number;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_return_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_return_items_supplier_return_id_fkey";
            columns: ["supplier_return_id"];
            isOneToOne: false;
            referencedRelation: "supplier_returns";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_returns: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          notes: string | null;
          number: number;
          return_id: string | null;
          status: string;
          supplier_id: string;
          total_cost: number;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          number?: number;
          return_id?: string | null;
          status?: string;
          supplier_id: string;
          total_cost?: number;
          warehouse_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          number?: number;
          return_id?: string | null;
          status?: string;
          supplier_id?: string;
          total_cost?: number;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_returns_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "sales_returns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_returns_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_returns_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          active: boolean;
          address: string;
          code: string | null;
          created_at: string;
          id: string;
          name: string;
          notes: string | null;
          phone: string;
          po_method: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          address?: string;
          code?: string | null;
          created_at?: string;
          id?: string;
          name: string;
          notes?: string | null;
          phone?: string;
          po_method?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          address?: string;
          code?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string | null;
          phone?: string;
          po_method?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      system_activity_log: {
        Row: {
          action: string;
          created_at: string;
          details: Json | null;
          entity_id: string | null;
          entity_type: string | null;
          id: string;
          user_id: string | null;
          username: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          created_at?: string;
          details?: Json | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          user_id?: string | null;
          username?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          details?: Json | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          user_id?: string | null;
          username?: string | null;
        };
        Relationships: [];
      };
      system_timezone: {
        Row: {
          auto_detect: boolean;
          created_at: string;
          date_format: string;
          id: number;
          time_format: string;
          timezone: string;
          updated_at: string;
          use_24h_format: boolean;
        };
        ComputedFields: never;
        Insert: {
          auto_detect?: boolean;
          created_at?: string;
          date_format?: string;
          id?: number;
          time_format?: string;
          timezone?: string;
          updated_at?: string;
          use_24h_format?: boolean;
        };
        Update: {
          auto_detect?: boolean;
          created_at?: string;
          date_format?: string;
          id?: number;
          time_format?: string;
          timezone?: string;
          updated_at?: string;
          use_24h_format?: boolean;
        };
        Relationships: [];
      };
      tax_codes: {
        Row: {
          account_id: string | null;
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name_ar: string;
          name_en: string;
          rate: number;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name_ar: string;
          name_en: string;
          rate: number;
          type: string;
        };
        Update: {
          account_id?: string | null;
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name_ar?: string;
          name_en?: string;
          rate?: number;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tax_codes_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tax_codes_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tax_codes_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
        ];
      };
      ui_theme_settings: {
        Row: {
          accent_color: string;
          compact_mode: boolean;
          created_at: string;
          feature_flags: NonNullable<Json>;
          font_family: string;
          font_size: string;
          id: string;
          language: string;
          max_discount_percent: number;
          notification_enabled: boolean;
          notification_importance: string;
          notification_sound: boolean;
          notification_vibrate: boolean;
          primary_color: string;
          rtl_layout: boolean;
          secondary_color: string;
          show_animations: boolean;
          show_avatars: boolean;
          start_screen_path: string;
          theme_mode: string;
          updated_at: string;
          user_id: string | null;
          visible_columns: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          accent_color?: string;
          compact_mode?: boolean;
          created_at?: string;
          feature_flags?: NonNullable<Json>;
          font_family?: string;
          font_size?: string;
          id?: string;
          language?: string;
          max_discount_percent?: number;
          notification_enabled?: boolean;
          notification_importance?: string;
          notification_sound?: boolean;
          notification_vibrate?: boolean;
          primary_color?: string;
          rtl_layout?: boolean;
          secondary_color?: string;
          show_animations?: boolean;
          show_avatars?: boolean;
          start_screen_path?: string;
          theme_mode?: string;
          updated_at?: string;
          user_id?: string | null;
          visible_columns?: NonNullable<Json>;
        };
        Update: {
          accent_color?: string;
          compact_mode?: boolean;
          created_at?: string;
          feature_flags?: NonNullable<Json>;
          font_family?: string;
          font_size?: string;
          id?: string;
          language?: string;
          max_discount_percent?: number;
          notification_enabled?: boolean;
          notification_importance?: string;
          notification_sound?: boolean;
          notification_vibrate?: boolean;
          primary_color?: string;
          rtl_layout?: boolean;
          secondary_color?: string;
          show_animations?: boolean;
          show_avatars?: boolean;
          start_screen_path?: string;
          theme_mode?: string;
          updated_at?: string;
          user_id?: string | null;
          visible_columns?: NonNullable<Json>;
        };
        Relationships: [];
      };
      units: {
        Row: {
          created_at: string;
          factor: number;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          factor?: number;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          factor?: number;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      vat_returns: {
        Row: {
          created_at: string;
          filed_at: string | null;
          filed_by: string | null;
          fiscal_period_id: string;
          fiscal_year_id: string;
          id: string;
          input_tax: number;
          net_tax_due: number;
          output_tax: number;
          period_from: string;
          period_to: string;
          purchases_vatable: number;
          sales_exempt: number;
          sales_vatable: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          filed_at?: string | null;
          filed_by?: string | null;
          fiscal_period_id: string;
          fiscal_year_id: string;
          id?: string;
          input_tax?: number;
          net_tax_due?: number;
          output_tax?: number;
          period_from: string;
          period_to: string;
          purchases_vatable?: number;
          sales_exempt?: number;
          sales_vatable?: number;
          status?: string;
        };
        Update: {
          created_at?: string;
          filed_at?: string | null;
          filed_by?: string | null;
          fiscal_period_id?: string;
          fiscal_year_id?: string;
          id?: string;
          input_tax?: number;
          net_tax_due?: number;
          output_tax?: number;
          period_from?: string;
          period_to?: string;
          purchases_vatable?: number;
          sales_exempt?: number;
          sales_vatable?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vat_returns_fiscal_period_id_fkey";
            columns: ["fiscal_period_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_periods";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vat_returns_fiscal_year_id_fkey";
            columns: ["fiscal_year_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_years";
            referencedColumns: ["id"];
          },
        ];
      };
      vouchers: {
        Row: {
          affects_drawer: boolean;
          amount: number;
          backdate_reason: string | null;
          category: string;
          created_at: string;
          created_by: string | null;
          currency_code: string;
          customer_id: string | null;
          display_number: string | null;
          document_date: string;
          exchange_rate_to_yer: number;
          id: string;
          idempotency_key: string | null;
          is_backdated: boolean;
          kind: string;
          notes: string | null;
          number: number;
          operation_id: string | null;
          payee: string | null;
          payment_method: string;
          posted_at: string | null;
          reference_no: string | null;
          status: string;
          supplier_id: string | null;
          wallet_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          affects_drawer?: boolean;
          amount: number;
          backdate_reason?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          currency_code: string;
          customer_id?: string | null;
          display_number?: string | null;
          document_date?: string;
          exchange_rate_to_yer: number;
          id?: string;
          idempotency_key?: string | null;
          is_backdated?: boolean;
          kind: string;
          notes?: string | null;
          number?: number;
          operation_id?: string | null;
          payee?: string | null;
          payment_method?: string;
          posted_at?: string | null;
          reference_no?: string | null;
          status?: string;
          supplier_id?: string | null;
          wallet_id?: string | null;
        };
        Update: {
          affects_drawer?: boolean;
          amount?: number;
          backdate_reason?: string | null;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          currency_code?: string;
          customer_id?: string | null;
          display_number?: string | null;
          document_date?: string;
          exchange_rate_to_yer?: number;
          id?: string;
          idempotency_key?: string | null;
          is_backdated?: boolean;
          kind?: string;
          notes?: string | null;
          number?: number;
          operation_id?: string | null;
          payee?: string | null;
          payment_method?: string;
          posted_at?: string | null;
          reference_no?: string | null;
          status?: string;
          supplier_id?: string | null;
          wallet_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "vouchers_currency_code_fkey";
            columns: ["currency_code"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "vouchers_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vouchers_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vouchers_wallet_id_fkey";
            columns: ["wallet_id"];
            isOneToOne: false;
            referencedRelation: "wallets_";
            referencedColumns: ["id"];
          },
        ];
      };
      wallets_: {
        Row: {
          account_id: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
        };
        Update: {
          account_id?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wallets__account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      warehouses: {
        Row: {
          branch_id: string | null;
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          branch_id?: string | null;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          branch_id?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "warehouses_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      trial_balances: {
        Row: {
          account_type: string | null;
          balance: number | null;
          code: string | null;
          date: string | null;
          id: string | null;
          name_ar: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      v_budget_vs_actual: {
        Row: {
          account_id: string | null;
          actual_amount: number | null;
          budget_amount: number | null;
          code: string | null;
          fiscal_year_id: string | null;
          name_ar: string | null;
          period_number: number | null;
          variance: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "budgets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "budgets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "trial_balances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "budgets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "v_trial_balance";
            referencedColumns: ["account_id"];
          },
          {
            foreignKeyName: "budgets_fiscal_year_id_fkey";
            columns: ["fiscal_year_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_years";
            referencedColumns: ["id"];
          },
        ];
      };
      v_trial_balance: {
        Row: {
          account_id: string | null;
          account_type: string | null;
          code: string | null;
          name_ar: string | null;
          net_balance: number | null;
          total_credit: number | null;
          total_debit: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      wallets_with_balance: {
        Row: {
          account_code: string | null;
          account_id: string | null;
          account_name: string | null;
          created_at: string | null;
          current_balance: number | null;
          id: string | null;
          is_active: boolean | null;
          name: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "wallets__account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      save_service_type: {
        Args: {
          _id: string | null;
          _name: string;
          _category: string | null;
          _default_price: number;
          _material_policy: string;
          _active: boolean;
        };
        Returns: string;
      };
      service_wallet_options: {
        Args: Record<PropertyKey, never>;
        Returns: { id: string; name: string }[];
      };
      save_service_order: {
        Args: {
          _id: string;
          _operation_id: string;
          _expected_revision: number;
          _order: Json;
          _materials: Json;
        };
        Returns: string;
      };
      list_service_orders: { Args: { _filters: Json; _page?: number }; Returns: Json };

      add_home_shortcut: {
        Args: {
          _icon: string;
          _is_visible: boolean;
          _label: string;
          _page_path: string;
          _sort_order: number;
        };
        Returns: string;
      };
      admin_purge: {
        Args: { _scope: string; _warehouse?: string };
        Returns: undefined;
      };
      archive_customer: { Args: { _id: string }; Returns: undefined };
      archive_supplier: { Args: { _id: string }; Returns: undefined };
      auto_journal: {
        Args: {
          _date: string;
          _desc: string;
          _lines: Json;
          _num: string;
          _sid: string;
          _source: string;
          _type: string;
        };
        Returns: undefined;
      };
      backup_allowed_tables: {
        Args: Record<PropertyKey, never>;
        Returns: {
          allowed: boolean;
          created_at: string;
          table_name: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "backup_allowed_tables";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      backup_create_if_allowed: {
        Args: {
          _allowed_tables: string[];
          _data: Json;
          _size_bytes: number;
          _user_id: string;
        };
        Returns: string;
      };
      calculate_rep_commission: {
        Args: { _rep_id: string; _sale_invoice_id: string };
        Returns: string;
      };
      can_manage_stock: { Args: { _user_id: string }; Returns: boolean };
      close_cash_shift: {
        Args: { _counts: Json; _id: string; _notes?: string };
        Returns: undefined;
      };
      close_daily_cash: {
        Args: { _business_date: string; _counts: Json; _notes?: string };
        Returns: undefined;
      };
      close_daily_cash_offline: {
        Args: {
          _business_date: string;
          _counts: Json;
          _notes?: string;
          _operation_id: string;
        };
        Returns: undefined;
      };
      copy_user_ui_settings: {
        Args: { _from_user: string; _to_user: string };
        Returns: undefined;
      };
      create_wallet_settlement: {
        Args: {
          p_amount: number;
          p_description?: string;
          p_direction: string;
          p_wallet_id: string;
        };
        Returns: string;
      };
      delete_general_expense: { Args: { _id: string }; Returns: undefined };
      delete_sales_representative: { Args: { _id: string }; Returns: undefined };
      ean13: { Args: { _d12: string }; Returns: string };
      employee_can: {
        Args: { _key: string; _kind: string; _user_id: string };
        Returns: boolean;
      };
      ensure_fiscal_period: { Args: { _date: string }; Returns: undefined };
      generate_purchase_orders: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_balances_at_date: {
        Args: { p_date: string };
        Returns: {
          account_type: string;
          balance: number;
          code: string;
          id: string;
          name_ar: string;
        }[];
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_offline_rpc_allowed: { Args: { _rpc_name: string }; Returns: boolean };
      journal_unit_cost: {
        Args: { _product: string; _unit: string };
        Returns: number;
      };
      lock_stock_for_update: {
        Args: { _product: string; _warehouse: string };
        Returns: undefined;
      };
      log_system_activity: {
        Args: {
          _action: string;
          _details?: Json;
          _entity_id?: string;
          _entity_type?: string;
        };
        Returns: undefined;
      };
      next_customer_code: { Args: Record<PropertyKey, never>; Returns: string };
      next_document_number: {
        Args: {
          _document_type: string;
          _manual_number?: string;
          _period_date?: string;
        };
        Returns: string;
      };
      next_supplier_code: { Args: Record<PropertyKey, never>; Returns: string };
      open_cash_shift: { Args: { _opening?: Json }; Returns: string };
      pay_rep_commission: {
        Args: { _commission_id: string; _payment_method: string };
        Returns: undefined;
      };
      post_purchase: {
        Args: { _items: Json; _supplier: string; _warehouse: string };
        Returns: string;
      };
      post_purchase_offline: {
        Args: {
          _items: Json;
          _operation_id: string;
          _supplier: string;
          _warehouse: string;
        };
        Returns: string;
      };
      post_return: {
        Args: {
          _currency_code: string;
          _customer_id: string;
          _customer_name: string;
          _invoice_id: string;
          _items: Json;
          _notes: string;
          _operation_id: string;
          _payment_method: string;
          _rate_to_yer: number;
          _refund_kind: string;
          _warehouse: string;
        };
        Returns: string;
      };
      post_return_offline: {
        Args: {
          _currency_code: string;
          _customer_id: string;
          _customer_name: string;
          _invoice_id: string;
          _items: Json;
          _notes: string;
          _operation_id: string;
          _payment_method: string;
          _rate_to_yer: number;
          _refund_kind: string;
          _warehouse: string;
        };
        Returns: string;
      };
      post_sale: { Args: { _id: string }; Returns: undefined };
      post_sale_offline: {
        Args: { _id: string; _operation_id: string };
        Returns: undefined;
      };
      post_sale_with_payments: {
        Args: {
          _id: string;
          _operation_id?: string | null;
          _payments: Json;
        };
        Returns: undefined;
      };
      post_voucher: { Args: { _id: string }; Returns: undefined };
      post_voucher_offline: {
        Args: { _id: string; _operation_id?: string };
        Returns: undefined;
      };
      receive_purchase_order: { Args: { _id: string }; Returns: string };
      receive_reorder: { Args: { _id: string }; Returns: undefined };
      reconcile_customer_balances: {
        Args: Record<PropertyKey, never>;
        Returns: {
          computed_balance: number;
          customer_id: string;
          customer_name: string;
          discrepancy: number;
          stored_balance: number;
        }[];
      };
      reconcile_stock_balances: {
        Args: { p_warehouse?: string | null };
        Returns: {
          computed_quantity: number;
          discrepancy: number;
          product_id: string;
          product_name: string;
          stored_quantity: number;
          warehouse_id: string;
        }[];
      };
      reconcile_wallet_daily: {
        Args: {
          p_actual: number;
          p_business_date?: string;
          p_wallet_id: string;
        };
        Returns: string | null;
      };
      record_general_expense: {
        Args: {
          _amount: number;
          _category: string;
          _currency_code: string;
          _description: string;
          _expense_date: string;
          _expense_type: string;
          _payment_method: string;
          _rate_to_yer: number;
        };
        Returns: string;
      };
      record_general_expense_offline: {
        Args: {
          _amount: number;
          _category: string;
          _currency_code: string;
          _description: string;
          _expense_date: string;
          _expense_type: string;
          _operation_id: string;
          _payment_method: string;
          _rate_to_yer: number;
        };
        Returns: string;
      };
      refresh_payment_plan_statuses: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      remove_home_shortcut: { Args: { _id: string }; Returns: undefined };
      restore_customer: { Args: { _id: string }; Returns: undefined };
      run_reconciliation: {
        Args: { p_scope?: string };
        Returns: string;
      };
      save_barcode_label_settings: {
        Args: {
          _custom_price: number | null;
          _label_height_mm: number;
          _label_width_mm: number;
          _labels_per_page: number;
          _phone?: string | null;
          _price_category: string | null;
          _price_source: string;
          _printer_type: string | null;
          _product_name_field: string;
          _shop_name: string;
          _show_barcode_image: boolean;
          _show_logo: boolean;
          _show_qr_code: boolean;
          _title: string;
        };
        Returns: undefined;
      };
      save_catalog_setting_offline: {
        Args: {
          _id: string;
          _operation_id: string;
          _record: Json;
          _table: string;
        };
        Returns: string;
      };
      save_customer: {
        Args: {
          _address: string;
          _code?: string;
          _credit_limit_yer: number;
          _customer_type: string;
          _id: string;
          _inactive_alert_enabled: boolean;
          _name: string;
          _phone: string;
          _secondary_phone: string;
        };
        Returns: string;
      };
      save_customer_offline: {
        Args: {
          _address: string;
          _code: string;
          _credit_limit_yer: number;
          _customer_type: string;
          _id: string;
          _inactive_alert_enabled: boolean;
          _name: string;
          _operation_id: string;
          _phone: string;
          _secondary_phone: string;
        };
        Returns: string;
      };
      save_payment_plan: {
        Args: {
          _customer_id: string;
          _due_date: string;
          _id: string;
          _installments_count: number;
          _total_amount_yer: number;
        };
        Returns: {
          created_at: string;
          created_by: string | null;
          customer_id: string;
          due_date: string;
          id: string;
          installments_count: number;
          status: string;
          total_amount_yer: number;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "customer_payment_plans";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      save_price_category: {
        Args: {
          _active: boolean;
          _description: string;
          _id: string;
          _multiplier: number;
          _name: string;
        };
        Returns: string;
      };
      save_print_settings: {
        Args: {
          _accent_color: string;
          _copies: number;
          _document_type: string;
          _font_family: string;
          _font_size: number;
          _footer_text: string;
          _margin_bottom: number;
          _margin_left: number;
          _margin_right: number;
          _margin_top: number;
          _marketing_mode?: string;
          _orientation: string;
          _paper_size: string;
          _primary_color: string;
          _printer_type: string;
          _secondary_color: string;
          _show_barcode: boolean;
          _show_cashier_name?: boolean;
          _show_customer_balance?: boolean;
          _show_customer_info: boolean;
          _show_date_time: boolean;
          _show_discount: boolean;
          _show_footer: boolean;
          _show_items_table: boolean;
          _show_logo: boolean;
          _show_payment_method: boolean;
          _show_qr_code: boolean;
          _show_shop_address: boolean;
          _show_shop_name: boolean;
          _show_shop_phone: boolean;
          _show_tasqit?: boolean;
          _show_tax: boolean;
          _show_totals: boolean;
        };
        Returns: undefined;
      };
      save_print_settings_base: {
        Args: {
          _accent_color: string;
          _copies: number;
          _document_type: string;
          _font_family: string;
          _font_size: number;
          _footer_text: string;
          _margin_bottom: number;
          _margin_left: number;
          _margin_right: number;
          _margin_top: number;
          _orientation: string;
          _paper_size: string;
          _primary_color: string;
          _printer_type: string;
          _secondary_color: string;
          _show_barcode: boolean;
          _show_customer_info: boolean;
          _show_date_time: boolean;
          _show_discount: boolean;
          _show_footer: boolean;
          _show_items_table: boolean;
          _show_logo: boolean;
          _show_payment_method: boolean;
          _show_qr_code: boolean;
          _show_shop_address: boolean;
          _show_shop_name: boolean;
          _show_shop_phone: boolean;
          _show_tax: boolean;
          _show_totals: boolean;
        };
        Returns: undefined;
      };
      save_product_attributes: {
        Args: { _attributes: Json; _product: string };
        Returns: undefined;
      };
      save_product_offline: {
        Args: {
          _attributes: Json;
          _balances: Json;
          _id: string;
          _operation_id: string;
          _product: Json;
        };
        Returns: string;
      };
      save_product_opening_balances: {
        Args: { _balances: Json; _product: string };
        Returns: undefined;
      };
      save_product_opening_balances_offline: {
        Args: { _balances: Json; _operation_id: string; _product: string };
        Returns: undefined;
      };
      save_product_supplier: {
        Args: {
          _is_primary: boolean;
          _last_cost: number;
          _product_id: string;
          _supplier_id: string;
          _supplier_sku: string;
        };
        Returns: undefined;
      };
      save_product_supplier_offline: {
        Args: {
          _is_primary: boolean;
          _last_cost: number;
          _operation_id: string;
          _product_id: string;
          _supplier_id: string;
          _supplier_sku: string;
        };
        Returns: undefined;
      };
      save_product_suppliers: {
        Args: { _items: Json; _product: string };
        Returns: undefined;
      };
      save_product_suppliers_offline: {
        Args: { _items: Json; _operation_id: string; _product: string };
        Returns: undefined;
      };
      save_product_units: {
        Args: { _product: string; _units: Json };
        Returns: undefined;
      };
      save_product_units_offline: {
        Args: { _operation_id: string; _product: string; _units: Json };
        Returns: undefined;
      };
      save_purchase_order_draft: {
        Args: {
          _id: string;
          _items: Json;
          _notes: string;
          _supplier_id: string;
          _warehouse: string;
        };
        Returns: string;
      };
      save_purchase_order_draft_offline: {
        Args: {
          _id: string;
          _items: Json;
          _notes: string;
          _supplier_id: string;
          _warehouse: string;
        };
        Returns: string;
      };
      save_reorder_limits: { Args: { _items: Json }; Returns: number };
      save_sale_draft: {
        Args: {
          _affects_drawer: boolean;
          _backdate_reason?: string;
          _currency_code: string;
          _customer_id: string;
          _customer_name: string;
          _discount_yer: number;
          _document_date?: string;
          _due_date?: string | null;
          _id: string;
          _is_backdated?: boolean;
          _items: Json;
          _manual_number?: string;
          _notes: string;
          _paid_amount: number;
          _payment_method: string;
          _rate_to_yer: number;
          _reference_no?: string | null;
          _sales_rep_id?: string | null;
          _sales_rep_name?: string | null;
          _tax_yer: number;
          _warehouse: string;
        };
        Returns: string;
      };
      save_sale_draft_base: {
        Args: {
          _affects_drawer: boolean;
          _currency_code: string;
          _customer_id: string;
          _customer_name: string;
          _discount_yer: number;
          _id: string;
          _items: Json;
          _notes: string;
          _paid_amount: number;
          _payment_method: string;
          _rate_to_yer: number;
          _tax_yer: number;
          _warehouse: string;
        };
        Returns: string;
      };
      save_sale_draft_offline: {
        Args: {
          _affects_drawer: boolean;
          _backdate_reason?: string;
          _currency_code: string;
          _customer_id: string;
          _customer_name: string;
          _discount_yer: number;
          _document_date?: string;
          _due_date?: string | null;
          _id: string;
          _is_backdated?: boolean;
          _items: Json;
          _manual_number?: string;
          _notes: string;
          _paid_amount: number;
          _payment_method: string;
          _rate_to_yer: number;
          _reference_no?: string | null;
          _sales_rep_id?: string | null;
          _sales_rep_name?: string | null;
          _tax_yer: number;
          _warehouse: string;
        };
        Returns: string;
      };
      save_sales_defaults: {
        Args: {
          _auto_add_on_scan?: boolean;
          _auto_print_receipt: boolean;
          _default_currency_code: string;
          _default_discount: number;
          _default_payment_method: string;
          _default_tax: number;
          _default_tier: string;
          _page_type: string;
          _print_printer_type: string;
        };
        Returns: undefined;
      };
      save_sales_representative: {
        Args: {
          _active: boolean;
          _commission_rate: number;
          _id: string;
          _name: string;
          _phone: string;
        };
        Returns: string;
      };
      save_scanner_settings: {
        Args: {
          _auto_execute: boolean;
          _beep_on_scan: boolean;
          _page_path: string;
          _scanner_action: string;
          _target_page: string;
          _vibrate_on_scan: boolean;
        };
        Returns: undefined;
      };
      dashboard_receipt_collections: {
        Args: { _from: string; _to: string };
        Returns: number | null;
      };
      loyalty_balance: { Args: { _customer_id: string }; Returns: number };
      set_loyalty_draft_reward: {
        Args: { _invoice_id: string; _reward_id: string };
        Returns: undefined;
      };
      save_companion_sales_document: {
        Args: { _kind: string; _id: string; _header: Json; _items: Json };
        Returns: { id: string; number: number }[];
      };
      convert_companion_sales_document: {
        Args: { _kind: string; _id: string };
        Returns: { id: string; number: number }[];
      };
      save_customer_notification_settings: {
        Args: { _channels: Json };
        Returns: undefined;
      };
      save_share_settings: {
        Args: {
          _auto_share: boolean;
          _default_message: string;
          _document_type: string;
          _require_confirmation: boolean;
          _share_methods: Json;
        };
        Returns: undefined;
      };
      save_supplier: {
        Args: {
          _address: string;
          _code?: string;
          _id: string;
          _name: string;
          _notes: string;
          _phone: string;
        };
        Returns: string;
      };
      save_supplier_offline: {
        Args: {
          _address: string;
          _code?: string;
          _id: string;
          _name: string;
          _notes: string;
          _operation_id: string;
          _phone: string;
        };
        Returns: string;
      };
      save_system_timezone: {
        Args: {
          _auto_detect: boolean;
          _date_format: string;
          _time_format: string;
          _timezone: string;
          _use_24h_format: boolean;
        };
        Returns: undefined;
      };
      save_ui_theme_settings: {
        Args: {
          _accent_color: string;
          _compact_mode: boolean;
          _feature_flags?: Json;
          _font_family: string;
          _font_size: string;
          _language: string;
          _max_discount_percent?: number;
          _notification_enabled: boolean;
          _notification_importance: string;
          _notification_sound: boolean;
          _notification_vibrate: boolean;
          _primary_color: string;
          _rtl_layout: boolean;
          _secondary_color: string;
          _show_animations: boolean;
          _show_avatars: boolean;
          _start_screen_path?: string;
          _theme_mode: string;
          _visible_columns?: Json;
        };
        Returns: undefined;
      };
      save_voucher_draft: {
        Args: {
          _affects_drawer: boolean;
          _amount: number;
          _category: string;
          _currency_code: string;
          _customer_id: string;
          _id: string;
          _kind: string;
          _notes: string;
          _payee: string;
          _payment_method: string;
          _rate_to_yer: number;
        };
        Returns: string;
      };
      save_voucher_draft_offline: {
        Args: {
          _affects_drawer: boolean;
          _amount: number;
          _category: string;
          _currency_code: string;
          _customer_id: string;
          _id: string;
          _kind: string;
          _notes: string;
          _operation_id: string;
          _payee: string;
          _payment_method: string;
          _rate_to_yer: number;
        };
        Returns: string;
      };
      set_initial_stocks: {
        Args: { _balances: Json; _product: string };
        Returns: undefined;
      };
      set_product_free_price: {
        Args: {
          _free_price: number;
          _price_category_id: string;
          _product_id: string;
        };
        Returns: undefined;
      };
      set_stock: {
        Args: {
          _kind?: string;
          _operation_id?: string;
          _product: string;
          _qty: number;
          _warehouse: string;
        };
        Returns: undefined;
      };
      set_stock_batch_offline: {
        Args: {
          _items: Json;
          _kind: string;
          _operation_id: string;
          _warehouse: string;
        };
        Returns: undefined;
      };
      set_stock_offline: {
        Args: {
          _kind?: string;
          _operation_id: string;
          _product: string;
          _qty: number;
          _warehouse: string;
        };
        Returns: undefined;
      };
      set_supplier_order_method: {
        Args: { _id: string; _method: string };
        Returns: undefined;
      };
      submit_purchase_order: { Args: { _id: string }; Returns: undefined };
      sync_default_product_units: {
        Args: { _product: string };
        Returns: undefined;
      };
      transfer_shelf_stock: {
        Args: {
          _from_shelf: string;
          _from_wh: string;
          _product: string;
          _qty: number;
          _to_shelf: string;
          _to_wh: string;
        };
        Returns: undefined;
      };
      transfer_shelf_stock_offline: {
        Args: {
          _from_shelf?: string;
          _from_wh: string;
          _operation_id: string;
          _product: string;
          _qty: number;
          _to_shelf?: string;
          _to_wh: string;
        };
        Returns: undefined;
      };
      transfer_stock: {
        Args: { _from: string; _product: string; _qty: number; _to: string };
        Returns: undefined;
      };
      update_home_shortcut: {
        Args: {
          _icon: string;
          _id: string;
          _is_visible: boolean;
          _label: string;
          _sort_order: number;
        };
        Returns: undefined;
      };
      update_payment_plan_status: {
        Args: { _id: string; _status: string };
        Returns: {
          created_at: string;
          created_by: string | null;
          customer_id: string;
          due_date: string;
          id: string;
          installments_count: number;
          status: string;
          total_amount_yer: number;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "customer_payment_plans";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      upload_product_image_offline: {
        Args: {
          _image_data_url: string;
          _operation_id: string;
          _product_id: string;
        };
        Returns: undefined;
      };
      visible_products: { Args: Record<PropertyKey, never>; Returns: Json[] };
    };
    Enums: {
      app_role: "admin" | "storekeeper" | "cashier";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "storekeeper", "cashier"],
    },
  },
} as const;
