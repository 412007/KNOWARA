import {
  Atom,
  Compass,
  Globe,
  GraduationCap,
  HeartPulse,
  Landmark,
  Newspaper,
  Palette,
  Scale,
  Sparkles,
  TrendingUp,
  Trophy,
} from "lucide-react";

const ICON_MAP = {
  Sparkles,
  Globe,
  Landmark,
  Atom,
  Compass,
  GraduationCap,
  Newspaper,
  Palette,
  HeartPulse,
  TrendingUp,
  Trophy,
  Scale,
};

export function CategoryIcon({
  name,
  className = "h-5 w-5",
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name as keyof typeof ICON_MAP] ?? Globe;
  return <Icon className={className} />;
}
