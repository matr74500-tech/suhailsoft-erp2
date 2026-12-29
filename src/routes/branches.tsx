/**
 * branches.tsx
 * صفحة إدارة الفروع المتعددة.
 * المسار: /branches
 *
 * تتيح إضافة وتعديل وتفعيل/تعطيل الفروع في النظام.
 */

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Building2, Plus, RefreshCw, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  createBranch,
  updateBranch,
  deleteBranch,
  fetchBranches,
  fetchActiveBranchesCount,
  type Branch,
  DEFAULT_BRANCH_ID,
} from "@/lib/branches";
import { toast } from "sonner";

export const Route = createFileRoute("/branches")({
  head: () => ({
    meta: [
      {
        title: "إدارة الفروع | نظام المخزون الذكي",
      },
      {
        name: "description",
        content:
          "إدارة فروع العمل المتعددة: إضافة وتعديل وتفعيل/تعطيل الفروع مع عزل البيانات بين الفروع.",
      },
      { property: "og:title", content: "إدارة الفروع | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "إدارة فروع العمل المتعددة في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BranchesPage,
});

function BranchesPage() {
  const { canPage } = useAuth();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    code: "",
    address: "",
    phone: "",
    is_active: true,
  });

  const canManageBranches = canPage("branches");

  const loadBranches = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchBranches();
      setBranches(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canManageBranches) return;
    void loadBranches();
    const handleOnline = () => void loadBranches();
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [loadBranches, canManageBranches]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.code) {
      toast.error("الاسم والرمز مطلوبان");
      return;
    }
    setSaving(true);
    try {
      const result = await createBranch({
        name: formData.name,
        code: formData.code,
        address: formData.address || undefined,
        phone: formData.phone || undefined,
        is_active: formData.is_active,
      });
      if (result.success) {
        setFormData({ name: "", code: "", address: "", phone: "", is_active: true });
        setEditing(null);
        void loadBranches();
        toast.success("تم إنشاء الفرع بنجاح");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const result = await updateBranch({
        id: editing.id,
        name: formData.name || editing.name,
        code: formData.code || editing.code,
        address: formData.address || null,
        phone: formData.phone || null,
        is_active: formData.is_active,
      });
      if (result.success) {
        setEditing(null);
        setFormData({ name: "", code: "", address: "", phone: "", is_active: true });
        void loadBranches();
        toast.success("تم تحديث الفرع بنجاح");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (branch: Branch) => {
    setEditing(branch);
    setFormData({
      name: branch.name,
      code: branch.code,
      address: branch.address ?? "",
      phone: branch.phone ?? "",
      is_active: branch.is_active,
    });
  };

  const handleCancelEdit = () => {
    setEditing(null);
    setFormData({ name: "", code: "", address: "", phone: "", is_active: true });
  };

  const handleDelete = async (branch: Branch) => {
    if (
      !(await confirmAction({
        title: `تعطيل الفرع "${branch.name}"؟`,
        description: "لن يتم حذف البيانات المرتبطة بهذا الفرع، وسيتم تعطيله فقط.",
        confirmLabel: "تعطيل الفرع",
        variant: "warning",
      }))
    )
      return;
    const result = await deleteBranch(branch.id);
    if (result.success) {
      void loadBranches();
      toast.success("تم تعطيل الفرع");
    }
  };

  if (!canManageBranches) {
    return (
      <AppShell title="إدارة الفروع">
        <div className="p-6 text-center">
          <div className="inline-flex items-center justify-center p-4 bg-destructive/10 rounded-lg text-destructive mb-4">
            <AlertCircle className="size-8 mr-2" />
            <span>غير مصرح لك بعرض هذه الصفحة</span>
          </div>
          <p className="text-sm text-muted-foreground">
            يرجى التواصل مع المسؤول للحصول على صلاحية إدارة الفروع.
          </p>
        </div>
      </AppShell>
    );
  }

  if (loading) {
    return (
      <AppShell title="إدارة الفروع">
        <div className="p-6 flex h-[60vh] items-center justify-center">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p>جاري تحميل الفروع…</p>
          </div>
        </div>
      </AppShell>
    );
  }

  const activeCount = branches.filter((b) => b.is_active).length;

  return (
    <AppShell title="إدارة الفروع">
      <div className="p-3 space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">إدارة الفروع</h1>
            <p className="text-muted-foreground">
              إدارة فروع العمل المتعددة مع عزل البيانات بين الفروع.
            </p>
          </div>
          <Button
            onClick={() => setEditing(null)}
            variant="outline"
            className="flex items-center gap-1"
          >
            <Plus className="size-4" /> فرع جديد
          </Button>
        </div>

        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">إجمالي الفروع</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums dir-ltr">{branches.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">الفروع النشطة</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums dir-ltr text-success">
                {activeCount}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">الفروع المعطلة</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums dir-ltr text-destructive">
                {branches.length - activeCount}
              </div>
            </CardContent>
          </Card>
        </div>

        <Separator />

        {/* Add/Edit Form */}
        <Card>
          <CardHeader>
            <CardTitle>{editing ? "تعديل الفرع" : "إضافة فرع جديد"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={editing ? handleUpdate : handleCreate}
              className="grid gap-4 sm:grid-cols-4 items-end"
            >
              <div className="flex flex-col gap-1">
                <Label>اسم الفرع</Label>
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="مثل: فرع وسط المدينة"
                  required
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label>رمز الفرع</Label>
                <Input
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  placeholder="مثل: MAIN"
                  required
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label>العنوان</Label>
                <Input
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="العنوان التفصيلي"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label>الهاتف</Label>
                <Input
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="رقم الهاتف"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                  {saving ? "جاري الحفظ…" : editing ? "تعديل" : "إضافة"}
                </Button>
                {editing && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCancelEdit}
                    className="ml-2"
                  >
                    إلغاء
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Branches List */}
        <section aria-label="قائمة الفروع">
          <h2 className="text-lg font-bold mb-4">الفروع المسجلة</h2>
          {branches.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <Building2 className="size-12 mb-3 opacity-50" />
                <p className="text-muted-foreground">لا توجد فروع مسجلة</p>
              </CardContent>
            </Card>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="text-right text-muted-foreground border-b">
                  <TableHeader className="p-2">اسم الفرع</TableHeader>
                  <TableHeader className="p-2">الرمز</TableHeader>
                  <TableHeader className="p-2">العنوان</TableHeader>
                  <TableHeader className="p-2">الهاتف</TableHeader>
                  <TableHeader className="p-2">الحالة</TableHeader>
                  <TableHeader className="p-2">الإجراء</TableHeader>
                </TableRow>
              </TableHeader>
              <TableBody>
                {branches.map((branch) => (
                  <TableRow key={branch.id} className="border-b last:border-0">
                    <TableCell className="p-2">
                      <div className="font-medium">{branch.name}</div>
                      {branch.id === DEFAULT_BRANCH_ID && (
                        <span className="text-xs text-muted-foreground">(الفرع الرئيسي)</span>
                      )}
                    </TableCell>
                    <TableCell className="p-2 text-xs text-muted-foreground">
                      {branch.code}
                    </TableCell>
                    <TableCell className="p-2 text-xs text-muted-foreground">
                      {branch.address || "—"}
                    </TableCell>
                    <TableCell className="p-2 text-xs text-muted-foreground">
                      {branch.phone || "—"}
                    </TableCell>
                    <TableCell className="p-2">
                      <Badge
                        variant={branch.is_active ? "default" : "secondary"}
                        className="h-6 w-6 min-w-[20px] px-1 text-[10px]"
                      >
                        {branch.is_active ? "نشط" : "معطل"}
                      </Badge>
                    </TableCell>
                    <TableCell className="p-2">
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEdit(branch)}
                          disabled={branch.id === DEFAULT_BRANCH_ID && editing?.id !== branch.id}
                        >
                          تعديل
                        </Button>
                        {branch.id !== DEFAULT_BRANCH_ID && (
                          <Button size="sm" variant="outline" onClick={() => handleDelete(branch)}>
                            {branch.is_active ? "تعطيل" : "تفعيل"}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>
      {confirmDialog}
    </AppShell>
  );
}
