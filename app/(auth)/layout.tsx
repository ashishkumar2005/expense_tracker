import { Logo } from "@/components/shell";
import { LedgerPreview } from "@/components/auth-panel";
import s from "@/components/auth-panel.module.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${s.panel} min-h-dvh`}>
      <svg
        viewBox="0 0 24 24"
        className={s.mark}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="M7 5h10M7 9.5h10M7 5h3.5a4.5 4.5 0 0 1 0 9H7l7 6" />
      </svg>
      <div className="mx-auto flex min-h-dvh w-full max-w-[76rem] flex-col gap-7 px-4 py-7 sm:px-8 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-stretch lg:gap-14 lg:px-12 lg:py-6">
        <aside className="mx-auto w-full max-w-md px-2 text-white lg:mx-0 lg:flex lg:max-w-none lg:flex-col lg:justify-between lg:gap-5 lg:px-0">
          <div className="text-lg [&>span>span]:bg-white [&>span>span]:text-[#33429f]">
            <Logo />
          </div>
          <div className="hidden space-y-8 lg:block">
            <div>
              <p className="max-w-md text-balance text-[2.6rem] font-bold leading-[1.1] tracking-tight">
                Know where your family&apos;s money goes
              </p>
              <p className="mt-3 max-w-md text-[#d5dbfa]">
                Track spending, loans, khata and savings in one place.
              </p>
            </div>
            <LedgerPreview />
          </div>
          <p className="mt-5 text-balance text-xl font-semibold leading-snug lg:mt-0 lg:text-sm lg:font-normal lg:text-[#d5dbfa]">
            <span className="lg:hidden">Know where your family&apos;s money goes</span>
            <span className="hidden lg:inline">
              Private to you unless you choose to share with family.
            </span>
          </p>
        </aside>
        <main className="flex flex-col lg:justify-center">
          <div
            className={`${s.card} mx-auto w-full max-w-md rounded-2xl bg-card p-6 shadow-[0_24px_50px_-12px_rgb(6_10_40/.6)] sm:p-9 lg:mr-0`}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
