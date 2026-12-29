import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
/**
 * email-sms-notifications-settings.tsx
 * مكون إعدادات إشعارات العملاء عبر البريد الإلكتروني والرسائل النصية (SMS).
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle, Info, Mail, Phone, Send } from "lucide-react";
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
  getEmailSMSSettings,
  saveEmailSMSSettings,
  type EmailSMSEventType,
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_SMS_TEMPLATES,
  type EmailSMSSettings,
} from "@/lib/email-sms-notifications";
import { toast } from "sonner";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";

const EVENT_LABELS: Record<EmailSMSEventType, { label: string; description: string }> = {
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

export function EmailSMSNotificationSettings() {
  const { canPage, canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canManage = canPage("settings") && canAction("settings.manage");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [settings, setSettings] = useState<EmailSMSSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [resetDialog, setResetDialog] = useState<{
    event: EmailSMSEventType;
    channel: "email" | "sms";
  } | null>(null);

  useOnlineReload(() => setAttempt((value) => value + 1));

  useEffect(() => {
    let active = true;
    const cacheKey = "settings-email-sms-notifications";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<EmailSMSSettings>(userId, cacheKey);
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
    getEmailSMSSettings()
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
      toast.error(offlineActionMessage("حفظ إعدادات البريد والرسائل"));
      return;
    }
    setSaving(true);
    try {
      await saveEmailSMSSettings(settings);
      void writeOfflineSnapshot(userId, "settings-email-sms-notifications", settings);
      toast.success("تم حفظ إعدادات الإشعارات عبر البريد الإلكتروني والرسائل النصية بنجاح");
    } catch (error) {
      toast.error(`فشل حفظ الإعدادات: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  function resetTemplate(event: EmailSMSEventType, channel: "email" | "sms") {
    setResetDialog({ event, channel });
  }

  function applyReset(event: EmailSMSEventType, channel: "email" | "sms") {
    if (!settings) return;
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [event]: {
          ...prev[event],
          [channel === "email" ? "emailTemplate" : "smsTemplate"]:
            channel === "email" ? DEFAULT_EMAIL_TEMPLATES[event] : DEFAULT_SMS_TEMPLATES[event],
        },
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
            <Mail className="h-5 w-5" />
            <Phone className="h-5 w-5 ml-2" />
            إعدادات الإشعارات عبر البريد الإلكتروني والرسائل النصية
          </CardTitle>
          <CardDescription>
            تفعيل إرسال رسائل بريد إلكتروني ونصوص SMS للعملاء عند حدوث أحداث معينة في النظام. يتم
            فتح تطبيق البريد أو الرسائل على جهاز المستخدم لإتمام الإرسال.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {Object.entries(settings).map(([event, config]) => {
            const type = event as EmailSMSEventType;
            const info = EVENT_LABELS[type];
            return (
              <Card key={event} className="border-[1px] bg-muted/30 p-4">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div>
                    <Label className="font-medium">{info.label}</Label>
                    <p className="text-xs text-muted-foreground">{info.description}</p>
                  </div>
                </div>

                {/* Email toggle and template */}
                <div className="flex items-center justify-between gap-3 p-3 bg-muted/50 rounded-lg">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Label className="text-sm font-medium flex items-center gap-1">
                        <Mail className="size-4" />
                        بريد إلكتروني
                      </Label>
                      <Switch
                        checked={config.emailEnabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => {
                            if (!prev) return prev;
                            return {
                              ...prev,
                              [type]: { ...prev[type], emailEnabled: checked },
                            };
                          })
                        }
                      />
                    </div>
                    <Input
                      value={config.emailTemplate}
                      onChange={(e) =>
                        setSettings((prev) => {
                          if (!prev) return prev;
                          return {
                            ...prev,
                            [type]: { ...prev[type], emailTemplate: e.target.value },
                          };
                        })
                      }
                      className="text-xs font-mono text-[11px] mt-2"
                      placeholder={DEFAULT_EMAIL_TEMPLATES[type]}
                    />
                    <p className="text-[10px] text-muted-foreground mt-1">
                      المتغيرات: \u007B\u007BcustomerName\u007D\u007D،
                      \u007B\u007BinvoiceNumber\u007D\u007D، \u007B\u007Btotal\u007D\u007D،
                      \u007B\u007Bdate\u007D\u007D، \u007B\u007BshopName\u007D\u007D
                    </p>
                  </div>
                </div>

                {/* SMS toggle and template */}
                <div className="flex items-center justify-between gap-3 p-3 bg-muted/50 rounded-lg mt-2">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Label className="text-sm font-medium flex items-center gap-1">
                        <Phone className="size-4" />
                        رسالة نصية (SMS)
                      </Label>
                      <Switch
                        checked={config.smsEnabled}
                        onCheckedChange={(checked) =>
                          setSettings((prev) => {
                            if (!prev) return prev;
                            return {
                              ...prev,
                              [type]: { ...prev[type], smsEnabled: checked },
                            };
                          })
                        }
                      />
                    </div>
                    <Input
                      value={config.smsTemplate}
                      onChange={(e) =>
                        setSettings((prev) => {
                          if (!prev) return prev;
                          return {
                            ...prev,
                            [type]: { ...prev[type], smsTemplate: e.target.value },
                          };
                        })
                      }
                      className="text-xs font-mono text-[11px] mt-2"
                      placeholder={DEFAULT_SMS_TEMPLATES[type]}
                    />
                    <p className="text-[10px] text-muted-foreground mt-1">
                      المتغيرات: \u007B\u007BcustomerName\u007D\u007D،
                      \u007B\u007BinvoiceNumber\u007D\u007D، \u007B\u007Btotal\u007D\u007D،
                      \u007B\u007Bdate\u007D\u007D، \u007B\u007BshopName\u007D\u007D
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => resetTemplate(type, "email")}
                    className="text-xs"
                  >
                    <AlertTriangle className="h-3 w-3 mr-1" />
                    إعادة تعيين البريد
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => resetTemplate(type, "sms")}
                    className="text-xs"
                  >
                    <AlertTriangle className="h-3 w-3 mr-1" />
                    إعادة تعيين SMS
                  </Button>
                </div>
              </Card>
            );
          })}

          <div className="flex items-center justify-between pt-4 border-t">
            <Info className="h-4 w-4 mr-2" />
            <span className="text-xs text-muted-foreground">
              يتم فتح تطبيق البريد أو الرسائل على جهاز المستخدم لإتمام الإرسال. لا يتم الإرسال عبر
              خادم خارجي.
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
                هل تريد إعادة تعيين قالب "{EVENT_LABELS[resetDialog.event].label}" (
                {resetDialog.channel === "email" ? "بريد إلكتروني" : "رسالة نصية"}) إلى النص
                الافتراضي؟
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setResetDialog(null)}>
                إلغاء
              </Button>
              <Button
                onClick={() => applyReset(resetDialog.event, resetDialog.channel)}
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

export default EmailSMSNotificationSettings;
