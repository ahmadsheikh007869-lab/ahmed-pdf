import {
  AlignLeft,
  Bookmark,
  BookmarkPlus,
  CheckSquare,
  Columns2,
  Contrast,
  Copy,
  Crop,
  Eraser,
  EyeOff,
  FileImage,
  FileOutput,
  FilePenLine,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FileType2,
  GitMerge,
  Globe,
  Grid2x2,
  Hash,
  Image,
  Images,
  Layers,
  LayoutGrid,
  ListOrdered,
  Lock,
  Minimize2,
  PanelTop,
  Pencil,
  PenTool,
  PieChart,
  Presentation,
  RotateCw,
  Scaling,
  ScanText,
  Shuffle,
  SlidersHorizontal,
  Stamp,
  Tags,
  Trash2,
  Type,
  Unlock,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  Pencil,
  Minimize2,
  Trash2,
  GitMerge,
  Copy,
  Crop,
  PenTool,
  FileText,
  FileOutput,
  Shuffle,
  LayoutGrid,
  Bookmark,
  BookmarkPlus,
  Columns2,
  PieChart,
  Type,
  CheckSquare,
  SlidersHorizontal,
  ScanText,
  Lock,
  Unlock,
  Stamp,
  Layers,
  EyeOff,
  FileSpreadsheet,
  Image,
  Images,
  Presentation,
  AlignLeft,
  Globe,
  FileImage,
  FileType2,
  Hash,
  Tags,
  FileSearch,
  Contrast,
  PanelTop,
  Grid2x2,
  ListOrdered,
  FilePenLine,
  Wrench,
  Scaling,
  RotateCw,
  Eraser,
};

interface ToolIconProps {
  iconName: string;
  badgeBg: string;
  iconColor: string;
  size?: 'sm' | 'md' | 'lg';
}

export function ToolIcon({ iconName, badgeBg, iconColor, size = 'md' }: ToolIconProps) {
  const Icon = ICON_MAP[iconName] || FileText;
  const dims =
    size === 'sm' ? 'size-7' : size === 'lg' ? 'size-11' : 'size-9';
  const iconDims =
    size === 'sm' ? 'size-3.5' : size === 'lg' ? 'size-5' : 'size-[18px]';

  return (
    <span
      className={`${dims} rounded-full inline-flex items-center justify-center shrink-0`}
      style={{ backgroundColor: badgeBg, color: iconColor }}
      aria-hidden="true"
    >
      <Icon className={iconDims} strokeWidth={2} />
    </span>
  );
}
