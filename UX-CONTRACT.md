# Koinon UX contract

Native selectors and date inputs use the operating system popup. The product UI labels, validation and surrounding layout are in Portuguese. These controls favor keyboard and touch reliability in the local demo. The `Dialog` owner is Radix through the shadcn/ui pattern. Feedback uses the shared `DemoProvider` status region.

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
| --- | --- | --- | --- | --- |
| Select/Listbox | Native HTML select | `src/components/sections.tsx` and `src/components/demo-app.tsx` | Dense filters, forms | Browser keyboard and mobile checks |
| Date | Native HTML date input | `src/components/sections.tsx` | Task and event dates | Browser form check |
| Form | Labeled fields with Zod and React Hook Form for people | `src/components/sections.tsx` | Person, journey, event | Vitest and Playwright flow |
| Scrollbar | Global CSS | `src/app/globals.css` | No hidden scrollbars | Mobile overflow test |
| Toast | `DemoProvider` live region | `src/components/demo-provider.tsx` | One status tone in demo | Playwright flow |
| CRUD | Domain logic and local repository | `src/domain/logic.ts`, `src/repositories/demo-repository.ts` | Demo records only | Vitest and Playwright flow |

The person list returns to its filtered view after create. Reset uses an accessible confirmation dialog. Search clears immediately and paginates ten records per page. Koinon Care moves cards with a native select so keyboard users can perform the same action as pointer users.
