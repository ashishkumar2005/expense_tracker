import { OpenButton } from "@/components/forms/host";
import { RecordMenu } from "@/components/record-menu";
import { Badge, Empty, PageHead, Progress, Stat, Stats } from "@/components/ui/bits";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { monthlyPlan } from "@/lib/finance/advisor";
import { formatDate, formatMonth } from "@/lib/finance/dates";
import { inr, sum } from "@/lib/finance/money";
import { goalPlan, positionAt } from "@/lib/finance/position";

export const metadata = { title: "Savings & Goals" };

export default async function Page() {
  const f = await getFinance();
  const goals = f.goals.filter((g) => !g.is_archived).map((g) => ({ g, p: goalPlan(g, f.today) }));
  const open = goals.filter((x) => !x.p.done);
  const done = goals.filter((x) => x.p.done);
  const closed = f.goals.filter((g) => g.is_archived);
  const plan = monthlyPlan(f);
  const cash = positionAt(f).cash;
  const needed = sum(open.map((x) => x.p.needed ?? 0));
  const Item = ({ g, p }: (typeof goals)[number]) => (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{g.name}</h2>
          <p className="text-[13px] text-muted-foreground">
            {g.target_date ? `By ${formatDate(g.target_date)}` : "No target date"}
            {g.scope === "family" ? " · Family" : ""}
          </p>
        </div>
        {p.done ? (
          <Badge tone="good">Reached</Badge>
        ) : p.late ? (
          <Badge tone="bad">Date passed</Badge>
        ) : g.target_date ? (
          <Badge tone={p.onTrack ? "good" : "warn"}>{p.onTrack ? "On track" : "Behind plan"}</Badge>
        ) : null}
        <RecordMenu
          name={g.name}
          edit={{ kind: "goal", edit: g }}
          del={{ t: "goal", id: g.id }}
          action="Close goal"
          title={`Close ${g.name}?`}
          body={
            g.saved - g.initial_amount !== 0 || g.saved > 0
              ? "Money saved here goes back to your available cash and the history is kept. A goal without any transfers is simply removed."
              : "This goal will be removed."
          }
        />
      </div>
      <p className="num mt-4 text-2xl font-semibold">
        {inr(g.saved)}
        <span className="text-sm font-normal text-muted-foreground">
          {" "}
          of {inr(g.target_amount)}
        </span>
      </p>
      <div className="mt-2.5">
        <Progress value={p.progress} tone={p.done ? "good" : "info"} label={`${g.name} progress`} />
      </div>
      <p className="num mt-1.5 text-[13px] text-muted-foreground">
        {Math.floor(p.progress * 100)}% saved{p.left ? `, ${inr(p.left)} to go` : ""}
      </p>
      {!p.done && (
        <p className="num mt-3 text-sm">
          {p.needed ? (
            <>
              Save <b className="font-semibold">{inr(p.needed)}</b> a month to finish on time.
              {!p.onTrack && g.monthly_contribution > 0
                ? ` Your plan is ${inr(g.monthly_contribution)}.`
                : ""}
            </>
          ) : p.eta ? (
            <>
              At {inr(g.monthly_contribution)} a month, you finish in {formatMonth(p.eta)}.
            </>
          ) : (
            "Add a target date or a monthly amount to see a plan."
          )}
        </p>
      )}
      {g.description && <p className="mt-2 text-[13px] text-muted-foreground">{g.description}</p>}
      <div className="mt-auto flex gap-2 pt-4">
        <OpenButton
          size="sm"
          req={{
            kind: "move",
            move: "saving_in",
            id: g.id,
            name: `Save to ${g.name}`,
            max: cash > 0 ? cash : undefined,
          }}
        >
          Add money
        </OpenButton>
        {g.saved > 0 && (
          <OpenButton
            size="sm"
            variant="outline"
            req={{
              kind: "move",
              move: "saving_out",
              id: g.id,
              name: `Withdraw from ${g.name}`,
              max: g.saved,
            }}
          >
            Withdraw
          </OpenButton>
        )}
      </div>
    </Card>
  );

  return (
    <>
      <PageHead
        title="Savings & Goals"
        sub="Moving money here lowers your cash and raises your savings by the same amount. It is never counted as income or spending."
      >
        <OpenButton req={{ kind: "goal" }}>Add savings goal</OpenButton>
      </PageHead>
      <Stats className="sm:grid-cols-4">
        <Stat label="Total saved" value={inr(sum(f.goals.map((g) => g.saved)))} />
        <Stat label="Still to save" value={inr(sum(open.map((x) => x.p.left)))} />
        <Stat label="Needed each month" value={inr(needed)} note="For goals with a date" />
        <Stat
          label="Monthly surplus"
          value={inr(plan.surplus)}
          note={plan.income ? "Average income minus spending and EMIs" : "Add income to see this"}
          tone={plan.surplus < 0 ? "bad" : undefined}
        />
      </Stats>
      {plan.surplus > 0 && (
        <Card className="mt-5">
          <CardHead title="Suggested split of your monthly surplus" hint={plan.notes.join(" ")} />
          <dl className="num grid grid-cols-2 gap-px overflow-hidden rounded-b-xl border-t bg-border sm:grid-cols-4 [&>div]:bg-card">
            {(
              [
                ["Emergency fund", plan.emergency],
                ["Extra debt repayment", plan.debt],
                ["Savings goals", plan.goals],
                ["Cash buffer", plan.buffer],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="px-5 py-3">
                <dt className="text-[13px] text-muted-foreground">{k}</dt>
                <dd className="font-semibold">{inr(v)}</dd>
              </div>
            ))}
          </dl>
          {needed > plan.goals + plan.emergency && open.length > 0 && (
            <p className="num border-t px-5 py-3 text-sm text-muted-foreground">
              Your goals need {inr(needed)} a month, which is more than this leaves for them. Moving
              a target date or trimming spending closes the gap.
            </p>
          )}
        </Card>
      )}
      {open.length ? (
        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {open.map((x) => (
            <Item key={x.g.id} {...x} />
          ))}
        </div>
      ) : (
        <Card className="mt-5">
          <Empty
            title={done.length ? "No goals in progress" : "No savings goals yet"}
            body="An emergency fund covering three months of essentials is a good first goal."
          >
            <OpenButton req={{ kind: "goal" }}>Add savings goal</OpenButton>
          </Empty>
        </Card>
      )}
      {done.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold">Completed goals</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {done.map((x) => (
              <Item key={x.g.id} {...x} />
            ))}
          </div>
        </>
      )}
      {closed.length > 0 && (
        <p className="mt-8 text-sm text-muted-foreground">
          Closed goals: {closed.map((g) => g.name).join(", ")}.
        </p>
      )}
    </>
  );
}
