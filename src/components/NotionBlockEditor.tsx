import React, { useEffect, useRef, useState } from 'react';
import {
  CalloutTone,
  ExperimentStatus,
  ReviewBlock,
  ReviewBlockType,
  ReviewKind,
} from '../types';
import { compressImageToDataUrl } from '../utils/analytics';

interface NotionBlockEditorProps {
  kind: ReviewKind;
  blocks: ReviewBlock[];
  onChange: (nextBlocks: ReviewBlock[]) => void;
  onZoomImage: (src: string) => void;
  onNotify?: (msg: string) => void;
}

interface BlockOption {
  type: ReviewBlockType;
  label: string;
  short: string;
  desc: string;
  keywords: string[];
}

const BLOCK_OPTIONS: BlockOption[] = [
  {
    type: 'text',
    label: 'Text / Thought',
    short: 'Aa',
    desc: 'Free-form paragraph for your mind & market read',
    keywords: ['text', 'paragraph', 'mind', 'note', 'p'],
  },
  {
    type: 'h1',
    label: 'Heading 1',
    short: 'H1',
    desc: 'Large section title',
    keywords: ['h1', 'heading', 'title'],
  },
  {
    type: 'h2',
    label: 'Heading 2',
    short: 'H2',
    desc: 'Medium section header',
    keywords: ['h2', 'heading', 'subtitle'],
  },
  {
    type: 'h3',
    label: 'Heading 3',
    short: 'H3',
    desc: 'Small subsection header',
    keywords: ['h3', 'heading', 'small'],
  },
  {
    type: 'image',
    label: 'Chart Image',
    short: 'IMG',
    desc: 'Paste (Ctrl+V) or upload a chart screenshot with caption',
    keywords: ['image', 'chart', 'picture', 'screenshot', 'img', 'photo'],
  },
  {
    type: 'experiment',
    label: 'Trading Experiment',
    short: 'EXP',
    desc: 'Track a hypothesis, rule tweak, status & live results',
    keywords: ['experiment', 'test', 'hypothesis', 'edge', 'lab', 'exp'],
  },
  {
    type: 'todo',
    label: 'To-Do Checklist',
    short: '[x]',
    desc: 'Actionable checklist item',
    keywords: ['todo', 'check', 'task', 'action'],
  },
  {
    type: 'bullet',
    label: 'Bulleted List',
    short: '•',
    desc: 'Simple bullet point',
    keywords: ['bullet', 'list', 'ul'],
  },
  {
    type: 'numbered',
    label: 'Numbered List',
    short: '1.',
    desc: 'Ordered step or sequence',
    keywords: ['number', 'numbered', 'ol', 'step'],
  },
  {
    type: 'callout',
    label: 'Callout Box',
    short: '!',
    desc: 'Highlight key rule, edge insight, or emotional warning',
    keywords: ['callout', 'box', 'highlight', 'alert', 'note'],
  },
  {
    type: 'toggle',
    label: 'Toggle List',
    short: '▸',
    desc: 'Collapsible heading with expandable notes inside',
    keywords: ['toggle', 'collapse', 'dropdown', 'details'],
  },
  {
    type: 'quote',
    label: 'Quote / Anchor',
    short: '“',
    desc: 'Mental anchor or core trading principle',
    keywords: ['quote', 'blockquote', 'anchor', 'rule'],
  },
  {
    type: 'divider',
    label: 'Divider',
    short: '—',
    desc: 'Visual horizontal separator',
    keywords: ['divider', 'line', 'hr', 'separator'],
  },
];

const CALLOUT_TONES: {
  id: CalloutTone;
  label: string;
  boxClass: string;
  badgeClass: string;
}[] = [
  {
    id: 'cyan',
    label: 'Insight',
    boxClass: 'bg-sky-500/10 border-sky-500/30',
    badgeClass: 'text-sky-300 bg-sky-500/20 border-sky-500/40',
  },
  {
    id: 'emerald',
    label: 'Edge',
    boxClass: 'bg-emerald-500/10 border-emerald-500/30',
    badgeClass: 'text-emerald-300 bg-emerald-500/20 border-emerald-500/40',
  },
  {
    id: 'amber',
    label: 'Caution',
    boxClass: 'bg-amber-500/10 border-amber-500/30',
    badgeClass: 'text-amber-300 bg-amber-500/20 border-amber-500/40',
  },
  {
    id: 'rose',
    label: 'Mistake',
    boxClass: 'bg-rose-500/10 border-rose-500/30',
    badgeClass: 'text-rose-300 bg-rose-500/20 border-rose-500/40',
  },
];

