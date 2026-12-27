import * as L from "lucide-react";

export const ICONS: Record<string, L.LucideIcon> = {
  "shopping-basket": L.ShoppingBasket,
  "shopping-bag": L.ShoppingBag,
  home: L.House,
  zap: L.Zap,
  bus: L.Bus,
  fuel: L.Fuel,
  "heart-pulse": L.HeartPulse,
  "graduation-cap": L.GraduationCap,
  clapperboard: L.Clapperboard,
  plane: L.Plane,
  smartphone: L.Smartphone,
  landmark: L.Landmark,
  sparkles: L.Sparkles,
  tv: L.Tv,
  sofa: L.Sofa,
  circle: L.Circle,
  briefcase: L.Briefcase,
  laptop: L.Laptop,
  store: L.Store,
  "trending-up": L.TrendingUp,
  percent: L.Percent,
  utensils: L.Utensils,
  coffee: L.Coffee,
  dumbbell: L.Dumbbell,
  baby: L.Baby,
  "paw-print": L.PawPrint,
  gift: L.Gift,
  wrench: L.Wrench,
  car: L.Car,
  bike: L.Bike,
  book: L.Book,
  music: L.Music,
  shirt: L.Shirt,
  droplets: L.Droplets,
  shield: L.Shield,
  "hand-heart": L.HandHeart,
  gem: L.Gem,
  leaf: L.Leaf,
  wallet: L.Wallet,
  coins: L.Coins,
};

const TYPE: Record<string, L.LucideIcon> = {
  lend: L.HandCoins,
  borrow: L.Landmark,
  principal_in: L.ArrowDownLeft,
  principal_out: L.ArrowUpRight,
  saving_in: L.PiggyBank,
  saving_out: L.PiggyBank,
  asset_buy: L.Gem,
  asset_sell: L.Gem,
  liability_pay: L.CreditCard,
};

export function CatIcon({
  name,
  type,
  className,
}: {
  name?: string | null;
  type?: string;
  className?: string;
}) {
  const I = (type && TYPE[type]) || ICONS[name ?? ""] || L.Circle;

  return (
    <span
      className={
        "grid size-9 shrink-0 place-items-center rounded-full bg-soft text-soft-foreground " +
        (className ?? "")
      }
    >
      <I className="size-4" aria-hidden />
    </span>
  );
}
