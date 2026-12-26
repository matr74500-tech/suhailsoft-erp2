import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/accounting/")({
  head: () => ({
    meta: [
      { title: "المحاسبة | نظام المخزون الذكي" },
      {
        name: "description",
        content: "الدخول إلى لوحة المحاسبة وإدارة الحسابات والقيود والتقارير المالية.",
      },
      { property: "og:title", content: "المحاسبة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "الدخول إلى لوحة المحاسبة وإدارة الحسابات والقيود والتقارير المالية.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/accounting/dashboard", replace: true });
  },
});
