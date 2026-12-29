import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
/**
 * WhatsAppNotificationSettings.tsx
 * مكون إعدادات إشعارات العملاء عبر واتساب.
 * يمكن إدراجه في أي صفحة إعدادات أو استخدامه كصفحة مستقلة.
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle, Info, Phone, Send } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  getWhatsAppSettings,
  saveWhatsAppSettings,
  type WhatsAppEventType,
  DEFAULT_TEMPLATES,
  type WhatsAppNotificationSettings,
} from "@/lib/whatsapp-notifications";
import { toast } from "sonner";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

const EVENT_LABELS: Record<WhatsAppEventType, { label: string; description: string }> = {
  sale_posted: {
    label: "اعتماد فاتورة بيع",
    description: "إرسال إشعار للعميل عند اعتماد الفاتورة",
  },
  sale_returned: {
    label: "اعتماد مرتجع بيع",
    description: "إرسال إشعار للعميل عند اعتماد المرتجع",
  },
  sale_cancelled: {
    label: "إلغاء فاتورة بيع",
    description: "إرسال إشعار للعميل عند إلغاء الفاتورة",
  },
  voucher_posted: {
    label: "ترحيل سند",
    description: "إرسال إشعار للعميل عند ترحيل سند دفعة",
  },
  payment_received: {
    label: "استلام دفعة",
    description: "إرسال إشعار للعميل عند استلام دفعة مالية",
  },
  order_ready: {
    label: "طلب جاهز للاستلام",
    description: "إرسال إشعار للعميل عندما يكون طلبه جاهزاً",
  },
};

export function WhatsAppNotificationSettings() {
  const { canPage, canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canManage = canPage("settings") && canAction("settings.manage");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [settings, setSettings] = useState<WhatsAppNotificationSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [resetDialog, setResetDialog] = useState<WhatsAppEventType | null>(null);

  useOnlineReload(() => setAttempt((value) => value + 1));

  useEffect(() => {
    let active = true;
    const cacheKey = "settings-whatsapp-notifications";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<WhatsAppNotificationSettings>(userId, cacheKey);
      if (!active || !cached) return false;
      setSettings(cached);
      setLoadError("");
      return true;
    };
    if (isBrowserOffline()) {
      void loadCached().then((found) => {
        if (!active) return;
        if (!found) setLoadError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لهذه الإعدادات.");
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }
    getWhatsAppSettings()
      .then((value) => {
        if (!active) return;
        setSettings(value);
        setLoadError("");
        void writeOfflineSnapshot(userId, cacheKey, value);
      })
      .catch(async (error) => {
        if (!active) return;
        if (isOfflineNetworkError(error) && (await loadCached())) return;
        setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt, userId]);

  async function handleSave() {
    if (!settings || saving || !canManage) return;
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ إعدادات واتساب"));
      return;
    }
    setSaving(true);
    try {
      await saveWhatsAppSettings(settings);
      void writeOfflineSnapshot(userId, "settings-whatsapp-notifications", settings);
      toast.success("تم حفظ إعدادات إشعارات واتساب بنجاح");
    } catch (error) {
      toast.error(`فشل حفظ الإعدادات: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  function resetTemplate(event: WhatsAppEventType) {
    setResetDialog(event);
  }

  function applyReset(event: WhatsAppEventType) {
    if (!settings) return;
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [event]: { ...prev[event], template: DEFAULT_TEMPLATES[event] },
      };
    });
    setResetDialog(null);
  }

  if (loadError) {
    return (
      <div className="space-y-2">
        <p role="alert">تعذر تحميل إعدادات الإشعارات: {loadError}</p>
        <Button
          variant="outline"
          onClick={() => {
            setLoading(true);
            setLoadError("");
            setAttempt((previous) => previous + 1);
          }}
        >
          إعادة المحاولة
        </Button>
      </div>
    );
  }

  if (loading || !settings) {
    return (
      <div className="flex h-[40vh] items-center justify-center">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <Send className="h-8 w-8 animate-spin" />
          <p>جاري تحميل الإعدادات...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Phone className="h-5 w-5" />
            إعدادات إشعارات العملاء عبر واتساب
          </CardTitle>
          <CardDescription>
            تفعيل إرسال رسائل واتساب تلقائياً للعملاء عند حدوث أحداث معينة في النظام. يتم فتح رابط
            واتساب على جهاز المستخدم لإتمام الإرسال.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {Object.entries(settings).map(([event, config]) => {
            const type = event as WhatsAppEventType;
            const info = EVENT_LABELS[type];
            return (
              <Card key={event} className="border-[1px] bg-muted/30 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Label className="font-medium cursor-pointer">{info.label}</Label>
                      <Switch
                        checked={config.enabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => {
                            if (!prev) return prev;
                            return {
                              ...prev,
                              [type]: { ...prev[type], enabled: checked },
                            };
                          })
                        }
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">{info.description}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => resetTemplate(type)}
                    className="text-xs"
                  >
                    <AlertTriangle className="h-3 w-3 mr-1" />
                    إعادة التعيين
                  </Button>
                </div>
                <div className="mt-3">
                  <Label className="text-xs font-medium mb-1 block">نصي الرسالة</Label>
                  <Input
                    value={config.template}
                    onChange={(e) =>
                      setSettings((prev) => {
                        if (!prev) return prev;
                        return {
                          ...prev,
                          [type]: { ...prev[type], template: e.target.value },
                        };
                      })
                    }
                    className="text-xs font-mono text-[11px]"
                    placeholder={DEFAULT_TEMPLATES[type]}
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">
                    المتغيرات المدعومة: \u007B\u007B customerName \u007D\u007D اسم العميل،
                    \u007B\u007B invoiceNumber \u007D\u007D رقم الفاتورة، \u007B\u007B total
                    \u007D\u007D المبلغ، \u007B\u007B date \u007D\u007D التاريخ، \u007B\u007B
                    shopName \u007D\u007D اسم المتجر
                  </p>
                </div>
              </Card>
            );
          })}
          <div className="flex items-center justify-between pt-4 border-t">
            <Info className="h-4 w-4 mr-2" />
            <span className="text-xs text-muted-foreground">
              المتغيرات المدعومة: \u007B\u007B customerName \u007D\u007D اسم العميل، \u007B\u007B
              invoiceNumber \u007D\u007D رقم الفاتورة، \u007B\u007B total \u007D\u007D المبلغ،
              \u007B\u007B date \u007D\u007D التاريخ، \u007B\u007B shopName \u007D\u007D اسم المتجر
            </span>
            <Button
              onClick={handleSave}
              disabled={saving || !canManage}
              className="flex items-center gap-2"
            >
              {saving ? (
                <>
                  <Send className="h-4 w-4 animate-spin" />
                  جاري الحفظ...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  حفظ الإعدادات
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {resetDialog && (
        <Dialog open={!!resetDialog} onOpenChange={() => setResetDialog(null)}>
          <DialogTrigger asChild>
            <button className="hidden" />
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>إعادة تعيين القالب</DialogTitle>
              <DialogDescription>
                هل تريد إعادة تعيين قالب "{EVENT_LABELS[resetDialog].label}" إلى النص الافتراضي؟
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setResetDialog(null)}>
                إلغاء
              </Button>
              <Button
                onClick={() => applyReset(resetDialog!)}
                className="bg-destructive text-destructive-foreground"
              >
                إعادة التعيين
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export default WhatsAppNotificationSettings;
