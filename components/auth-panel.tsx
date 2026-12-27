"use client";

import { useEffect, useRef, useState } from "react";
import s from "./auth-panel.module.css";

const ROWS = [
  ["1 Jun", "Salary", 45000],
  ["4 Jun", "Electricity bill", -1840],
  ["5 Jun", "Home loan EMI", -6200],
  ["9 Jun", "Lent to Ravi", -2500],
] as const;

const FIRST = 700;
const GAP = 750;
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const TOTAL = ROWS.reduce((t, r) => t + r[2], 0);

function useRunningBalance() {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(TOTAL);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      let sum = 0;
      let done = true;
      ROWS.forEach(([, , amount], i) => {
        const p = Math.min(1, Math.max(0, (now - start - FIRST - i * GAP) / 600));
        sum += amount * (1 - (1 - p) ** 3);
        if (p < 1) done = false;
      });

      setN(sum);
      if (!done) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, []);

  return n;
}

export function LedgerPreview() {
  const box = useRef<HTMLElement>(null);
  const balance = useRunningBalance();
  useEffect(() => {
    const el = box.current;
    const area = document.documentElement;
    if (!el || !matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches)
      return;

    const set = (x: number, y: number) => {
      el.style.setProperty("--ry", `${x * 9}deg`);
      el.style.setProperty("--rx", `${y * -7}deg`);
    };
    const move = (e: PointerEvent) => {
      const r = area.getBoundingClientRect();
      set((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
    };
    const leave = () => set(0, 0);
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerleave", leave);

    return () => {
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <figure ref={box} className={s.stage}>
      <div className={s.book}>
        <span aria-hidden className={`${s.sheet} ${s.back2}`} />
        <span aria-hidden className={`${s.sheet} ${s.back1}`} />
        <div className={`${s.sheet} ${s.page}`}>
          <span aria-hidden className={s.margin} />
          <div className={`${s.row} font-semibold`}>
            <span className={s.day} />
            <span className="flex-1 pl-4">June</span>
          </div>
          <ul>
            {ROWS.map(([day, what, amount], i) => (
              <li key={what} className={s.row}>
                <span
                  className={`${s.entry} num`}
                  style={{ animationDelay: `${FIRST + i * GAP}ms` }}
                >
                  <span className={s.day}>{day}</span>
                  <span className="flex-1 pl-4">{what}</span>
                  <span
                    className={`font-medium ${amount > 0 ? "text-[#166534]" : "text-[#991b1b]"}`}
                  >
                    {amount > 0 ? "+" : "−"} {rupees(Math.abs(amount))}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className={`${s.row} ${s.total}`}>
            <span className={s.day} />
            <span className="flex-1 pl-4">Cash left</span>
            <span className="num text-xl text-[#14532d]">{rupees(balance)}</span>
          </div>
          <div className={s.goal}>
            <span className="text-[#5b6176]">New scooter</span>
            <span aria-hidden className={s.track}>
              <span className={s.fill} />
            </span>
            <span className="num font-semibold">68% saved</span>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-[13px] text-[#b9c2f2]">Sample entries</figcaption>
    </figure>
  );
}
