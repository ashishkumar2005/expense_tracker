import { Logo } from "@/components/shell";
import { LedgerPreview } from "@/components/auth-panel";
import s from "@/components/auth-panel.module.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col bg-[#1c2463] lg:grid lg:grid-cols-[1.08fr_1fr]">
    <aside className={`${s.panel} px-6 pb-14 pt-7 text-white sm:px-10 lg:flex lg:flex-col lg:justify-between lg:gap-6 lg:px-14 lg:py-8 xl:px-20`}>
      <svg viewBox="0 0 24 24" className={s.mark} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M7 5h10M7 9.5h10M7 5h3.5a4.5 4.5 0 0 1 0 9H7l7 6" /></svg>
      <div className="text-lg [&>span>span]:bg-white [&>span>span]:text-[#33429f]"><Logo /></div>
      <div className="hidden space-y-8 lg:block">
        <div><p className="max-w-md text-balance text-[2.6rem] font-bold leading-[1.1] tracking-tight">Know where your family&apos;s money goes</p>
          <p className="mt-3 max-w-md text-[#d5dbfa]">Track spending, loans, khata and savings in one place.</p></div>
        <LedgerPreview />
      </div>
      <p className="mt-5 text-balance text-xl font-semibold leading-snug lg:mt-0 lg:text-sm lg:font-normal lg:text-[#d5dbfa]"><span className="lg:hidden">Know where your family&apos;s money goes</span><span className="hidden lg:inline">Private to you unless you choose to share with family.</span></p>
    </aside>
    <main className={`${s.side} relative -mt-7 flex flex-1 flex-col rounded-t-3xl bg-background px-6 py-9 sm:px-10 lg:mt-0 lg:justify-center lg:rounded-none lg:py-8`}>
      <div className={`${s.card} mx-auto w-full max-w-sm lg:max-w-[27rem] lg:rounded-2xl lg:border lg:bg-card lg:p-9 lg:shadow-[0_24px_60px_-24px_rgb(28_36_99/.35)]`}>{children}</div>
    </main>
  </div>;
}
