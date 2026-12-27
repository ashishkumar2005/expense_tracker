import { Logo } from "@/components/shell";

/** Made-up figures, only to show what the app does. They add up: 45,000 − 1,840 − 6,200 − 2,500 = 34,460. */
const SAMPLE = [["1 Jun", "Salary", "45,000", true], ["4 Jun", "Electricity bill", "1,840", false], ["5 Jun", "Home loan EMI", "6,200", false], ["9 Jun", "Lent to Ravi", "2,500", false]] as const;

function Ledger() {
  return <figure className="w-full max-w-md">
    <div className="relative overflow-hidden rounded-xl bg-[#fffdf6] text-[#1b1e2e] shadow-2xl shadow-black/30">
      <span aria-hidden className="absolute inset-y-0 left-[4.75rem] w-px bg-[#e2645e]/50" />
      <div className="flex h-12 items-center border-b border-[#cdd6ee] pl-[5.75rem] pr-5 text-sm font-semibold">June</div>
      <ul>{SAMPLE.map(([day, what, amount, income]) => <li key={what} className="flex h-12 items-center border-b border-[#cdd6ee] pr-5 text-sm">
        <span className="num w-[4.75rem] shrink-0 pl-5 text-[13px] text-[#5b6176]">{day}</span><span className="flex-1 pl-4">{what}</span>
        <span className={`num font-medium ${income ? "text-[#166534]" : "text-[#991b1b]"}`}>{income ? "+" : "−"} ₹{amount}</span></li>)}</ul>
      <div className="flex h-14 items-center pl-[5.75rem] pr-5 font-semibold"><span className="flex-1 text-sm">Cash left</span><span className="num text-lg text-[#14532d]">₹34,460</span></div>
    </div>
    <figcaption className="mt-3 text-[13px] text-[#b9c2f2]">Sample entries</figcaption>
  </figure>;
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col bg-[#252f7a] lg:grid lg:grid-cols-2">
    <aside className="px-6 pb-12 pt-7 text-white sm:px-10 lg:flex lg:flex-col lg:justify-between lg:gap-8 lg:px-12 lg:py-10 xl:px-16">
      <div className="text-lg"><Logo /></div>
      <div className="hidden space-y-7 lg:block">
        <div><p className="max-w-md text-balance text-4xl font-semibold leading-[1.15] tracking-tight">Know where your family&apos;s money goes</p>
          <p className="mt-4 max-w-md text-[#cdd4f8]">Track spending, loans, khata and savings in one place.</p></div>
        <Ledger />
      </div>
      <p className="mt-5 text-balance text-xl font-semibold leading-snug lg:mt-0 lg:text-sm lg:font-normal lg:text-[#cdd4f8]"><span className="lg:hidden">Know where your family&apos;s money goes</span><span className="hidden lg:inline">Private to you unless you choose to share with family.</span></p>
    </aside>
    <main className="-mt-6 flex flex-1 flex-col rounded-t-3xl bg-background px-6 py-10 sm:px-10 lg:mt-0 lg:justify-center lg:rounded-none lg:py-12">
      <div className="mx-auto w-full max-w-sm [&_form_button[type=submit]]:h-11 [&_form_input:not([type=checkbox])]:h-11">{children}</div>
    </main>
  </div>;
}
