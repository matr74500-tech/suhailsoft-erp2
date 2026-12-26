import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Bot, Loader2, MessageCircle, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/use-auth";
import { pageForPath } from "@/lib/permissions";
import { ADMIN_ONLY } from "@/components/app-navigation";
import {
  answerAssistantQuestion,
  assistantSuggestions,
  type ChatReply,
  type ChatTopic,
} from "@/lib/assistant-chat";

type Exchange = { id: number; question: string; reply?: ChatReply };

const title = "دردشة المساعد";
const description = "مساعد مجاني لملخصات النظام وخطوات العمل. تبقى المحادثة في هذه الصفحة.";
const limit = 12;

export function AssistantChat({ launcher = false }: { launcher?: boolean }) {
  const { canPage, canField, can } = useAuth();
  const access = { canPage, canField, isAdmin: can("admin") };
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [category, setCategory] = useState<"work" | "settings">("work");
  const showSettings = assistantSuggestions(access, "settings").length > 0;
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const previous = useRef<ChatTopic | undefined>(undefined);
  const running = useRef(false);
  const history = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();

  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [exchanges, open]);

  function reset() {
    generation.current += 1;
    previous.current = undefined;
    running.current = false;
    setBusy(false);
    setExchanges([]);
    setQuestion("");
    input.current?.focus();
  }

  async function send(raw: string) {
    const value = raw.trim().slice(0, 400);
    if (!value || running.current || !canPage("assistant")) return;
    const id = ++generation.current;
    running.current = true;
    setBusy(true);
    setQuestion("");
    setExchanges((current) => [...current.slice(-(limit - 1)), { id, question: value }]);
    const reply = await answerAssistantQuestion(value, access, previous.current);
    if (id !== generation.current) return;
    previous.current = reply.topic ?? previous.current;
    setExchanges((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, reply } : entry)),
    );
    running.current = false;
    setBusy(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(question);
  }

  const body = (
    <div className="min-w-0 space-y-3" dir="rtl">
      <div
        ref={history}
        role="log"
        aria-label="سجل المحادثة"
        aria-relevant="additions text"
        className="h-[min(38dvh,24rem)] space-y-4 overflow-y-auto overscroll-contain rounded-lg border border-border bg-background p-3 sm:p-4"
      >
        <div className="flex items-start gap-2 text-sm">
          <Bot className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
          <p className="max-w-[90%] rounded-lg bg-secondary px-3 py-2">
            أهلًا! اسألني عن الأرقام المتاحة لك أو عن طريقة تنفيذ عملية في النظام.
          </p>
        </div>
        {exchanges.map((entry) => {
          const link = entry.reply?.destination;
          return (
            <div key={entry.id} className="space-y-2">
              <p className="ms-auto w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">
                <span className="sr-only">أنت: </span>
                {entry.question}
              </p>
              <div className="flex items-start gap-2">
                <Bot className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0 max-w-[90%] rounded-lg bg-secondary px-3 py-2 text-sm">
                  {entry.reply ? (
                    <>
                      <p className="whitespace-pre-wrap break-words">
                        <span className="sr-only">المساعد: </span>
                        {entry.reply.text}
                      </p>
                      {link &&
                        canPage(pageForPath(link.to)) &&
                        (!ADMIN_ONLY.includes(link.to) || access.isAdmin) && (
                          <Link
                            to={link.to}
                            search={link.search ?? {}}
                            onClick={() => setOpen(false)}
                            className="mt-2 inline-flex min-h-9 items-center gap-1 font-semibold text-primary underline underline-offset-4"
                          >
                            {link.label}
                            <ArrowUpRight className="size-4" aria-hidden="true" />
                          </Link>
                        )}
                    </>
                  ) : (
                    <p className="flex items-center gap-2">
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" /> جارٍ إعداد
                      الإجابة…
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {!exchanges.length && (
        <div className="space-y-2" aria-label="أسئلة مقترحة">
          {showSettings && (
            <div className="flex flex-wrap gap-1" aria-label="مجال المساعدة">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-pressed={category === "work"}
                className="aria-pressed:bg-secondary"
                onClick={() => setCategory("work")}
              >
                العمليات والتقارير
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-pressed={category === "settings"}
                className="aria-pressed:bg-secondary"
                onClick={() => setCategory("settings")}
              >
                إعدادات النظام
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {assistantSuggestions(access, showSettings ? category : "work").map((prompt) => (
              <Button
                key={prompt}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void send(prompt)}
              >
                {prompt}
              </Button>
            ))}
          </div>
        </div>
      )}
      <form onSubmit={submit} className="flex items-center gap-2">
        <Label className="sr-only" htmlFor={inputId}>
          سؤالك
        </Label>
        <Input
          ref={input}
          id={inputId}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={400}
          placeholder="اكتب سؤالك…"
          className="min-w-0"
        />
        <Button type="submit" disabled={busy || !question.trim()}>
          <Send aria-hidden="true" /> اسأل
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p>للقراءة والإرشاد؛ تنفيذ العمليات من شاشاتها.</p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={reset}
          disabled={!exchanges.length}
        >
          <RotateCcw aria-hidden="true" /> محادثة جديدة
        </Button>
      </div>
    </div>
  );

  if (launcher) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-none hover:border-primary/40 hover:bg-secondary/50 hover:text-primary"
            aria-label="فتح دردشة المساعد"
            title="فتح دردشة المساعد"
          >
            <MessageCircle className="size-3.5 text-primary" aria-hidden="true" />
            <span>المساعد</span>
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {body}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-3 shadow-card sm:p-5"
      aria-label={title}
    >
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {body}
    </section>
  );
}
