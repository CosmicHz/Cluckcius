import { useEffect, useId, useRef, useState } from "react";

export interface DropdownOption {
  value: string;
  label: string;
}

interface Props {
  value: string;
  options: DropdownOption[];
  ariaLabel: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

/** 列表里每项的高度，要和 app.css 里 `.dropdownList button` 的 height 一致 */
const ITEM_HEIGHT = 24;
/** 列表上下内边距 + 边框 */
const LIST_CHROME = 10;

/**
 * 自绘的下拉框。不用原生 `<select>`：它的弹出列表由系统画，样式不受控——
 * WebView2 里列表的底色取 select 的半透明背景，单独画出来就成了白底配白字。
 * 列表默认往下弹，面板下方放不下就往上弹
 */
export function Dropdown({ value, options, ariaLabel, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  const toggle = () => {
    if (!open && rootRef.current) {
      const btn = rootRef.current.getBoundingClientRect();
      // 以详情面板的内边界为准（面板外是透明窗口，列表不能伸出去）
      const panel = rootRef.current.closest(".panel")?.getBoundingClientRect();
      const below = (panel?.bottom ?? window.innerHeight) - btn.bottom;
      setUp(below < options.length * ITEM_HEIGHT + LIST_CHROME + 16);
    }
    setOpen((o) => !o);
  };

  // 点到列表外面就收起
  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [open]);

  return (
    <div
      className="dropdown"
      ref={rootRef}
      onKeyDown={(e) => {
        // 先收列表，别让 Esc 顺手把整个面板也收了
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="dropdownBtn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={toggle}
      >
        <span>{current?.label}</span>
        <span className="dropdownArrow" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className={up ? "dropdownList up" : "dropdownList"} id={listId} role="listbox" aria-label={ariaLabel}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={o.value === value ? "on" : ""}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
