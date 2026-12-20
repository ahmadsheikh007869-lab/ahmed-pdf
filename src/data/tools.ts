export type ToolId =
  | 'pdf-editor'
  | 'compress'
  | 'delete-pages'
  | 'merge'
  | 'split'
  | 'crop'
  | 'fill-sign'
  | 'pdf-to-word'
  | 'extract-pages'
  | 'alternate-mix'
  | 'organize'
  | 'split-by-pages'
  | 'split-by-bookmarks'
  | 'split-in-half'
  | 'split-by-size'
  | 'split-by-text'
  | 'create-forms'
  | 'deskew'
  | 'ocr'
  | 'protect'
  | 'unlock'
  | 'watermark'
  | 'flatten'
  | 'redact'
  | 'pdf-to-excel'
  | 'pdf-to-jpg'
  | 'pdf-to-ppt'
  | 'pdf-to-text'
  | 'html-to-pdf'
  | 'jpg-to-pdf'
  | 'word-to-pdf'
  | 'bates-numbering'
  | 'create-bookmarks'
  | 'edit-metadata'
  | 'extract-images'
  | 'extract-text'
  | 'grayscale'
  | 'header-footer'
  | 'n-up'
  | 'page-numbers'
  | 'rename'
  | 'repair'
  | 'resize'
  | 'rotate'
  | 'remove-annotations';

export interface ToolDefinition {
  id: ToolId;
  title: string;
  description: string;
  iconName: string;
  badgeBg: string;
  iconColor: string;
  multipleFiles?: boolean;
  acceptsImages?: boolean;
  badgeLabel?: string;
}

export interface CategoryGroup {
  id: string;
  label: string;
  headingColor: string;
  toolIds: ToolId[];
}

