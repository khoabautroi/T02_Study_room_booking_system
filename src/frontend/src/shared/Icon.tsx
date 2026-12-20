import { View } from "react-native";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import Bell from "lucide-react-native/icons/bell";
import CalendarCheck from "lucide-react-native/icons/calendar-check";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import CalendarX from "lucide-react-native/icons/calendar-x";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import CircleQuestionMark from "lucide-react-native/icons/circle-question-mark";
import CircleX from "lucide-react-native/icons/circle-x";
import Clock3 from "lucide-react-native/icons/clock-3";
import Compass from "lucide-react-native/icons/compass";
import FilterX from "lucide-react-native/icons/filter-x";
import History from "lucide-react-native/icons/history";
import ListChecks from "lucide-react-native/icons/list-checks";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import LockKeyholeOpen from "lucide-react-native/icons/lock-keyhole-open";
import LogIn from "lucide-react-native/icons/log-in";
import LogOut from "lucide-react-native/icons/log-out";
import Mail from "lucide-react-native/icons/mail";
import Monitor from "lucide-react-native/icons/monitor";
import Pencil from "lucide-react-native/icons/pencil";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Save from "lucide-react-native/icons/save";
import Search from "lucide-react-native/icons/search";
import Settings from "lucide-react-native/icons/settings";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import Trash2 from "lucide-react-native/icons/trash-2";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import UserRound from "lucide-react-native/icons/user-round";
import UserRoundPlus from "lucide-react-native/icons/user-round-plus";
import UsersRound from "lucide-react-native/icons/users-round";
import Wrench from "lucide-react-native/icons/wrench";
import X from "lucide-react-native/icons/x";

// Import only the glyphs used by StudySpace. Each action has the same icon across roles.
const icons = {
  discover: Compass,
  bookings: CalendarDays,
  notifications: Bell,
  profile: UserRound,
  login: LogIn,
  logout: LogOut,
  email: Mail,
  verify: ShieldCheck,
  close: X,
  back: ArrowLeft,
  open: ChevronRight,
  expand: ChevronDown,
  collapse: ChevronUp,
  search: Search,
  filters: SlidersHorizontal,
  clearFilters: FilterX,
  check: Check,
  refresh: RefreshCw,
  history: History,
  reserve: CalendarPlus,
  confirmBooking: CalendarCheck,
  cancelBooking: CalendarX,
  release: CircleX,
  addMember: UserRoundPlus,
  edit: Pencil,
  remove: Trash2,
  add: Plus,
  save: Save,
  maintenance: Wrench,
  inspect: ListChecks,
  lock: LockKeyhole,
  unlock: LockKeyholeOpen,
  help: CircleQuestionMark,
  settings: Settings,
  time: Clock3,
  group: UsersRound,
  equipment: Monitor,
  urgent: TriangleAlert,
};

export type IconName = keyof typeof icons;

type IconProps = { name: IconName; color?: string; size?: number; active?: boolean };

export function Icon({ name, color = "#536177", size = 20, active = false }: IconProps) {
  const Glyph = icons[name];
  // The parent control supplies the spoken label. Its icon is never a second focus target.
  return (
    <View pointerEvents="none" accessible={false} aria-hidden={true}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Glyph size={size} color={color} strokeWidth={active ? 2.5 : 2} />
    </View>
  );
}
