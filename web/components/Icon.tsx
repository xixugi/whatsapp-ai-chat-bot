import {
  Activity,
  ArrowRight,
  Check,
  ChevronRight,
  KeyRound,
  LogOut,
  Menu,
  MessageCircleMore,
  Moon,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Users,
} from "lucide-react";

export type IconName =
  | "activity"
  | "arrow"
  | "chat"
  | "check"
  | "chevron"
  | "connection"
  | "key"
  | "logout"
  | "menu"
  | "moon"
  | "phone"
  | "search"
  | "settings"
  | "admin"
  | "spark"
  | "sun"
  | "users";

const icons = {
  activity: Activity,
  arrow: ArrowRight,
  chat: MessageCircleMore,
  check: Check,
  chevron: ChevronRight,
  connection: Radio,
  key: KeyRound,
  logout: LogOut,
  menu: Menu,
  moon: Moon,
  phone: Smartphone,
  search: Search,
  settings: Settings,
  admin: ShieldCheck,
  spark: Sparkles,
  sun: Sun,
  users: Users,
};

export function Icon({
  name,
  className = "size-5",
}: {
  name: IconName;
  className?: string;
}) {
  const Component = icons[name];
  return <Component aria-hidden="true" className={className} strokeWidth={1.8} />;
}