export const TOOLS: Record<ToolId, ToolDefinition> = {
  'pdf-editor': {
    id: 'pdf-editor',
    title: 'PDF Editor',
    description:
      'Edit PDF files for free. Fill & sign PDF. Add text, links, images and shapes. Edit existing PDF text. Annotate PDF',
    iconName: 'Pencil',
    badgeBg: '#e2f1fc',
    iconColor: '#1f85de',
  },
  compress: {
    id: 'compress',
    title: 'Compress',
    description: 'Reduce the size of your PDF',
    iconName: 'Minimize2',
    badgeBg: '#fde7e4',
    iconColor: '#d45547',
  },
  'delete-pages': {
    id: 'delete-pages',
    title: 'Delete Pages',
    description: 'Remove pages from a PDF document',
    iconName: 'Trash2',
    badgeBg: '#e2f1fc',
    iconColor: '#1f85de',
  },
  merge: {
    id: 'merge',
    title: 'Merge',
    description: 'Combine multiple PDFs and images into one',
    iconName: 'GitMerge',
    badgeBg: '#e1f6ea',
    iconColor: '#2e9e66',
    multipleFiles: true,
    acceptsImages: true,
  },
  split: {
    id: 'split',
    title: 'Split',
    description: 'Split specific page ranges or extract every page into a separate document',
    iconName: 'Copy',
    badgeBg: '#eaf6db',
    iconColor: '#6ca32e',
  },
  crop: {
    id: 'crop',
    title: 'Crop',
    description: 'Trim PDF margins, change PDF page size',
    iconName: 'Crop',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'fill-sign': {
    id: 'fill-sign',
    title: 'Fill & Sign',
    description: 'Add signature to PDF. Fill out PDF forms',
    iconName: 'PenTool',
    badgeBg: '#e2f1fc',
    iconColor: '#1f85de',
  },
  'pdf-to-word': {
    id: 'pdf-to-word',
    title: 'PDF To Word',
    description: 'Convert from PDF to DOC online',
    iconName: 'FileText',
    badgeBg: '#fce8dc',
    iconColor: '#d4732b',
  },
  'extract-pages': {
    id: 'extract-pages',
    title: 'Extract Pages',
    description: 'Get a new document containing only the desired pages',
    iconName: 'FileOutput',
    badgeBg: '#eaf6db',
    iconColor: '#6ca32e',
  },
  'alternate-mix': {
    id: 'alternate-mix',
    title: 'Alternate & Mix',
    description: 'Mixes pages from 2 or more documents, alternating between them',
    iconName: 'Shuffle',
    badgeBg: '#e1f6ea',
    iconColor: '#2e9e66',
    multipleFiles: true,
  },
  organize: {
    id: 'organize',
    title: 'Organize',
    description: 'Arrange and reorder PDF pages',
    iconName: 'LayoutGrid',
    badgeBg: '#e1f6ea',
    iconColor: '#2e9e66',
  },
  'split-by-pages': {
    id: 'split-by-pages',
    title: 'Split By Pages',
    description: 'Split specific page ranges or extract every page into a separate document',
    iconName: 'Copy',
    badgeBg: '#eaf6db',
    iconColor: '#6ca32e',
  },
  'split-by-bookmarks': {
    id: 'split-by-bookmarks',
    title: 'Split By Bookmarks',
    description:
      'Extract chapters to separate documents based on the bookmarks in the table of contents',
    iconName: 'Bookmark',
    badgeBg: '#eaf6db',
    iconColor: '#6ca32e',
  },
  'split-in-half': {
    id: 'split-in-half',
    title: 'Split In Half',
    description: 'Split two page layout scans, A3 to double A4 or A4 to double A5',
    iconName: 'Columns2',
    badgeBg: '#eaf6db',
    iconColor: '#6ca32e',
  },
  'split-by-size': {
    id: 'split-by-size',
    title: 'Split By Size',
    description: 'Get multiple smaller documents with specific file sizes',
    iconName: 'PieChart',
    badgeBg: '#eaf6db',
    iconColor: '#6ca32e',
  },
  'split-by-text': {
    id: 'split-by-text',
    title: 'Split By Text',
    description: 'Extract separate documents when specific text changes from page to page',
    iconName: 'Type',
    badgeBg: '#eaf6db',
    iconColor: '#6ca32e',
  },
  'create-forms': {
    id: 'create-forms',
    title: 'Create Forms',
    description: 'Free PDF forms creator. Make existing PDF documents fillable',
    iconName: 'CheckSquare',
    badgeBg: '#e2f1fc',
    iconColor: '#1f85de',
  },
  deskew: {
    id: 'deskew',
    title: 'Deskew',
    description: 'Automatically straighten and deskew scanned PDF pages',
    iconName: 'SlidersHorizontal',
    badgeBg: '#fde7e4',
    iconColor: '#d45547',
  },
  ocr: {
    id: 'ocr',
    title: 'OCR',
    description: 'Convert PDF scans to searchable text and PDFs. Extract text from scans',
    iconName: 'ScanText',
    badgeBg: '#fde7e4',
    iconColor: '#d45547',
  },
  protect: {
    id: 'protect',
    title: 'Protect',
    description: 'Protect file with password and permissions',
    iconName: 'Lock',
    badgeBg: '#e5ecf2',
    iconColor: '#4d6780',
  },
  unlock: {
    id: 'unlock',
    title: 'Unlock',
    description: 'Remove restrictions and password from PDF files',
    iconName: 'Unlock',
    badgeBg: '#e5ecf2',
    iconColor: '#4d6780',
  },
  watermark: {
    id: 'watermark',
    title: 'Watermark',
    description: 'Add image or text watermark to PDF documents',
    iconName: 'Stamp',
    badgeBg: '#e5ecf2',
    iconColor: '#4d6780',
  },
  flatten: {
    id: 'flatten',
    title: 'Flatten',
    description: 'Makes fillable PDFs read-only. Print & scan in one step',
    iconName: 'Layers',
    badgeBg: '#e5ecf2',
    iconColor: '#4d6780',
  },
  redact: {
    id: 'redact',
    title: 'Redact',
    description: 'Permanently black out text, images and other sensitive content',
    iconName: 'EyeOff',
    badgeBg: '#e5ecf2',
    iconColor: '#4d6780',
    badgeLabel: 'New',
  },
  'pdf-to-excel': {
    id: 'pdf-to-excel',
    title: 'PDF To Excel',
    description: 'Convert PDF to Excel or CSV online for free. Extract table data from PDF',
    iconName: 'FileSpreadsheet',
    badgeBg: '#fce8dc',
    iconColor: '#d4732b',
  },
  'pdf-to-jpg': {
    id: 'pdf-to-jpg',
    title: 'PDF To JPG',
    description: 'Get PDF pages converted to JPG, PNG or TIFF images',
    iconName: 'Image',
    badgeBg: '#fce8dc',
    iconColor: '#d4732b',
  },
  'pdf-to-ppt': {
    id: 'pdf-to-ppt',
    title: 'PDF To PPT',
    description: 'Convert PDF to PowerPoint online',
    iconName: 'Presentation',
    badgeBg: '#fce8dc',
    iconColor: '#d4732b',
  },
  'pdf-to-text': {
    id: 'pdf-to-text',
    title: 'PDF To Text',
    description: 'Copies all text from the PDF document and extracts it to a separate text file',
    iconName: 'AlignLeft',
    badgeBg: '#fce8dc',
    iconColor: '#d4732b',
  },
  'html-to-pdf': {
    id: 'html-to-pdf',
    title: 'HTML to PDF',
    description: 'Convert web pages or HTML markup files into clean PDF documents',
    iconName: 'Globe',
    badgeBg: '#ede9fe',
    iconColor: '#7c3aed',
  },
  'jpg-to-pdf': {
    id: 'jpg-to-pdf',
    title: 'JPG to PDF',
    description: 'Convert JPG, PNG, and WebP images into a single PDF document',
    iconName: 'FileImage',
    badgeBg: '#ede9fe',
    iconColor: '#7c3aed',
    multipleFiles: true,
    acceptsImages: true,
  },
  'word-to-pdf': {
    id: 'word-to-pdf',
    title: 'Word to PDF',
    description: 'Create PDF files from Word (.docx) documents while preserving layout',
    iconName: 'FileType2',
    badgeBg: '#ede9fe',
    iconColor: '#7c3aed',
  },
  'bates-numbering': {
    id: 'bates-numbering',
    title: 'Bates Numbering',
    description: 'Stamp sequential Bates identifiers across legal and archive PDF pages',
    iconName: 'Hash',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'create-bookmarks': {
    id: 'create-bookmarks',
    title: 'Create Bookmarks',
    description: 'Build clickable PDF table-of-contents bookmarks and chapter outlines',
    iconName: 'BookmarkPlus',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'edit-metadata': {
    id: 'edit-metadata',
    title: 'Edit Metadata',
    description: 'View and update PDF Title, Author, Subject, and Keywords properties',
    iconName: 'Tags',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'extract-images': {
    id: 'extract-images',
    title: 'Extract Images',
    description: 'Extract all embedded raster images from your PDF into JPG or PNG files',
    iconName: 'Images',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'extract-text': {
    id: 'extract-text',
    title: 'Extract Text',
    description: 'Pull clean readable text from every PDF page for reuse or search',
    iconName: 'FileSearch',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  grayscale: {
    id: 'grayscale',
    title: 'Grayscale',
    description: 'Convert colored PDF pages and images to crisp black-and-white grayscale',
    iconName: 'Contrast',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'header-footer': {
    id: 'header-footer',
    title: 'Header & Footer',
    description: 'Apply custom page headers and footers across all pages of your PDF',
    iconName: 'PanelTop',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'n-up': {
    id: 'n-up',
    title: 'N-up',
    description: 'Combine multiple PDF pages onto a single sheet (2-up, 4-up, 6-up, 9-up)',
    iconName: 'Grid2x2',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'page-numbers': {
    id: 'page-numbers',
    title: 'Page Numbers',
    description: 'Add customizable page numbering to PDF headers or footers',
    iconName: 'ListOrdered',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  rename: {
    id: 'rename',
    title: 'Rename',
    description: 'Inspect document contents and export with a clean renamed filename',
    iconName: 'FilePenLine',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  repair: {
    id: 'repair',
    title: 'Repair',
    description: 'Rebuild xref tables and recover damaged or malformed PDF documents',
    iconName: 'Wrench',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  resize: {
    id: 'resize',
    title: 'Resize',
    description: 'Scale PDF pages to standard A4, Letter, Legal, or custom paper sizes',
    iconName: 'Scaling',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  rotate: {
    id: 'rotate',
    title: 'Rotate',
    description: 'Rotate specific or all PDF pages 90°, 180°, or 270° permanently',
    iconName: 'RotateCw',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
  'remove-annotations': {
    id: 'remove-annotations',
    title: 'Remove Annotations',
    description: 'Strip comments, highlights, sticky notes, and form markup from PDF',
    iconName: 'Eraser',
    badgeBg: '#fce6f4',
    iconColor: '#c44594',
  },
};

export const CATEGORIES: CategoryGroup[] = [
  {
    id: 'popular',
    label: 'MOST POPULAR',
    headingColor: '#136bb8',
    toolIds: [
      'pdf-editor',
      'compress',
      'delete-pages',
      'merge',
      'split',
      'crop',
      'fill-sign',
      'pdf-to-word',
      'extract-pages',
    ],
  },
  {
    id: 'merge',
    label: 'MERGE',
    headingColor: '#1f7a4d',
    toolIds: ['alternate-mix', 'merge', 'organize'],
  },
  {
    id: 'split',
    label: 'SPLIT',
    headingColor: '#4f7d1d',
    toolIds: [
      'extract-pages',
      'split-by-pages',
      'split-by-bookmarks',
      'split-in-half',
      'split-by-size',
      'split-by-text',
    ],
  },
  {
    id: 'edit-sign',
    label: 'EDIT & SIGN',
    headingColor: '#136bb8',
    toolIds: ['pdf-editor', 'fill-sign', 'create-forms', 'delete-pages'],
  },
  {
    id: 'compress-scans',
    label: 'COMPRESS & SCANS',
    headingColor: '#b83c30',
    toolIds: ['compress', 'deskew', 'ocr'],
  },
  {
    id: 'security',
    label: 'SECURITY',
    headingColor: '#3b5369',
    toolIds: ['protect', 'unlock', 'watermark', 'flatten', 'redact'],
  },
  {
    id: 'convert-from-pdf',
    label: 'CONVERT FROM PDF',
    headingColor: '#b3591b',
    toolIds: ['pdf-to-excel', 'pdf-to-jpg', 'pdf-to-ppt', 'pdf-to-text', 'pdf-to-word'],
  },
  {
    id: 'convert-to-pdf',
    label: 'CONVERT TO PDF',
    headingColor: '#6d28d9',
    toolIds: ['html-to-pdf', 'jpg-to-pdf', 'word-to-pdf'],
  },
  {
    id: 'other',
    label: 'OTHER',
    headingColor: '#a6337a',
    toolIds: [
      'bates-numbering',
      'create-bookmarks',
      'crop',
      'edit-metadata',
      'extract-images',
      'extract-text',
      'grayscale',
      'header-footer',
      'n-up',
      'page-numbers',
      'rename',
      'repair',
      'resize',
      'rotate',
      'remove-annotations',
    ],
  },
];