const EXPERIMENT_STATUSES: {
  id: ExperimentStatus;
  className: string;
}[] = [
  {
    id: 'Testing',
    className: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  {
    id: 'Validated',
    className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  {
    id: 'Rejected',
    className: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
];

const MAX_IMAGES_PER_REVIEW = 4;
const MAX_IMAGE_CHARS = 240000;

export function createBlock(
  type: ReviewBlockType = 'text',
  overrides: Partial<ReviewBlock> = {}
): ReviewBlock {
  const id = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const base: ReviewBlock = {
    id,
    type,
    content: '',
  };
  if (type === 'todo') base.checked = false;
  if (type === 'callout') base.tone = 'cyan';
  if (type === 'toggle') {
    base.open = true;
    base.details = '';
  }
  if (type === 'image') {
    base.caption = '';
    base.imageData = '';
  }
  if (type === 'experiment') {
    base.status = 'Testing';
    base.caption = '';
    base.details = '';
  }
  return { ...base, ...overrides };
}

export function buildTemplateBlocks(template: 'daily' | 'weekly' | 'experiment'): ReviewBlock[] {
  if (template === 'daily') {
    return [
      createBlock('h2', { content: 'Market Context & Pre-Session Plan' }),
      createBlock('callout', {
        tone: 'cyan',
        content: 'Key HTF levels, bias, and the exact setup I am waiting for today...',
      }),
      createBlock('h2', { content: 'Chart Snapshots & Execution Read' }),
      createBlock('image', {
        caption: 'Paste chart with Ctrl+V anywhere or upload screenshot here',
      }),
      createBlock('h2', { content: 'Mindset & What Was Going Through My Head' }),
      createBlock('text', {
        content: '',
      }),
      createBlock('experiment', {
        status: 'Testing',
        content: 'Session Experiment: e.g. Wait for 5m candle close before entry',
        caption: 'Rule change: No market orders during first 3 minutes after NY Open',
        details: 'Result & observations from today...',
      }),
      createBlock('h3', { content: 'Action Items for Next Session' }),
      createBlock('todo', { content: 'Review best A+ setup screenshot before tomorrow open' }),
      createBlock('todo', { content: 'Respect daily loss limit and max trade count' }),
    ];
  }
  if (template === 'weekly') {
    return [
      createBlock('h2', { content: 'Weekly Executive Summary' }),
      createBlock('callout', {
        tone: 'emerald',
        content: 'Biggest win this week (process or mindset) & main leak to eliminate next week...',
      }),
      createBlock('h2', { content: 'Key Charts of the Week' }),
      createBlock('image', {
        caption: 'Paste A+ trade chart or weekly HTF structure (Ctrl+V)',
      }),
      createBlock('h2', { content: 'Trading Experiments & Edge Lab' }),
      createBlock('experiment', {
        status: 'Testing',
        content: 'Weekly Hypothesis: e.g. Scaling 50% at 1.5R and trailing runner to liquidity',
        caption: 'Parameter tested across all NY AM sessions this week',
        details: 'Sample size, R-multiple impact, and whether to keep or reject...',
      }),
      createBlock('toggle', {
        open: true,
        content: 'Deep Dive: Psychological Patterns & Tilt Triggers',
        details: 'Write freely about patience, FOMO, sizing comfort, and energy levels...',
      }),
      createBlock('h3', { content: 'Next Week Focus Checklist' }),
      createBlock('todo', { content: 'Lock in top 1–2 highest expectancy setups only' }),
      createBlock('todo', { content: 'Audit commissions and avoid low-volume chop hours' }),
    ];
  }
  return [
    createBlock('experiment', {
      status: 'Testing',
      content: 'Hypothesis: What specific edge or rule adjustment am I testing?',
      caption: 'Exact rule / condition to execute consistently',
      details: 'Log outcomes, charts, and data points here...',
    }),
  ];
}

async function compressChartImage(file: File | Blob): Promise<string> {
  let dataUrl = await compressImageToDataUrl(file, 1100, 0.68);
  if (dataUrl.length > MAX_IMAGE_CHARS) {
    dataUrl = await compressImageToDataUrl(file, 820, 0.52);
  }
  if (dataUrl.length > MAX_IMAGE_CHARS) {
    dataUrl = await compressImageToDataUrl(file, 640, 0.42);
  }
  return dataUrl;
}

function AutoTextarea({
  value,
  onChange,
  onKeyDown,
  placeholder,
  className,
  inputRef,
  rows = 1,
}: {
  value: string;
  onChange: (val: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  className?: string;
  inputRef?: (el: HTMLTextAreaElement | null) => void;
  rows?: number;
}) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 26)}px`;
  }, [value]);

  return (
    <textarea
      ref={(el) => {
        localRef.current = el;
        if (inputRef) inputRef(el);
      }}
      rows={rows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`w-full bg-transparent resize-none overflow-hidden focus:outline-none ${className || ''}`}
    />
  );
}

export const NotionBlockEditor: React.FC<NotionBlockEditorProps> = ({
  kind,
  blocks,
  onChange,
  onZoomImage,
  onNotify,
}) => {
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [slashBlockId, setSlashBlockId] = useState<string | null>(null);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);
  const [openMenuBlockId, setOpenMenuBlockId] = useState<string | null>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const inputRefs = useRef<Record<string, HTMLElement | null>>({});
  const hiddenImageInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetBlockIdRef = useRef<string | null>(null);

  const focusBlock = (id: string) => {
    window.setTimeout(() => {
      const el = inputRefs.current[id];
      if (el) {
        el.focus();
      }
    }, 20);
  };

  const countImages = (list: ReviewBlock[]) =>
    list.filter((b) => b.type === 'image' && Boolean(b.imageData)).length;

  const updateBlock = (id: string, patch: Partial<ReviewBlock>) => {
    onChange(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const insertBlockAfter = (afterId: string | null, newBlock: ReviewBlock) => {
    if (!afterId) {
      onChange([...blocks, newBlock]);
    } else {
      const idx = blocks.findIndex((b) => b.id === afterId);
      if (idx === -1) {
        onChange([...blocks, newBlock]);
      } else {
        const next = [...blocks];
        next.splice(idx + 1, 0, newBlock);
        onChange(next);
      }
    }
    if (newBlock.type !== 'divider' && newBlock.type !== 'image') {
      focusBlock(newBlock.id);
    }
  };

  const deleteBlock = (id: string) => {
    const idx = blocks.findIndex((b) => b.id === id);
    const remaining = blocks.filter((b) => b.id !== id);
    if (remaining.length === 0) {
      const fresh = createBlock('text');
      onChange([fresh]);
      focusBlock(fresh.id);
      return;
    }
    onChange(remaining);
    const prevBlock = remaining[Math.max(0, idx - 1)];
    if (prevBlock) focusBlock(prevBlock.id);
  };

  const moveBlock = (id: string, dir: -1 | 1) => {
    const idx = blocks.findIndex((b) => b.id === id);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= blocks.length) return;
    const next = [...blocks];
    const [item] = next.splice(idx, 1);
    next.splice(nextIdx, 0, item);
    onChange(next);
  };

  const duplicateBlock = (block: ReviewBlock) => {
    if (block.type === 'image' && block.imageData && countImages(blocks) >= MAX_IMAGES_PER_REVIEW) {
      onNotify?.(`Max ${MAX_IMAGES_PER_REVIEW} chart images per review for fast cloud sync.`);
      return;
    }
    const copy = createBlock(block.type, {
      ...block,
      id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    });
    insertBlockAfter(block.id, copy);
  };

  const convertBlockType = (id: string, nextType: ReviewBlockType) => {
    const target = blocks.find((b) => b.id === id);
    if (!target) return;
    const strippedContent = target.content.startsWith('/') ? '' : target.content;
    const freshDefaults = createBlock(nextType, {
      id: target.id,
      content: nextType === 'divider' || nextType === 'image' ? '' : strippedContent,
    });
    if (nextType === 'image' && target.imageData) {
      freshDefaults.imageData = target.imageData;
    }
    if (nextType === 'callout') {
      freshDefaults.tone = target.tone || 'cyan';
    }
    if (nextType === 'experiment') {
      freshDefaults.status = target.status || 'Testing';
      freshDefaults.caption = target.caption || '';
      freshDefaults.details = target.details || '';
    }
    if (nextType === 'toggle') {
      freshDefaults.open = true;
      freshDefaults.details = target.details || '';
    }
    onChange(blocks.map((b) => (b.id === id ? freshDefaults : b)));
    setSlashBlockId(null);
    setSlashQuery('');
    setOpenMenuBlockId(null);
    if (nextType === 'image') {
      uploadTargetBlockIdRef.current = id;
    } else if (nextType !== 'divider') {
      focusBlock(id);
    }
  };

  const handleImageFiles = async (files: File[], targetBlockId?: string | null) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    let currentBlocks = [...blocks];
    let addedCount = 0;

    for (const file of imageFiles) {
      const existingCount = countImages(currentBlocks);
      const replacingExistingImage =
        targetBlockId &&
        currentBlocks.some((b) => b.id === targetBlockId && b.type === 'image' && b.imageData);

      if (!replacingExistingImage && existingCount >= MAX_IMAGES_PER_REVIEW) {
        onNotify?.(`Limit reached: max ${MAX_IMAGES_PER_REVIEW} chart screenshots per review.`);
        break;
      }

      try {
        const dataUrl = await compressChartImage(file);
        if (dataUrl.length > MAX_IMAGE_CHARS) {
          onNotify?.('Chart image is too large even after compression. Try a smaller crop.');
          continue;
        }

        if (targetBlockId && addedCount === 0) {
          const idx = currentBlocks.findIndex((b) => b.id === targetBlockId);
          if (idx !== -1 && currentBlocks[idx].type === 'image') {
            currentBlocks[idx] = {
              ...currentBlocks[idx],
              imageData: dataUrl,
            };
            addedCount += 1;
            continue;
          }
        }

        const emptyImageIdx = currentBlocks.findIndex(
          (b) => b.type === 'image' && !b.imageData
        );
        if (emptyImageIdx !== -1) {
          currentBlocks[emptyImageIdx] = {
            ...currentBlocks[emptyImageIdx],
            imageData: dataUrl,
          };
        } else {
          const newImgBlock = createBlock('image', {
            imageData: dataUrl,
            caption: '',
          });
          const anchorId = focusedBlockId || currentBlocks[currentBlocks.length - 1]?.id || null;
          const idx = anchorId ? currentBlocks.findIndex((b) => b.id === anchorId) : -1;
          if (idx !== -1) {
            currentBlocks.splice(idx + 1, 0, newImgBlock);
          } else {
            currentBlocks.push(newImgBlock);
          }
        }
        addedCount += 1;
      } catch {
        onNotify?.('Could not read pasted image.');
      }
    }

    if (addedCount > 0) {
      onChange(currentBlocks);
      onNotify?.(
        addedCount === 1
          ? 'Chart screenshot added to review'
          : `${addedCount} chart screenshots added to review`
      );
    }
  };

  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void handleImageFiles(imageFiles, focusedBlockId);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) {
      void handleImageFiles(files, focusedBlockId);
    }
  };

  const filteredSlashOptions = BLOCK_OPTIONS.filter((opt) => {
    const q = slashQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      opt.label.toLowerCase().includes(q) ||
      opt.desc.toLowerCase().includes(q) ||
      opt.keywords.some((k) => k.includes(q))
    );
  });

  const handleContentChange = (block: ReviewBlock, val: string) => {
    updateBlock(block.id, { content: val });
    if (val.startsWith('/') && val.length <= 24 && !val.includes('\n')) {
      setSlashBlockId(block.id);
      setSlashQuery(val.slice(1));
      setSlashIndex(0);
    } else if (slashBlockId === block.id) {
      setSlashBlockId(null);
      setSlashQuery('');
    }
  };

  const handleBlockKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    block: ReviewBlock,
    isSingleLine: boolean
  ) => {
    // Slash menu navigation
    if (slashBlockId === block.id && filteredSlashOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % filteredSlashOptions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex(
          (prev) => (prev - 1 + filteredSlashOptions.length) % filteredSlashOptions.length
        );
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = filteredSlashOptions[slashIndex] || filteredSlashOptions[0];
        if (chosen) convertBlockType(block.id, chosen.type);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashBlockId(null);
        setSlashQuery('');
        return;
      }
    }

    // Enter to insert next block cleanly
    if (e.key === 'Enter' && !e.shiftKey && isSingleLine) {
      e.preventDefault();
      const continueType: ReviewBlockType =
        block.type === 'todo' || block.type === 'bullet' || block.type === 'numbered'
          ? block.type
          : 'text';
      insertBlockAfter(block.id, createBlock(continueType));
      return;
    }

    // Backspace on empty block deletes it
    if (
      e.key === 'Backspace' &&
      block.content === '' &&
      !block.details &&
      !block.imageData &&
      blocks.length > 1
    ) {
      e.preventDefault();
      deleteBlock(block.id);
    }
  };

  const applyTemplate = (template: 'daily' | 'weekly' | 'experiment') => {
    const templateBlocks = buildTemplateBlocks(template);
    const hasExistingContent = blocks.some(
      (b) => b.content.trim() || b.details?.trim() || b.imageData
    );
    if (!hasExistingContent) {
      onChange(templateBlocks);
    } else {
      onChange([...blocks, createBlock('divider'), ...templateBlocks]);
    }
    onNotify?.(
      template === 'experiment'
        ? 'Trading Experiment card inserted'
        : `${template === 'daily' ? 'Daily' : 'Weekly'} Notion template inserted`
    );
  };

  // Compute sequential numbering for numbered list blocks
  let runningNumber = 0;

  return (
    <div
      onPaste={handleEditorPaste}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDraggingOver) setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
      className={`rounded-2xl border transition ${
        isDraggingOver
          ? 'border-sky-400 bg-sky-500/5'
          : 'border-slate-800/80 bg-slate-950/40'
      } p-4 sm:p-6 space-y-3`}
    >
      {/* Hidden image uploader */}
      <input
        ref={hiddenImageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          const targetId = uploadTargetBlockIdRef.current;
          uploadTargetBlockIdRef.current = null;
          if (files.length > 0) {
            void handleImageFiles(files, targetId);
          }
          e.target.value = '';
        }}
      />

      {/* Quick Notion Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => {
              uploadTargetBlockIdRef.current = null;
              hiddenImageInputRef.current?.click();
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 transition"
          >
            + Chart Image
          </button>
          <button
            type="button"
            onClick={() => insertBlockAfter(focusedBlockId, createBlock('experiment'))}
            className="px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/35 text-purple-300 transition"
          >
            + Experiment
          </button>
          <button
            type="button"
            onClick={() => insertBlockAfter(focusedBlockId, createBlock('callout'))}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition"
          >
            + Callout
          </button>
          <button
            type="button"
            onClick={() => insertBlockAfter(focusedBlockId, createBlock('todo'))}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition"
          >
            + Checklist
          </button>
          <button
            type="button"
            onClick={() => insertBlockAfter(focusedBlockId, createBlock('toggle'))}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition"
          >
            + Toggle
          </button>
          <button
            type="button"
            onClick={() => insertBlockAfter(focusedBlockId, createBlock('h2'))}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition"
          >
            + Heading
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
          <span className="hidden sm:inline">
            Type <span className="text-sky-300">/</span> for commands ·{' '}
            <span className="text-sky-300">Ctrl+V</span> to paste charts
          </span>
          <button
            type="button"
            onClick={() => applyTemplate(kind)}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition"
          >
            Insert {kind === 'daily' ? 'Daily' : 'Weekly'} Template
          </button>
        </div>
      </div>

      {/* Free-Form Notion Blocks */}
      <div className="space-y-2">
        {blocks.map((block, idx) => {
          if (block.type === 'numbered') {
            runningNumber += 1;
          } else {
            runningNumber = 0;
          }
          const numLabel = runningNumber;

          return (
            <div
              key={block.id}
              onFocus={() => setFocusedBlockId(block.id)}
              className="group relative flex items-start gap-2 rounded-xl px-2 py-1.5 hover:bg-slate-900/40 transition"
            >
              {/* Left Block Handle / Quick Controls */}
              <div className="flex items-center gap-0.5 pt-1 opacity-60 group-hover:opacity-100 transition shrink-0">
                <button
                  type="button"
                  title="Add block below"
                  onClick={() => insertBlockAfter(block.id, createBlock('text'))}
                  className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:text-sky-300 hover:bg-slate-800 font-mono text-xs"
                >
                  +
                </button>
                <button
                  type="button"
                  title="Block options (Move / Turn into / Delete)"
                  onClick={() =>
                    setOpenMenuBlockId((prev) => (prev === block.id ? null : block.id))
                  }
                  className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800 font-mono text-[11px]"
                >
                  ⋮⋮
                </button>
              </div>

              {/* Per-Block Context Menu */}
              {openMenuBlockId === block.id && (
                <div className="absolute left-2 top-8 z-30 w-56 rounded-xl bg-slate-950 border border-slate-700 shadow-2xl p-2 space-y-1.5 font-mono text-[11px]">
                  <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-slate-800">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        moveBlock(block.id, -1);
                        setOpenMenuBlockId(null);
                      }}
                      className="flex-1 py-1 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-300"
                    >
                      ↑ Up
                    </button>
                    <button
                      type="button"
                      disabled={idx === blocks.length - 1}
                      onClick={() => {
                        moveBlock(block.id, 1);
                        setOpenMenuBlockId(null);
                      }}
                      className="flex-1 py-1 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-300"
                    >
                      ↓ Down
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        duplicateBlock(block);
                        setOpenMenuBlockId(null);
                      }}
                      className="flex-1 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300"
                    >
                      Copy
                    </button>
                  </div>
                  <div className="text-[9px] uppercase tracking-wider text-slate-500 px-1 pt-0.5">
                    Turn Into
                  </div>
                  <div className="grid grid-cols-2 gap-1 max-h-44 overflow-y-auto">
                    {BLOCK_OPTIONS.map((opt) => (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => convertBlockType(block.id, opt.type)}
                        className={`text-left px-2 py-1 rounded text-[10px] transition ${
                          block.type === opt.type
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                            : 'bg-slate-900 hover:bg-slate-800 text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        deleteBlock(block.id);
                        setOpenMenuBlockId(null);
                      }}
                      className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[10px]"
                    >
                      Delete Block
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenMenuBlockId(null)}
                      className="px-2 py-1 rounded text-slate-400 hover:text-slate-200 text-[10px]"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {/* Block Body */}
              <div className="flex-1 min-w-0 relative">
                {block.type === 'h1' && (
                  <input
                    ref={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    type="text"
                    value={block.content}
                    onChange={(e) => handleContentChange(block, e.target.value)}
                    onKeyDown={(e) => handleBlockKeyDown(e, block, true)}
                    placeholder="Heading 1..."
                    className="w-full bg-transparent text-xl sm:text-2xl font-bold text-slate-100 tracking-tight focus:outline-none placeholder:text-slate-600"
                  />
                )}

                {block.type === 'h2' && (
                  <input
                    ref={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    type="text"
                    value={block.content}
                    onChange={(e) => handleContentChange(block, e.target.value)}
                    onKeyDown={(e) => handleBlockKeyDown(e, block, true)}
                    placeholder="Heading 2..."
                    className="w-full bg-transparent text-base sm:text-lg font-bold text-slate-100 tracking-tight pt-1 focus:outline-none placeholder:text-slate-600"
                  />
                )}

                {block.type === 'h3' && (
                  <input
                    ref={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    type="text"
                    value={block.content}
                    onChange={(e) => handleContentChange(block, e.target.value)}
                    onKeyDown={(e) => handleBlockKeyDown(e, block, true)}
                    placeholder="Heading 3..."
                    className="w-full bg-transparent text-sm sm:text-base font-semibold text-sky-300 pt-0.5 focus:outline-none placeholder:text-slate-600"
                  />
                )}

                {block.type === 'text' && (
                  <AutoTextarea
                    inputRef={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    value={block.content}
                    onChange={(val) => handleContentChange(block, val)}
                    onKeyDown={(e) => handleBlockKeyDown(e, block, false)}
                    placeholder={
                      idx === 0
                        ? "Write what's on your mind, type '/' for Notion blocks, or press Ctrl+V to paste a chart..."
                        : "Write a thought or type '/' for commands..."
                    }
                    className="text-sm text-slate-200 leading-relaxed placeholder:text-slate-600"
                  />
                )}

                {block.type === 'todo' && (
                  <div className="flex items-start gap-2.5 py-0.5">
                    <input
                      type="checkbox"
                      checked={Boolean(block.checked)}
                      onChange={(e) =>
                        updateBlock(block.id, { checked: e.target.checked })
                      }
                      className="mt-1 h-4 w-4 rounded accent-sky-500 cursor-pointer shrink-0"
                    />
                    <input
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      type="text"
                      value={block.content}
                      onChange={(e) => handleContentChange(block, e.target.value)}
                      onKeyDown={(e) => handleBlockKeyDown(e, block, true)}
                      placeholder="To-do item..."
                      className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-slate-600 ${
                        block.checked
                          ? 'line-through text-slate-500'
                          : 'text-slate-200'
                      }`}
                    />
                  </div>
                )}

                {block.type === 'bullet' && (
                  <div className="flex items-start gap-2.5 py-0.5">
                    <span className="text-sky-400 font-bold mt-0.5 select-none">•</span>
                    <input
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      type="text"
                      value={block.content}
                      onChange={(e) => handleContentChange(block, e.target.value)}
                      onKeyDown={(e) => handleBlockKeyDown(e, block, true)}
                      placeholder="List item..."
                      className="w-full bg-transparent text-sm text-slate-200 focus:outline-none placeholder:text-slate-600"
                    />
                  </div>
                )}

                {block.type === 'numbered' && (
                  <div className="flex items-start gap-2.5 py-0.5">
                    <span className="font-mono text-xs text-sky-400 font-semibold mt-0.5 min-w-[18px] select-none">
                      {numLabel}.
                    </span>
                    <input
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      type="text"
                      value={block.content}
                      onChange={(e) => handleContentChange(block, e.target.value)}
                      onKeyDown={(e) => handleBlockKeyDown(e, block, true)}
                      placeholder="Numbered step..."
                      className="w-full bg-transparent text-sm text-slate-200 focus:outline-none placeholder:text-slate-600"
                    />
                  </div>
                )}

                {block.type === 'quote' && (
                  <div className="border-l-2 border-sky-400 pl-3.5 py-1 bg-slate-900/30 rounded-r-lg">
                    <AutoTextarea
                      inputRef={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      value={block.content}
                      onChange={(val) => handleContentChange(block, val)}
                      onKeyDown={(e) => handleBlockKeyDown(e, block, false)}
                      placeholder="Trading rule or mental anchor..."
                      className="text-sm italic text-slate-200 leading-relaxed placeholder:text-slate-600"
                    />
                  </div>
                )}

                {block.type === 'callout' && (() => {
                  const activeTone =
                    CALLOUT_TONES.find((t) => t.id === (block.tone || 'cyan')) ||
                    CALLOUT_TONES[0];
                  return (
                    <div
                      className={`rounded-xl border p-3.5 space-y-2 ${activeTone.boxClass}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] uppercase tracking-wider font-semibold ${activeTone.badgeClass}`}
                        >
                          {activeTone.label} Callout
                        </span>
                        <div className="flex items-center gap-1 font-mono text-[10px]">
                          {CALLOUT_TONES.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => updateBlock(block.id, { tone: t.id })}
                              className={`px-1.5 py-0.5 rounded border transition ${
                                (block.tone || 'cyan') === t.id
                                  ? t.badgeClass
                                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <AutoTextarea
                        inputRef={(el) => {
                          inputRefs.current[block.id] = el;
                        }}
                        value={block.content}
                        onChange={(val) => handleContentChange(block, val)}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, false)}
                        placeholder="Highlight an insight, emotional cue, or rule reminder..."
                        className="text-sm text-slate-100 leading-relaxed placeholder:text-slate-500"
                      />
                    </div>
                  );
                })()}

                {block.type === 'toggle' && (
                  <div className="rounded-xl border border-slate-800/90 bg-slate-900/40 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, { open: !(block.open ?? true) })
                        }
                        className="w-5 h-5 rounded flex items-center justify-center bg-slate-800 text-sky-300 font-mono text-xs shrink-0"
                      >
                        {block.open ?? true ? '▾' : '▸'}
                      </button>
                      <input
                        ref={(el) => {
                          inputRefs.current[block.id] = el;
                        }}
                        type="text"
                        value={block.content}
                        onChange={(e) => handleContentChange(block, e.target.value)}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, false)}
                        placeholder="Toggle title..."
                        className="w-full bg-transparent text-sm font-semibold text-slate-100 focus:outline-none placeholder:text-slate-500"
                      />
                    </div>
                    {(block.open ?? true) && (
                      <div className="pl-7 border-l border-slate-800 ml-2.5">
                        <AutoTextarea
                          value={block.details || ''}
                          onChange={(val) => updateBlock(block.id, { details: val })}
                          placeholder="Write nested notes, trade breakdown, or self-talk inside this toggle..."
                          rows={2}
                          className="text-xs sm:text-sm text-slate-300 leading-relaxed placeholder:text-slate-600"
                        />
                      </div>
                    )}
                  </div>
                )}

                {block.type === 'experiment' && (() => {
                  const statusObj =
                    EXPERIMENT_STATUSES.find(
                      (s) => s.id === (block.status || 'Testing')
                    ) || EXPERIMENT_STATUSES[0];
                  return (
                    <div className="rounded-xl border border-purple-500/35 bg-purple-500/[0.06] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                          <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40 font-bold">
                            EXPERIMENT LAB
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${statusObj.className}`}
                          >
                            {statusObj.id}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 font-mono text-[10px]">
                          {EXPERIMENT_STATUSES.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => updateBlock(block.id, { status: st.id })}
                              className={`px-2 py-0.5 rounded border transition ${
                                (block.status || 'Testing') === st.id
                                  ? st.className
                                  : 'border-slate-700 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {st.id}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">
                            Hypothesis / What I Am Testing
                          </div>
                          <input
                            ref={(el) => {
                              inputRefs.current[block.id] = el;
                            }}
                            type="text"
                            value={block.content}
                            onChange={(e) => handleContentChange(block, e.target.value)}
                            placeholder="e.g. Waiting for 5m sweep & displacement reduces stop-outs..."
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-100 focus:outline-none focus:border-purple-400 placeholder:text-slate-600"
                          />
                        </div>

                        <div>
                          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">
                            Rule / Parameter Tested
                          </div>
                          <input
                            type="text"
                            value={block.caption || ''}
                            onChange={(e) =>
                              updateBlock(block.id, { caption: e.target.value })
                            }
                            placeholder="e.g. Max 2 trades in NY AM, hard 1R stop, scale 50% at 2R"
                            className="w-full bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-xs text-slate-200 focus:outline-none focus:border-purple-400 placeholder:text-slate-600"
                          />
                        </div>

                        <div>
                          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">
                            Observations & Outcome Notes
                          </div>
                          <AutoTextarea
                            value={block.details || ''}
                            onChange={(val) => updateBlock(block.id, { details: val })}
                            rows={2}
                            placeholder="Log sample trades, emotional friction, and whether this edge stays in the playbook..."
                            className="bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-200 leading-relaxed focus:border-purple-400 placeholder:text-slate-600"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {block.type === 'image' && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                    {block.imageData ? (
                      <div className="relative group/img">
                        <img
                          src={block.imageData}
                          alt={block.caption || 'Chart screenshot'}
                          onClick={() => onZoomImage(block.imageData || '')}
                          className="w-full max-h-[420px] object-contain rounded-lg border border-slate-800 bg-slate-950 cursor-zoom-in"
                        />
                        <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-90 sm:opacity-0 sm:group-hover/img:opacity-100 transition font-mono text-[10px]">
                          <button
                            type="button"
                            onClick={() => onZoomImage(block.imageData || '')}
                            className="px-2 py-1 rounded bg-slate-950/90 border border-slate-700 text-sky-300 hover:bg-slate-900"
                          >
                            Zoom
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              uploadTargetBlockIdRef.current = block.id;
                              hiddenImageInputRef.current?.click();
                            }}
                            className="px-2 py-1 rounded bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-900"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            onClick={() => updateBlock(block.id, { imageData: '' })}
                            className="px-2 py-1 rounded bg-slate-950/90 border border-rose-500/40 text-rose-300 hover:bg-rose-950/80"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          uploadTargetBlockIdRef.current = block.id;
                          hiddenImageInputRef.current?.click();
                        }}
                        className="w-full py-8 rounded-lg border border-dashed border-slate-700 hover:border-sky-500/60 bg-slate-900/40 flex flex-col items-center justify-center gap-1.5 text-center transition"
                      >
                        <span className="font-mono text-xs font-semibold text-sky-300">
                          Click to Upload Chart or Press Ctrl+V to Paste Screenshot
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          Drag & drop PNG/JPG anywhere · Auto-compressed for cloud sync (max{' '}
                          {MAX_IMAGES_PER_REVIEW} charts per review)
                        </span>
                      </button>
                    )}

                    <input
                      type="text"
                      value={block.caption || ''}
                      onChange={(e) =>
                        updateBlock(block.id, { caption: e.target.value })
                      }
                      placeholder="Add chart caption, ticker, timeframe, or annotation note..."
                      className="w-full bg-transparent font-mono text-xs text-slate-400 focus:text-slate-200 focus:outline-none px-1 placeholder:text-slate-600"
                    />
                  </div>
                )}

                {block.type === 'divider' && (
                  <div className="py-2.5 flex items-center gap-2">
                    <div className="flex-1 h-px bg-slate-800" />
                    <button
                      type="button"
                      onClick={() => deleteBlock(block.id)}
                      className="opacity-0 group-hover:opacity-100 font-mono text-[10px] text-slate-500 hover:text-rose-400 transition"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {/* Slash Command Dropdown */}
                {slashBlockId === block.id && filteredSlashOptions.length > 0 && (
                  <div className="absolute left-0 top-full mt-1 z-40 w-72 rounded-xl bg-slate-950 border border-slate-700 shadow-2xl p-1.5 max-h-64 overflow-y-auto">
                    <div className="px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                      Notion Blocks — Enter to select
                    </div>
                    {filteredSlashOptions.map((opt, optIdx) => (
                      <button
                        key={opt.type}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          convertBlockType(block.id, opt.type);
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition ${
                          optIdx === slashIndex
                            ? 'bg-sky-500/20 text-sky-200'
                            : 'hover:bg-slate-900 text-slate-300'
                        }`}
                      >
                        <span className="w-8 h-6 rounded bg-slate-900 border border-slate-800 flex items-center justify-center font-mono text-[10px] font-bold text-sky-300 shrink-0">
                          {opt.short}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{opt.label}</div>
                          <div className="text-[10px] text-slate-500 truncate">{opt.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Add Block Bar */}
      <div className="pt-2 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAddMenu((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-xs text-slate-200 transition"
          >
            + Add Block
          </button>
          {showAddMenu && (
            <div className="absolute left-0 bottom-full mb-2 z-30 w-80 rounded-xl bg-slate-950 border border-slate-700 shadow-2xl p-2 grid grid-cols-2 gap-1.5">
              {BLOCK_OPTIONS.map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => {
                    const nb = createBlock(opt.type);
                    insertBlockAfter(blocks[blocks.length - 1]?.id || null, nb);
                    setShowAddMenu(false);
                    if (opt.type === 'image') {
                      uploadTargetBlockIdRef.current = nb.id;
                      hiddenImageInputRef.current?.click();
                    }
                  }}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-left transition"
                >
                  <span className="w-7 h-5 rounded bg-slate-950 border border-slate-800 flex items-center justify-center font-mono text-[10px] text-sky-300 shrink-0">
                    {opt.short}
                  </span>
                  <span className="text-[11px] font-medium text-slate-200 truncate">
                    {opt.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="font-mono text-[10px] text-slate-500">
          {blocks.length} blocks · {countImages(blocks)}/{MAX_IMAGES_PER_REVIEW} chart images
        </div>
      </div>
    </div>
  );
};
