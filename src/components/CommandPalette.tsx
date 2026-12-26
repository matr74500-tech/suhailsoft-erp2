import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { FileRouteTypes } from "@/routeTree.gen";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { ShoppingCart, Truck, Wallet, Plus, Sparkles } from "lucide-react";
import { APP_NAV as NAV } from "@/components/app-navigation";
import { useAuth } from "@/lib/use-auth";
import { pageForPath } from "@/lib/permissions";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { canPage, canAction } = useAuth();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const runCommand = (command: () => void) => {
    setOpen(false);
    command();
  };

  const allowedNav = useMemo(() => {
    return NAV.filter((item) => canPage(pageForPath(item.to)));
  }, [canPage]);

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <Command className="rounded-xl border shadow-2xl" dir="rtl">
        <CommandInput placeholder="ابحث عن شاشة، إجراء، أو أمر سريع (اكتب أو اختر)…" />
        <CommandList className="max-h-[360px]">
          <CommandEmpty>لم يتم العثور على نتائج مطابقة.</CommandEmpty>

          <CommandGroup heading="إجراءات سريعة">
            {canAction("sales.create") && (
              <CommandItem
                onSelect={() =>
                  runCommand(
                    () =>
                      void navigate({
                        to: "/sales/pos" as unknown as FileRouteTypes["to"],
                      }),
                  )
                }
                className="gap-2 text-xs font-medium cursor-pointer"
              >
                <ShoppingCart className="size-4 text-primary" />
                <span>فتح نقطة البيع السريعة (POS)</span>
              </CommandItem>
            )}
            {canAction("sales.create") && (
              <CommandItem
                onSelect={() =>
                  runCommand(
                    () =>
                      void navigate({
                        to: "/sales/invoice" as unknown as FileRouteTypes["to"],
                      }),
                  )
                }
                className="gap-2 text-xs font-medium cursor-pointer"
              >
                <Plus className="size-4 text-success" />
                <span>إنشاء فاتورة مبيعات جديدة</span>
              </CommandItem>
            )}
            {canAction("purchases.post") && (
              <CommandItem
                onSelect={() =>
                  runCommand(
                    () =>
                      void navigate({
                        to: "/purchases" as unknown as FileRouteTypes["to"],
                      }),
                  )
                }
                className="gap-2 text-xs font-medium cursor-pointer"
              >
                <Truck className="size-4 text-info" />
                <span>إدخال فاتورة مشتريات جديدة</span>
              </CommandItem>
            )}
            {canAction("cash.manage") && (
              <CommandItem
                onSelect={() =>
                  runCommand(
                    () =>
                      void navigate({
                        to: "/cash" as unknown as FileRouteTypes["to"],
                      }),
                  )
                }
                className="gap-2 text-xs font-medium cursor-pointer"
              >
                <Wallet className="size-4 text-warning" />
                <span>إدارة الصندوق والإقفال اليومي</span>
              </CommandItem>
            )}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="شاشات وأقسام النظام">
            {allowedNav.map((item) => {
              const ItemIcon = item.icon || Sparkles;
              return (
                <CommandItem
                  key={item.to}
                  onSelect={() =>
                    runCommand(
                      () =>
                        void navigate({
                          to: item.to as unknown as FileRouteTypes["to"],
                        }),
                    )
                  }
                  className="gap-2.5 text-xs font-medium cursor-pointer"
                >
                  <ItemIcon className="size-4 text-muted-foreground" />
                  <span>{item.label}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
